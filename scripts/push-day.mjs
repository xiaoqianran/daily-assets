import {readdir, stat} from 'node:fs/promises'
import {join, relative, resolve, sep} from 'node:path'
import {spawnSync} from 'node:child_process'
import {buildDay} from './build-day.mjs'

// 成组归档推送：一个主题多张图时用本脚本，不要用 upload.mjs 拆成 import-* 散件。
// 用法（在仓库根目录，素材与主题 JSON 已放进本地 YYYY/MMDD 目录）：
//   node scripts/push-day.mjs 2026/1207 [--preview]
// 前提：本机 hf 已登录且有 Bucket 写权限（见 AGENTS.md）。
// 流程：先把远端当天目录同步下来合并，避免覆盖别人刚传的主题；
// 再生成 index.jsonl 与 prompts.md；然后先传媒体与主题 JSON、最后单独传
// index.jsonl（保证索引上传时间晚于主题 JSON）；传完按远端文件大小逐个核验。

const BUCKET = 'seachen/daily-assets'
const args = process.argv.slice(2)
const preview = args.includes('--preview')
const day = args.find(arg => !arg.startsWith('--'))

function hfSync(source, dest, extra = []) {
  const syncArgs = ['sync', source, dest, '--no-delete', ...extra]
  let result = spawnSync('hf', syncArgs, {stdio: 'inherit'})
  if (result.error?.code === 'ENOENT') {
    result = spawnSync('uvx', ['--from', 'huggingface_hub', 'hf', ...syncArgs], {stdio: 'inherit'})
  }
  return !result.error && result.status === 0
}

async function walk(dir, base = dir, out = []) {
  for (const entry of await readdir(dir, {withFileTypes: true})) {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) await walk(path, base, out)
    else if (entry.isFile()) out.push(relative(base, path).split(sep).join('/'))
  }
  return out
}

try {
  if (!day || !/^\d{4}\/\d{4}$/.test(day)) throw Error('用法：node scripts/push-day.mjs YYYY/MMDD [--preview]')
  const dir = resolve(day)
  if (!(await stat(dir)).isDirectory()) throw Error('本地日期目录不存在：' + dir)
  const remote = 'hf://buckets/' + BUCKET + '/' + day

  if (!preview) {
    // 合并远端：当天可能已有别人刚传的主题，本地缺失时先补齐再生成索引，
    // 否则重建的 index.jsonl 会把远端已有的主题漏掉。全新日期会同步失败，忽略即可。
    if (!hfSync(remote, dir)) console.log('远端当天目录同步未完成（全新日期可忽略），继续本地归档')
  }

  const {count, warnings} = await buildDay(dir)
  for (const warning of warnings) console.log('警告：' + warning)
  console.log(count + ' 个主题 → ' + remote)

  const files = await walk(dir)
  if (preview) {
    for (const file of files) console.log(file)
    console.log('预览结束，共 ' + files.length + ' 个文件，未上传')
  } else {
    if (!hfSync(dir, remote, ['--exclude', 'index.jsonl'])) throw Error('媒体与主题 JSON 上传未完成，请确认 hf 已登录后重跑同一命令')
    if (!hfSync(dir, remote, ['--include', 'index.jsonl'])) throw Error('index.jsonl 上传未完成，请重跑同一命令')

    // 核验：远端每个文件的大小必须与本地一致。
    const response = await fetch('https://huggingface.co/api/buckets/' + BUCKET + '/tree/' + day + '?recursive=true', {signal: AbortSignal.timeout(60000)})
    if (!response.ok) throw Error('远端核验失败：HTTP ' + response.status)
    const remoteSizes = new Map((await response.json()).filter(f => f.type === 'file').map(f => [f.path, f.size]))
    const bad = []
    for (const file of files) {
      const path = day + '/' + file
      if (remoteSizes.get(path) !== (await stat(join(dir, file))).size) bad.push(path)
    }
    if (bad.length) throw Error('远端核验失败，大小不符或缺失：' + bad.join('、'))
    console.log('上传完成并已核验 ' + files.length + ' 个文件：https://huggingface.co/buckets/' + BUCKET + '/tree/' + day)
  }
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
