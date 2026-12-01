import {createHash,randomUUID} from 'node:crypto'
import {createReadStream} from 'node:fs'
import {mkdir,rename,rm,readFile,writeFile,lstat,realpath,open} from 'node:fs/promises'
import {resolve,dirname,relative,sep} from 'node:path'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'

const run=promisify(execFile)
const preset='webp-v1-640-q78'
const inside=(root,path)=>{const r=relative(root,path);return r!==''&&r!=='..'&&!r.startsWith('..'+sep)}
async function digest(path){
  const hash=createHash('sha256')
  for await(const chunk of createReadStream(path))hash.update(chunk)
  return hash.digest('hex')
}
async function validWebp(path){
  try{
    const info=await lstat(path)
    if(!info.isFile()||info.size<12)return false
    const f=await open(path,'r')
    try{const b=Buffer.alloc(12);await f.read(b,0,12,0);return b.toString('ascii',0,4)==='RIFF'&&b.toString('ascii',8,12)==='WEBP'}
    finally{await f.close()}
  }catch(e){if(e.code==='ENOENT')return false;throw e}
}
async function thumbnailIdentity(root,assetPath){
  const source=resolve(root,assetPath)
  const actual=await realpath(source),base=await realpath(root)
  if(!inside(base,actual))throw Error('素材链接超出归档目录')
  const sourceHash=await digest(actual)
  const parts=assetPath.split('/')
  const folder=parts.slice(0,3).join('/')
  const key=createHash('sha256').update(preset+'\0'+assetPath+'\0'+sourceHash).digest('hex')
  const path=folder+'/_previews/'+key+'.webp',dest=resolve(root,path)
  return {actual,base,sourceHash,path,dest}
}
export async function existingThumbnail(root,assetPath,expected){
  const {path,dest}=await thumbnailIdentity(root,assetPath)
  return path===expected&&await validWebp(dest)?path:null
}
export async function generateThumbnail(root,assetPath){
  const {actual,base,sourceHash,path,dest}=await thumbnailIdentity(root,assetPath)
  await mkdir(dirname(dest),{recursive:true})
  if(!inside(base,await realpath(dirname(dest))))throw Error('预览目录超出归档目录')
  if(await validWebp(dest))return {path,created:false}
  const tmp=dest+'.tmp-'+randomUUID()+'.webp'
  try{
    await run('ffmpeg',['-nostdin','-hide_banner','-loglevel','error','-y','-threads','1','-i',actual,'-frames:v','1','-vf',"scale=w='min(640,iw)':h='min(640,ih)':force_original_aspect_ratio=decrease",'-c:v','libwebp','-quality','78','-compression_level','4','-threads','1',tmp],{timeout:60000,maxBuffer:65536})
    if(!await validWebp(tmp))throw Error('无效 WebP 输出')
    if(await digest(actual)!==sourceHash)throw Error('转换期间原件发生变化')
    // Do not replace originals or user previews; only content-addressed derived files.
    await rename(tmp,dest)
    return {path,created:true}
  }finally{await rm(tmp,{force:true})}
}
export async function readThumbnailMap(dir){
  try{
    const data=JSON.parse(await readFile(resolve(dir,'_previews.json'),'utf8'))
    return data?.version===1&&data.items&&typeof data.items==='object'&&!Array.isArray(data.items)?data.items:{}
  }catch(e){if(e.code==='ENOENT'||e instanceof SyntaxError)return {};throw e}
}
export async function writeThumbnailMap(dir,items){
  const dest=resolve(dir,'_previews.json'),tmp=dest+'.tmp-'+randomUUID()
  try{await writeFile(tmp,JSON.stringify({version:1,items},null,2)+'\n',{flag:'wx'});await rename(tmp,dest)}
  finally{await rm(tmp,{force:true})}
}
