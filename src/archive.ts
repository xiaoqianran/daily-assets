export const BUCKET='seachen/daily-assets'
const HOST='https://huggingface.co'
const API=HOST+'/api/buckets/'+BUCKET+'/tree'
const BASE=HOST+'/buckets/'+BUCKET+'/resolve/'
export const bucketURL=HOST+'/buckets/'+BUCKET
import {normalizeTheme,summarizeTheme,themeName,safePath,safeRelative,inferKind,applyThumbnailMap,generatedPreviewPath,type Asset,type Theme,type ThemeSummary} from './contract.ts'
export type {Asset,Theme} from './contract.ts'
export interface Summary extends Omit<ThemeSummary, "outputs"> {id:string;record:string|null;group:string;operation:string;outputs:Asset[]}
interface TreeItem {path:string;type:string;size?:number;uploadedAt?:string;mtime?:string}
export const assetURL=(path:string)=>{if(!safePath(path))throw Error('无效素材路径');return BASE+path.split('/').map(encodeURIComponent).join('/')}
export const METADATA_PROXY='https://daily-assets.wangran.workers.dev'
export const previewURL=(path:string)=>{if(!safePath(path))throw Error('无效预览路径');return METADATA_PROXY+'/api/preview/'+path.split('/').map(encodeURIComponent).join('/')}
export function metadataRoutes(url:string|URL,origin=globalThis.location?.origin){
  const direct=new URL(url,HOST)
  const proxy=new URL('/api/hf'+direct.pathname+direct.search,METADATA_PROXY)
  return origin===METADATA_PROXY ? [proxy,direct] : [direct,proxy]
}
export async function fetchPublic(url:string|URL,origin=globalThis.location?.origin,signal?:AbortSignal){
  const failures:string[]=[]
  for(const [i,target] of metadataRoutes(url,origin).entries()){
    signal?.throwIfAborted()
    try{
      const timeout=AbortSignal.timeout(i===0?15000:18000)
      const r=await fetch(target,{credentials:'omit',cache:'no-cache',signal:signal?AbortSignal.any([signal,timeout]):timeout})
      if(!r.ok){await r.body?.cancel();throw Error('HTTP '+r.status)}
      if(target.origin===METADATA_PROXY&&r.headers.get('X-Daily-Assets-Proxy')!=='1'){
        await r.body?.cancel();throw Error('元数据代理未就绪')
      }
      return r
    }catch(e){signal?.throwIfAborted();failures.push((target.origin===HOST?'HF 直连':'Cloudflare 代理')+'：'+String(e))}
  }
  throw Error('元数据加载失败（'+failures.join('；')+'）')
}
async function tree(prefix='',recursive=false,signal?:AbortSignal):Promise<TreeItem[]>{const endpoint=API+(prefix?'/'+encodeURIComponent(prefix):'');let next:string|null=endpoint+'?recursive='+recursive;const rows:TreeItem[]=[],seen=new Set<string>();while(next){const u:URL=new URL(next,HOST);if(u.origin!==HOST||u.pathname!==new URL(endpoint).pathname||seen.has(u.href))throw Error('无效目录分页');seen.add(u.href);const r=await fetchPublic(u,undefined,signal),data:unknown=await r.json();signal?.throwIfAborted();if(!Array.isArray(data))throw Error('目录格式异常');for(const x of data)if(x&&typeof x.path==='string'&&typeof x.type==='string')rows.push(x);next=r.headers.get('Link')?.match(/<([^>]+)>\s*;\s*rel="?next"?/i)?.[1]||null}return rows}
export async function years(signal?:AbortSignal){return (await tree('',false,signal)).filter(x=>x.type==='directory'&&/^\d{4}$/.test(x.path)).map(x=>x.path).sort().reverse()}
export async function days(year:string,signal?:AbortSignal){if(!/^\d{4}$/.test(year))throw Error('无效年份');return (await tree(year,false,signal)).filter(x=>x.type==='directory'&&new RegExp('^'+year+'/\\d{4}$').test(x.path)).map(x=>x.path).sort().reverse()}
function validAsset(a:any):a is Asset{return !!a&&safePath(a.path)&&typeof a.kind==='string'&&(!a.preview||safePath(a.preview))}
export async function readTheme(path:string,signal?:AbortSignal):Promise<Theme>{const r=await (await fetchPublic(assetURL(path),undefined,signal)).json();signal?.throwIfAborted();return normalizeTheme(r,path.split('/').slice(0,2).join('/'))}
function toSummary(s:ThemeSummary):Summary{return {...s,id:s.file,record:s.file,group:s.folder,operation:'theme'}}
type IndexRow=ThemeSummary & {source_bytes:number}
function validSummary(s:any):s is IndexRow {
  return !!s&&s.version===1&&typeof s.file==='string'&&themeName(s.file)&&typeof s.title==='string'&&typeof s.folder==='string'&&(!s.cover||safePath(s.cover))&&Array.isArray(s.outputs)&&s.outputs.every(validAsset)&&Array.isArray(s.related_paths)&&s.related_paths.every(safePath)&&Array.isArray(s.models)&&s.models.every((m:any)=>typeof m==='string')&&Array.isArray(s.sources)&&s.sources.every((m:any)=>typeof m==='string')&&Array.isArray(s.tags)&&s.tags.every((t:any)=>typeof t==='string')&&Number.isInteger(s.record_count)&&s.record_count>=0&&Number.isInteger(s.source_bytes)&&s.source_bytes>0&&s.counts&&typeof s.counts==='object'&&!Array.isArray(s.counts)&&Object.values(s.counts).every(n=>Number.isInteger(n)&&Number(n)>=0)
}
const safeRelativeFolder=(p:string)=>safeRelative(p)&&!p.includes('/')
const stamp=(x:TreeItem)=>Date.parse(x.uploadedAt||'')
export async function loadDay(day:string,signal?:AbortSignal):Promise<{records:Summary[];unregistered:Summary[];warnings:string[];files:TreeItem[]}>{
  if(!/^\d{4}\/\d{4}$/.test(day))throw Error('无效日期')
  const files=(await tree(day,true,signal)).filter(x=>x.type==='file'&&safePath(x.path)&&x.path.startsWith(day+'/'))
  const prefix=day+'/', present=new Set(files.map(f=>f.path)), names=files.filter(f=>themeName(f.path.slice(prefix.length))), index=files.find(f=>f.path===prefix+'index.jsonl')
  let records:Summary[]|null=null;const warnings:string[]=[]
  const manifest=files.find(f=>f.path===prefix+'_previews.json')
  if(index&&(!manifest||stamp(manifest)<stamp(index))&&Number.isFinite(stamp(index))&&names.every(f=>Number.isFinite(stamp(f))&&stamp(f)<stamp(index)&&Number.isInteger(f.size))){
    try{const text=await (await fetchPublic(assetURL(index.path),undefined,signal)).text();signal?.throwIfAborted();const rows=text.split(/\r?\n/).filter(l=>l.trim()).map(l=>JSON.parse(l));const found=new Set(rows.map(r=>r.file)),folders=new Set(rows.map(r=>r.folder));if(!rows.every(r=>validSummary(r)&&safeRelativeFolder(r.folder)&&r.outputs.every(a=>a.path.startsWith(prefix+r.folder+'/')))||folders.size!==rows.length||found.size!==rows.length||found.size!==names.length||!names.every(f=>rows.some(r=>r.file===f.path.slice(prefix.length)&&r.source_bytes===f.size)))throw Error('索引不完整');records=rows.map(toSummary)}catch{signal?.throwIfAborted();warnings.push('每日索引异常，已回退到独立 JSON。')}
  }else if(index){warnings.push('每日索引已过期，已回退到独立 JSON。')}
  if(!records){
    let thumbnails:Record<string,unknown>={}
    if(present.has(prefix+'_previews.json')){
      try{const m=await (await fetchPublic(assetURL(prefix+'_previews.json'),undefined,signal)).json();if(m?.version===1&&m.items&&typeof m.items==='object'&&!Array.isArray(m.items))thumbnails=m.items}
      catch{signal?.throwIfAborted();warnings.push('缩略图清单无法读取，使用原件。')}
    }
    records=[];for(let i=0;i<names.length;i+=6){signal?.throwIfAborted();const batch=names.slice(i,i+6);const results=await Promise.allSettled(batch.map(async f=>toSummary(summarizeTheme(applyThumbnailMap(await readTheme(f.path,signal),thumbnails,present),f.path.slice(prefix.length)))));signal?.throwIfAborted();results.forEach((r,j)=>{if(r.status==='fulfilled')records!.push(r.value);else warnings.push('无法读取 '+batch[j].path.slice(prefix.length))})}}
  const covered=new Set(records.flatMap(r=>[...r.related_paths,...r.outputs.map(a=>a.path)]))
  for(const r of records)for(const p of r.related_paths)if(p.startsWith(prefix)&&!present.has(p))warnings.push('记录引用的素材不存在：'+p)
  const unregistered:Summary[]=files.filter(f=>!covered.has(f.path)&&!generatedPreviewPath(f.path)&&inferKind(f.path)&&!f.path.endsWith('/prompts.md')).map(f=>({version:1,id:f.path,record:null,file:f.path,title:f.path.split('/').at(-1)!,operation:'import',group:f.path.slice(prefix.length).split('/').slice(0,-1).join('/')||'未分组',folder:'',tags:[],models:[],sources:[],counts:{[inferKind(f.path)!]:1},record_count:0,cover:undefined,outputs:[{path:f.path,kind:inferKind(f.path)!,role:'primary'}],related_paths:[f.path]}))
  signal?.throwIfAborted()
  records.sort((a,b)=>a.title.localeCompare(b.title))
  return {records,unregistered,warnings:[...new Set(warnings)],files}
}
