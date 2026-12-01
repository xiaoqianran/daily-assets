import type {Asset} from './contract.ts'

export const supportsModelViewer = (asset: Asset) => asset.kind === 'model3d' && /\.glb$/i.test(asset.path)
export const MAX_MODEL_BYTES = 128 * 1024 * 1024

// Reject malformed, non-GLB and external-resource models before parsing.
export function inspectGLB(buffer: ArrayBuffer) {
  if(buffer.byteLength < 20 || buffer.byteLength > MAX_MODEL_BYTES) throw Error('GLB 大小不受支持')
  const view = new DataView(buffer)
  if(view.getUint32(0,true)!==0x46546c67 || view.getUint32(4,true)!==2 || view.getUint32(8,true)!==buffer.byteLength) throw Error('无效 GLB 文件')
  const size=view.getUint32(12,true)
  if(view.getUint32(16,true)!==0x4e4f534a || size>buffer.byteLength-20 || size%4!==0) throw Error('无效 GLB JSON 块')
  const json=JSON.parse(new TextDecoder().decode(new Uint8Array(buffer,20,size)))
  if(json?.asset?.version!=='2.0')throw Error('仅支持 GLTF 2.0')
  for(const item of [...(json.buffers||[]),...(json.images||[])]){
    if(item.uri!==undefined && (typeof item.uri!=='string'||!item.uri.startsWith('data:')))throw Error('仅支持自包含 GLB，请下载原件')
  }
  return json
}

export async function fetchModelBytes(url:string,signal:AbortSignal,onProgress:(loaded:number,total:number)=>void){
  signal.throwIfAborted()
  const response=await fetch(url,{signal,credentials:'omit',referrerPolicy:'no-referrer'})
  if(!response.ok){await response.body?.cancel();throw Error('模型读取失败：HTTP '+response.status)}
  const total=Number(response.headers.get('Content-Length'))||0
  if(total>MAX_MODEL_BYTES){await response.body?.cancel();throw Error('模型超过 128 MiB 预览限制')}
  if(!response.body)throw Error('模型响应为空')
  const reader=response.body.getReader(),chunks:Uint8Array[]=[]
  let loaded=0
  try{
    while(true){
      signal.throwIfAborted()
      const {done,value}=await reader.read()
      if(done)break
      loaded+=value.byteLength
      if(loaded>MAX_MODEL_BYTES){await reader.cancel();throw Error('模型超过 128 MiB 预览限制')}
      chunks.push(value);onProgress(loaded,total)
    }
  }finally{reader.releaseLock()}
  signal.throwIfAborted()
  const bytes=new Uint8Array(loaded)
  let offset=0
  for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length}
  return bytes.buffer
}

export async function fetchGLB(url:string,signal:AbortSignal,onProgress:(loaded:number,total:number)=>void){
  const buffer=await fetchModelBytes(url,signal,onProgress)
  inspectGLB(buffer)
  return buffer
}
export function splatFormat(asset:Asset): 'ply'|'spz'|'splat'|'ksplat'|null {
  if(asset.kind!=='splat3d')return null
  const ext=asset.path.split('.').at(-1)?.toLowerCase()
  return ext==='ply'||ext==='spz'||ext==='splat'||ext==='ksplat'?ext:null
}
export function inspectSplat(buffer:ArrayBuffer,format:NonNullable<ReturnType<typeof splatFormat>>){
  const bytes=new Uint8Array(buffer)
  if(!bytes.length)throw Error('空的高斯场景')
  if(format==='splat'&&bytes.length%32!==0)throw Error('无效 SPLAT 数据长度')
  if(format==='ply'){
    const prefix=new TextDecoder().decode(bytes.subarray(0,65536))
    const header=prefix.split('end_header')[0]
    if(!/^ply\r?\n/.test(header)||!prefix.includes('end_header'))throw Error('无效 PLY 文件')
    const count=Number(header.match(/^element vertex (\d+)\r?$/m)?.[1])
    if(!Number.isSafeInteger(count)||count<1||count>4000000)throw Error('PLY 顶点数量不受支持')
    for(const property of ['x','y','z','opacity','scale_0','scale_1','scale_2','rot_0','rot_1','rot_2','rot_3','f_dc_0','f_dc_1','f_dc_2']){
      if(!header.split(/\r?\n/).some(line=>line.startsWith('property ')&&line.endsWith(' '+property)))throw Error('PLY 不是标准高斯场景')
    }
  }
  if(format==='spz'&&!(bytes[0]===0x1f&&bytes[1]===0x8b)&&!(bytes[0]===0x4e&&bytes[1]===0x47&&bytes[2]===0x53&&bytes[3]===0x50))throw Error('无效 SPZ 文件')
}
