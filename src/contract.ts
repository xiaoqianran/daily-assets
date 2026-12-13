import Ajv from 'ajv/dist/2020.js'
import schema from '../schema/theme.schema.json' with { type: 'json' }

export interface Asset {
  path: string
  kind: string
  role?: string
  title?: string
  format?: string
  preview?: string
  files?: string[]
}
export type Reference = string | {path:string; role:string; kind?:string}
export type Output = string | {path:string; kind?:string; title?:string; format?:string; preview?:string; files?:string[]}
export interface RecordEntry {
  id?:string; role?:string; shot?:string; created_at?:string
  title?:string; source?:string; model?:string; prompt?:string|Record<string,string>
  prompt_status?:string; references?:Reference[]; start_frame?:string; end_frame?:string
  parameters?:Record<string,unknown>; notes?:string; status?:'draft'|'complete'; outputs:Output[]
}
export interface ThemeFile {
  version:1; type?:'film'; title:string; folder:string; description?:string; tags?:string[]; cover?:string; records:RecordEntry[]
}
export interface NormalizedRecord extends Omit<RecordEntry,'prompt'|'references'|'start_frame'|'end_frame'|'outputs'> {
  prompt?:Record<string,string>; inputs:Asset[]; outputs:Asset[]
}
export interface Theme extends Omit<ThemeFile,'records'> {records:NormalizedRecord[]}
const ajv = new Ajv({allErrors:true,strict:true})
const validate = ajv.compile<ThemeFile>(schema)

export const safeRelative=(p:unknown):p is string=>typeof p==='string'&&!!p&&!/[\\\x00-\x1f\x7f]/.test(p)&&!/^\w+:/.test(p)&&p.split('/').every(x=>x&&x!=='.'&&x!=='..')
export const safePath=(p:unknown):p is string=>safeRelative(p)&&/^\d{4}\/\d{4}\//.test(p)
export const themeName=(p:string)=>safeRelative(p)&&!p.includes('/')&&p.endsWith('.json')&&p!=='_previews.json'
export function resolvePath(day:string,folder:string,path:string):string {
  if(!/^\d{4}\/\d{4}$/.test(day)||!safeRelative(folder)||folder.includes('/'))throw Error('无效日期或主题目录')
  if(path.startsWith('/')){const p=path.slice(1);if(!safePath(p))throw Error('无效跨主题路径');return p}
  if(!safeRelative(path))throw Error('无效素材路径: '+path)
  return day+'/'+folder+'/'+path
}
export function inferKind(path:string):string|null {
  if(/\.(png|jpe?g|webp|gif|avif|bmp|tiff?)$/i.test(path))return 'image'
  if(/\.(mp4|webm|mov|m4v|ogv|mkv)$/i.test(path))return 'video'
  if(/\.(mp3|wav|flac|ogg|m4a|aac|opus)$/i.test(path))return 'audio'
  if(/\.(glb|gltf|obj|stl|fbx|usdz|usd|usda|usdc)$/i.test(path))return 'model3d'
  if(/\.(splat|ksplat|spz|sog)$/i.test(path))return 'splat3d'
  if(/\.(ply|las|pcd)$/i.test(path))return 'data'
  if(/\.(pdf|docx|txt|md)$/i.test(path))return 'document'
  return null
}
export function normalizeTheme(value:unknown,day:string):Theme {
  if(!validate(value))throw Error('主题 JSON 不符合 V1：'+ajv.errorsText(validate.errors))
  const t=value,path=(p:string)=>resolvePath(day,t.folder,p)
  path('placeholder')
  const owned=new Set<string>(), ids=new Set<string>()
  const records=t.records.map(r=>{
    if(r.id){if(ids.has(r.id))throw Error("重复创作记录 ID: "+r.id);ids.add(r.id)}
    const {references,start_frame,end_frame,prompt,outputs,...rest}=r
    const input=(a:Reference,role='reference'):Asset=>{
      const v=typeof a==='string'?{path:a,role}:a
      return {path:path(v.path),kind:v.kind||inferKind(v.path)||'file',role:v.role}
    }
    const inputs:Asset[]=[
      ...(start_frame?[input(start_frame,'start_frame')]:[]),
      ...(end_frame?[input(end_frame,'end_frame')]:[]),
      ...(references||[]).map(a=>input(a))
    ]
    const resolved=outputs.map(a=>{
      const v=typeof a==='string'?{path:a}:a
      if(v.path.startsWith('/'))throw Error('输出作品必须位于主题目录: '+v.path)
      const p=path(v.path)
      if(owned.has(p))throw Error('重复输出作品: '+p)
      owned.add(p)
      return {...v,path:p,kind:v.kind||inferKind(v.path)||'file',...(v.preview?{preview:path(v.preview)}:{}),...(v.files?{files:v.files.map(path)}:{})}
    })
    return {...rest,inputs,outputs:resolved,...(prompt!==undefined?{prompt:typeof prompt==='string'?{text:prompt}:prompt}:{})}
  })
  return {...t,...(t.cover?{cover:path(t.cover)}:{}),records}
}
export function summarizeTheme(t:Theme,file:string) {
  const outputs=t.records.flatMap(r=>r.outputs)
  const assets=t.records.flatMap(r=>[...r.inputs,...r.outputs])
  const counts:Record<string,number>=Object.create(null)
  for(const a of outputs)counts[a.kind]=(counts[a.kind]||0)+1
  return {
    version:1 as const,...(t.type?{type:t.type}:{}),file,title:t.title,folder:t.folder,cover:t.cover,
    tags:t.tags||[],
    models:[...new Set(t.records.map(r=>r.model).filter((x):x is string=>!!x))],
    sources:[...new Set(t.records.map(r=>r.source).filter((x):x is string=>!!x))],
    counts,record_count:t.records.length,
    outputs:outputs.map(({path,kind,title,preview,format})=>({path,kind,title,preview,format})),
    related_paths:[...new Set([t.cover,...assets.flatMap(a=>[a.path,a.preview,...(a.files||[])])].filter((x):x is string=>!!x))]
  }
}
export type ThemeSummary=ReturnType<typeof summarizeTheme>

export function generatedPreviewPath(path: string): boolean {
  return safePath(path)&&/^\d{4}\/\d{4}\/[^/]+\/_previews\/[a-f0-9]{64}\.webp$/.test(path)
}
export function applyThumbnailMap(theme: Theme, items: Record<string,unknown>, present: Set<string>): Theme {
  return {...theme,records:theme.records.map(record=>({...record,outputs:record.outputs.map(asset=>{
    const preview=items[asset.path]
    if(asset.preview||asset.kind!=='image'||typeof preview!=='string'||!generatedPreviewPath(preview)||!present.has(preview)||preview.split('/').slice(0,3).join('/')!==asset.path.split('/').slice(0,3).join('/'))return asset
    return {...asset,preview}
  })}))}
}
