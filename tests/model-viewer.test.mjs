import test from 'node:test'
import assert from 'node:assert/strict'
import {inspectGLB,fetchGLB,supportsModelViewer,MAX_MODEL_BYTES} from '../src/model-viewer.ts'
function glb(data){
 const json=Buffer.from(JSON.stringify(data))
 const size=Math.ceil(json.length/4)*4, bytes=Buffer.alloc(20+size,32)
 bytes.writeUInt32LE(0x46546c67,0);bytes.writeUInt32LE(2,4);bytes.writeUInt32LE(bytes.length,8)
 bytes.writeUInt32LE(size,12);bytes.writeUInt32LE(0x4e4f534a,16);json.copy(bytes,20)
 return Uint8Array.from(bytes).buffer
}
test('GLB viewer only enables model3d GLB and rejects external resources',()=>{
 assert.equal(supportsModelViewer({kind:'model3d',path:'x.GLB'}),true)
 assert.equal(supportsModelViewer({kind:'model3d',path:'x.gltf'}),false)
 assert.equal(supportsModelViewer({kind:'splat3d',path:'x.glb'}),false)
 assert.equal(inspectGLB(glb({asset:{version:'2.0'}})).asset.version,'2.0')
 assert.throws(()=>inspectGLB(glb({asset:{version:'2.0'},images:[{uri:'https://example.org/a.png'}]})),/自包含/)
 assert.throws(()=>inspectGLB(new ArrayBuffer(20)),/无效/)
})
test('GLB streaming reports progress and enforces size and abort',async()=>{
 const real=globalThis.fetch,controller=new AbortController(),bytes=glb({asset:{version:'2.0'}})
 try{
  let loaded=0
  globalThis.fetch=async()=>new Response(bytes,{headers:{'Content-Length':String(bytes.byteLength)}})
  assert.deepEqual(await fetchGLB('https://example.org/model.glb',controller.signal,n=>loaded=n),bytes)
  assert.equal(loaded,bytes.byteLength)
  globalThis.fetch=async()=>new Response(bytes,{headers:{'Content-Length':String(MAX_MODEL_BYTES+1)}})
  await assert.rejects(fetchGLB('https://example.org/model.glb',controller.signal,()=>{}),/128 MiB/)
  controller.abort()
  globalThis.fetch=async()=>new Response(bytes)
  await assert.rejects(fetchGLB('https://example.org/model.glb',controller.signal,()=>{}),{name:'AbortError'})
 }finally{globalThis.fetch=real}
})

test('splat format dispatch respects asset kind and supported formats',async()=>{
 const {splatFormat}=await import('../src/model-viewer.ts')
 for(const ext of ['ply','spz','splat','ksplat'])assert.equal(splatFormat({kind:'splat3d',path:'scene.'+ext.toUpperCase()}),ext)
 assert.equal(splatFormat({kind:'data',path:'scene.ply'}),null)
 assert.equal(splatFormat({kind:'splat3d',path:'scene.sog'}),null)
})

test('splat inspection rejects ordinary point clouds, malformed splat and oversized PLY counts',async()=>{
 const {inspectSplat}=await import('../src/model-viewer.ts')
 const encode=s=>new TextEncoder().encode(s).buffer
 const props=['x','y','z','opacity','scale_0','scale_1','scale_2','rot_0','rot_1','rot_2','rot_3','f_dc_0','f_dc_1','f_dc_2']
 const ply=n=>encode('ply\nformat binary_little_endian 1.0\nelement vertex '+n+'\n'+props.map(p=>'property float '+p).join('\n')+'\nend_header\n')
 assert.doesNotThrow(()=>inspectSplat(ply(1),'ply'))
 assert.throws(()=>inspectSplat(ply(4000001),'ply'),/顶点数量/)
 assert.throws(()=>inspectSplat(encode('ply\nformat ascii 1.0\nelement vertex 1\nproperty float x\nend_header\n'),'ply'),/标准高斯/)
 assert.throws(()=>inspectSplat(new ArrayBuffer(31),'splat'),/长度/)
 assert.doesNotThrow(()=>inspectSplat(new ArrayBuffer(32),'splat'))
 assert.throws(()=>inspectSplat(new ArrayBuffer(32),'spz'),/SPZ/)
 assert.throws(()=>inspectSplat(new ArrayBuffer(0),'ksplat'),/空/)
})
