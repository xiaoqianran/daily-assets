import {copyFile, mkdir, mkdtemp, readdir, rename, rm, writeFile} from 'node:fs/promises'
import {createReadStream} from 'node:fs'
import {createHash} from 'node:crypto'
import {basename, join, resolve} from 'node:path'
import {tmpdir} from 'node:os'
import {spawnSync} from 'node:child_process'
import {inferKind, normalizeTheme} from '../src/contract.ts'

const args = process.argv.slice(2)
const preview = args.includes('--preview')
const paths = args.filter(arg => arg !== '--preview')
let stage
try {
  if (paths.length !== 1) throw Error('用法：npm run upload -- "成品文件夹" [--preview]')
  const source = resolve(paths[0])
  const entries = (await readdir(source, {withFileTypes:true})).filter(entry =>
    entry.isFile() && ['image', 'video'].includes(inferKind(entry.name)))
  if (!entries.length) throw Error('文件夹顶层没有可归档的图片或视频')
  const now = new Date()
  const pad = n => String(n).padStart(2, '0')
  const day = now.getFullYear() + '/' + pad(now.getMonth()+1) + pad(now.getDate())
  const remote = 'hf://buckets/seachen/daily-assets/' + day
  stage = await mkdtemp(join(tmpdir(), 'daily-assets-'))
  const media = join(stage, 'media'), metadata = join(stage, 'metadata')
  await mkdir(media)
  await mkdir(metadata)
  for (const {name} of entries) {
    const temp = join(stage, 'current')
    await copyFile(join(source, name), temp)
    const hash = createHash('sha256').update(name).update('\0')
    for await (const chunk of createReadStream(temp)) hash.update(chunk)
    const folder = 'import-' + hash.digest('hex').slice(0, 32)
    const title = basename(name)
    const theme = {version:1, title, folder, records:[{prompt_status:'missing', outputs:[name]}]}
    normalizeTheme(theme, day)
    await mkdir(join(media, folder))
    await rename(temp, join(media, folder, name))
    await writeFile(join(metadata, folder + '.json'), JSON.stringify(theme))
    console.log(name)
  }
  console.log(entries.length + ' 个作品 → ' + remote)
  if (!preview) {
    for (const dir of [media, metadata]) {
      let result = spawnSync('hf', ['sync', dir, remote, '--no-delete'], {stdio:'inherit'})
      if (result.error?.code === 'ENOENT') {
        result = spawnSync('uvx', ['--from','huggingface_hub','hf','sync',dir,remote,'--no-delete'], {stdio:'inherit'})
      }
      if (result.error || result.status !== 0) throw Error('上传未完成。请确认已安装 HF CLI 并使用有写权限的账号登录，再重跑同一命令。')
    }
    console.log('上传完成：https://huggingface.co/buckets/seachen/daily-assets/tree/' + day)
  }
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
} finally {
  if (stage) await rm(stage, {recursive:true, force:true})
}
