import {readFile,readdir,writeFile,rename,stat,rm} from 'node:fs/promises'
import {dirname,resolve,basename,posix} from 'node:path'
import {fileURLToPath} from 'node:url'
import {randomUUID} from 'node:crypto'
import {normalizeTheme,summarizeTheme,themeName} from '../src/contract.ts'

export const validateTheme=normalizeTheme
const linkPath=(from,p)=>posix.relative(from,p).split('/').map(encodeURIComponent).join('/')
const escapeText=s=>s.replace(/[\\\[\]]/g,'\\$&').replace(/\r?\n/g,' ')
const fence=text=>'\x60'.repeat(Math.max(3,...[...text.matchAll(/`+/g)].map(x=>x[0].length+1)))

export function renderMarkdown(t,day){
  const from=day+'/'+t.folder
  const lines=['# '+t.title,'','<!-- 由主题 JSON 自动生成，请编辑 JSON 而不是本文件。 -->','']
  const link=p=>linkPath(from,p)
  const name=p=>escapeText(posix.basename(p))
  if(t.description)lines.push(t.description,'')
  if(t.tags?.length)lines.push('标签：'+t.tags.join('、'),'')
  if(t.cover)lines.push('![封面]('+link(t.cover)+')','')
  for(const [i,r] of t.records.entries()){
    lines.push('## '+(r.title||'创作记录 '+String(i+1).padStart(2,'0')),'')
    if(r.source||r.model)lines.push([r.source&&'平台：'+r.source,r.model&&'模型：'+r.model].filter(Boolean).join(' · '),'')
    if(r.status==='draft')lines.push('状态：未出片草稿','')
    if(r.prompt_status)lines.push('提示词状态：'+r.prompt_status,'')
    for(const a of r.inputs)lines.push('- '+(a.role||'reference')+'：['+name(a.path)+']('+link(a.path)+')')
    if(r.inputs.length)lines.push('')
    for(const [key,value] of Object.entries(r.prompt||{})){
      if(key!=='text')lines.push('**'+escapeText(key)+'**','')
      const f=fence(value);lines.push(f+'text',value,f,'')
    }
    if(r.parameters){const v=JSON.stringify(r.parameters,null,2),f=fence(v);lines.push(f+'json',v,f,'')}
    if(r.notes)lines.push(r.notes,'')
    for(const a of r.outputs){
      const url=link(a.path),title=escapeText(a.title||posix.basename(a.path))
      if(a.kind==='image')lines.push('!['+title+']('+url+')','')
      else if(a.kind==='video')lines.push('<video src="'+url+'" controls preload="none" width="320"></video>','')
      else if(a.kind==='audio')lines.push('<audio src="'+url+'" controls preload="none"></audio>','')
      else{if(a.preview)lines.push('![预览]('+link(a.preview)+')','');lines.push('['+title+']('+url+')','')}
      for(const p of a.files||[])lines.push('- 依赖：['+name(p)+']('+link(p)+')')
      if(a.files?.length)lines.push('')
    }
  }
  return lines.join('\n').trimEnd()+'\n'
}

export async function buildDay(directory,{markdown=true}={}){
  const dir=resolve(directory),day=basename(dirname(dir))+'/'+basename(dir),root=dirname(dirname(dir))
  if(!/^\d{4}\/\d{4}$/.test(day))throw Error('需要 YYYY/MMDD 日期目录')
  const names=(await readdir(dir,{withFileTypes:true})).filter(f=>f.isFile()&&themeName(f.name)).map(f=>f.name).sort()
  const summaries=[],warnings=[],documents=[],folders=new Set(),owned=new Set()
  for(const file of names){
    const raw=await readFile(resolve(dir,file)),t=validateTheme(JSON.parse(raw.toString('utf8')),day)
    if(folders.has(t.folder))throw Error('重复主题目录: '+t.folder)
    folders.add(t.folder)
    const folder=resolve(dir,t.folder)
    if(!(await stat(folder)).isDirectory())throw Error('素材目录不存在: '+folder)
    const s={...summarizeTheme(t,file),source_bytes:raw.length}
    for(const a of s.outputs){if(owned.has(a.path))throw Error('重复输出: '+a.path);owned.add(a.path)}
    for(const p of s.related_paths){
      try{if(!(await stat(resolve(root,p))).isFile())throw Error('not file')}
      catch{if(p.startsWith(day+'/'))throw Error('当天素材不存在: '+p);warnings.push('跨日期素材未在本地发现: '+p)}
    }
    summaries.push(s)
    if(markdown)documents.push([resolve(folder,'prompts.md'),renderMarkdown(t,day)])
  }
  // 所有源数据先校验通过，再发布派生文件；索引最后写入。
  documents.push([resolve(dir,'index.jsonl'),summaries.map(s=>JSON.stringify(s)).join('\n')+(summaries.length?'\n':'')])
  const staged=[]
  try{
    for(const [dest,data] of documents){const tmp=dest+'.tmp-'+randomUUID();staged.push([tmp,dest]);await writeFile(tmp,data,{encoding:'utf8',flag:'wx'})}
    for(const [tmp,dest] of staged)await rename(tmp,dest)
  }finally{await Promise.all(staged.map(([tmp])=>rm(tmp,{force:true})))}
  return {count:summaries.length,markdown:markdown?documents.length-1:0,warnings:[...new Set(warnings)]}
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  try{const args=process.argv.slice(2),directory=args.find(a=>!a.startsWith('--'));if(!directory)throw Error('用法: npm run archive -- YYYY/MMDD');console.log(await buildDay(directory,{markdown:!args.includes('--index-only')}))}
  catch(e){console.error(e.message);process.exitCode=1}
}
