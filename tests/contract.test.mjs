import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,mkdir,writeFile,readFile,readdir,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {validateTheme,buildDay,renderMarkdown} from '../scripts/build-day.mjs'
import {normalizeTheme,resolvePath} from '../src/contract.ts'

const day='2026/1129'
const theme=(records,extra={})=>({version:1,title:'自由命名',folder:'p001',records,...extra})
const cases=[
 {prompt:'原始提示词',outputs:['a.png']},
 {prompt:'多图参考',references:['a.png','b.png'],outputs:['c.png']},
 {prompt:'首尾帧',start_frame:'a.png',end_frame:'b.png',outputs:['a.mp4']},
 {prompt:{lyrics:'原创歌词',style:'piano'},outputs:['music.mp3']},
 {outputs:[{path:'model.gltf',files:['model.bin','texture.png']}]},
 {outputs:[{path:'scene.ply',kind:'splat3d'}]},
 {outputs:[{path:'world.json',kind:'world',files:['model.gltf']}]},
 {outputs:[{path:'future.xyz',kind:'future'}]},
 {status:'draft',prompt:'草稿',outputs:[]},
 {references:[{path:'a.png',role:'source'},{path:'mask.png',role:'mask'}],outputs:['edited.png']}
]
test('all 20 public templates satisfy shared V1 contract',async()=>{
 const names=(await readdir(new URL('../templates/',import.meta.url))).filter(n=>n.endsWith('.json'))
 assert.equal(names.length,20)
 for(const name of names){const t=JSON.parse(await readFile(new URL('../templates/'+name,import.meta.url),'utf8'));assert.doesNotThrow(()=>normalizeTheme(t,day),name)}
})
test('normalize ordered references, first/last frames, prompt unions and media types',()=>{
 const t=validateTheme(theme(cases,{cover:'a.png'}),day)
 assert.equal(t.records.length,10)
 assert.deepEqual(t.records[1].inputs.map(a=>a.path),[day+'/p001/a.png',day+'/p001/b.png'])
 assert.deepEqual(t.records[2].inputs.map(a=>a.role),['start_frame','end_frame'])
 assert.equal(t.records[0].prompt.text,'原始提示词')
 assert.equal(t.records[3].prompt.lyrics,'原创歌词')
 assert.equal(t.records[4].outputs[0].kind,'model3d')
 assert.equal(t.records[4].outputs[0].files[0],day+'/p001/model.bin')
 assert.equal(t.records[5].outputs[0].kind,'splat3d')
 assert.equal(t.records[9].inputs[1].role,'mask')
})
test('safe relative paths, Unicode, explicit cross-date references',()=>{
 assert.equal(resolvePath(day,'p001','古风+1.png'),day+'/p001/古风+1.png')
 assert.equal(resolvePath(day,'p001','/2025/0101/x/ref.png'),'2025/0101/x/ref.png')
 for(const p of ['../x','/etc/passwd','https://example.com/x','a\\b.png'])assert.throws(()=>resolvePath(day,'p001',p))
 assert.throws(()=>resolvePath(day,'../p001','x'))
 assert.throws(()=>validateTheme(theme([{outputs:['/2025/0101/x/a.png']}]),day))
})
test('reject ambiguous output ownership, invalid draft/prompt status and malformed input',()=>{
 const bad=[
  [{outputs:[]}],
  [{status:'draft',outputs:['a.png']}],
  [{prompt_status:'complete',outputs:['a.png']}],
  [{prompt_status:'missing',prompt:'text',outputs:['a.png']}],
  [{prompt:'   ',outputs:['a.png']}],
  [{prompt:{},outputs:['a.png']}],
  [{references:[{path:'a.png'}],outputs:['b.png']}],
  [{outputs:['a.png',{path:'a.png'}]}],
  [{outputs:['a.png']},{outputs:['a.png']}]
 ]
 for(const records of bad)assert.throws(()=>validateTheme(theme(records),day),JSON.stringify(records))
 assert.throws(()=>validateTheme(theme(cases,{tags:42}),day))
})
test('derived JSONL and Markdown deterministic; missing asset does not overwrite previous files',async()=>{
 const root=await mkdtemp(join(tmpdir(),'da-theme-'));const dir=join(root,day)
 try{
  await mkdir(join(dir,'p001'),{recursive:true})
  const raw=JSON.stringify(theme(cases,{cover:'a.png'}))
  await writeFile(join(dir,'任意概括.json'),raw)
  const normalized=normalizeTheme(JSON.parse(raw),day)
  for(const r of normalized.records)for(const a of [...r.inputs,...r.outputs])for(const p of [a.path,...(a.files||[])])await writeFile(join(root,p),'fixture')
  const result=await buildDay(dir);assert.deepEqual(result,{count:1,markdown:1,warnings:[]})
  const index=await readFile(join(dir,'index.jsonl'),'utf8'),md=await readFile(join(dir,'p001/prompts.md'),'utf8')
  const s=JSON.parse(index);assert.equal(s.file,'任意概括.json');assert.equal(s.source_bytes,Buffer.byteLength(raw));assert.equal(s.counts.image,3);assert.equal(s.counts.video,1);assert.ok(!('records' in s))
  assert.match(md,/原始提示词/);assert.match(md,/start_frame/);assert.match(md,/<video src="a.mp4"/);assert.match(md,/<audio src="music.mp3"/);assert.match(md,/未出片草稿/)
  await buildDay(dir);assert.equal(await readFile(join(dir,'index.jsonl'),'utf8'),index);assert.equal(await readFile(join(dir,'p001/prompts.md'),'utf8'),md)
  await rm(join(dir,'p001/a.png'));await assert.rejects(buildDay(dir),/当天素材不存在/);assert.equal(await readFile(join(dir,'index.jsonl'),'utf8'),index);assert.equal(await readFile(join(dir,'p001/prompts.md'),'utf8'),md)
 }finally{await rm(root,{recursive:true,force:true})}
})
test('Markdown retains exact prompts with backticks and encodes media paths',()=>{
 const t=normalizeTheme(theme([{prompt:'原始 `code`\n```\n文本',outputs:['图像 (1).png']}]),day)
 const md=renderMarkdown(t,day);assert.ok(md.includes(t.records[0].prompt.text));assert.match(md,/````text/);assert.match(md,/%E5%9B%BE%E5%83%8F%20/)
})

test('promptless themes skip Markdown, remove stale generated documents and preserve manual notes',async()=>{
 const root=await mkdtemp(join(tmpdir(),'da-promptless-'));const dir=join(root,day)
 try{
  await mkdir(join(dir,'p001'),{recursive:true})
  const file=join(dir,'theme.json'),md=join(dir,'p001/prompts.md')
  await writeFile(join(dir,'p001/a.png'),'fixture')
  const save=records=>writeFile(file,JSON.stringify(theme(records)))
  await save([{model:'gpt-image',outputs:['a.png']}])
  assert.equal((await buildDay(dir)).markdown,0)
  await assert.rejects(readFile(md),{code:'ENOENT'})
  await save([{prompt:{text:'原始提示词',sound:'风声'},outputs:['a.png']}])
  assert.equal((await buildDay(dir)).markdown,1)
  assert.match(await readFile(md,'utf8'),/原始提示词/)
  await save([{outputs:['a.png']}])
  await buildDay(dir,{markdown:false})
  assert.match(await readFile(md,'utf8'),/原始提示词/)
  await rm(join(dir,'p001/a.png'))
  await assert.rejects(buildDay(dir),/当天素材不存在/)
  assert.match(await readFile(md,'utf8'),/原始提示词/)
  await writeFile(join(dir,'p001/a.png'),'fixture')
  assert.equal((await buildDay(dir)).markdown,0)
  await assert.rejects(readFile(md),{code:'ENOENT'})
  await writeFile(md,'人工笔记')
  assert.equal((await buildDay(dir)).markdown,0)
  assert.equal(await readFile(md,'utf8'),'人工笔记')
  await save([{prompt:'新的提示词',outputs:['a.png']}])
  assert.equal((await buildDay(dir)).markdown,0)
  assert.equal(await readFile(md,'utf8'),'人工笔记')
 }finally{await rm(root,{recursive:true,force:true})}
})

test('real WebP thumbnails are content addressed, reusable, and preserve source JSON',async(t)=>{
 const {execFileSync}=await import('node:child_process')
 try{execFileSync('ffmpeg',['-version'],{stdio:'ignore'})}catch{t.skip('FFmpeg unavailable');return}
 const root=await mkdtemp(join(tmpdir(),'da-webp-')),dir=join(root,day)
 try{
  await mkdir(join(dir,'p001'),{recursive:true})
  const source=join(dir,'p001/a.ppm')
  const pixels=Buffer.alloc(800*400*3,100)
  const original=Buffer.concat([Buffer.from('P6\n800 400\n255\n'),pixels])
  await writeFile(source,original)
  const raw=JSON.stringify(theme([{outputs:[{path:'a.ppm',kind:'image'}]}]))
  await writeFile(join(dir,'theme.json'),raw)
  const first=await buildDay(dir,{thumbnails:true})
  assert.deepEqual(first.warnings,[])
  const row=JSON.parse(await readFile(join(dir,'index.jsonl'),'utf8'))
  const preview=row.outputs[0].preview
  assert.match(preview,/_previews\/[a-f0-9]{64}\.webp$/)
  const thumb=await readFile(join(root,preview))
  assert.equal(thumb.toString('ascii',8,12),'WEBP')
  assert.ok(thumb.length<original.length)
  assert.deepEqual(await readFile(source),original)
  assert.equal(await readFile(join(dir,'theme.json'),'utf8'),raw)
  const {generateThumbnail}=await import('../scripts/thumbnails.mjs')
  assert.equal((await generateThumbnail(root,day+'/p001/a.ppm')).created,false)
  await buildDay(dir)
  assert.equal(JSON.parse(await readFile(join(dir,'index.jsonl'),'utf8')).outputs[0].preview,preview)
  pixels.fill(200)
  await writeFile(source,Buffer.concat([Buffer.from('P6\n800 400\n255\n'),pixels]))
  await buildDay(dir,{thumbnails:true})
  assert.notEqual(JSON.parse(await readFile(join(dir,'index.jsonl'),'utf8')).outputs[0].preview,preview)
 }finally{await rm(root,{recursive:true,force:true})}
})

test('film V1 preserves shot metadata and derives raw records JSONL without changing source',async()=>{
 const root=await mkdtemp(join(tmpdir(),'da-film-')),dir=join(root,day)
 try{
  const raw=JSON.parse(await readFile(new URL('../templates/20-film.json',import.meta.url),'utf8'))
  raw.records[1].created_at='2026-12-13T12:00:00Z'
  const t=normalizeTheme(raw,day)
  assert.equal(t.type,'film');assert.equal(t.records[1].shot,'S001')
  assert.equal(t.records[1].id,'img-S001');assert.equal(t.records[1].role,'work')
  assert.throws(()=>normalizeTheme({...raw,records:[...raw.records,{id:'img-S001',outputs:['different.png']}]},day),/ID/)
  for(const r of t.records)for(const a of r.outputs){const p=join(root,a.path);await mkdir(join(p,'..'),{recursive:true});await writeFile(p,'fixture')}
  const json=JSON.stringify(raw);await writeFile(join(dir,'film.json'),json)
  assert.equal((await buildDay(dir)).markdown,1)
  const lines=(await readFile(join(dir,raw.folder,'records.jsonl'),'utf8')).trim().split('\n').map(JSON.parse)
  assert.deepEqual(lines,raw.records)
  assert.equal(JSON.parse(await readFile(join(dir,'index.jsonl'),'utf8')).type,'film')
  assert.match(await readFile(join(dir,raw.folder,'prompts.md'),'utf8'),/S001/)
  assert.equal(await readFile(join(dir,'film.json'),'utf8'),json)
 }finally{await rm(root,{recursive:true,force:true})}
})
