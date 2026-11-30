import test from 'node:test'
import assert from 'node:assert/strict'
import {handle,upstreamURL} from '../worker/index.mjs'
import {assetURL,fetchPublic,metadataRoutes,METADATA_PROXY} from '../src/archive.ts'
const hf='https://huggingface.co'
const tree='/api/buckets/seachen/daily-assets/tree'
const file='/buckets/seachen/daily-assets/resolve/2026/1129/'
const proxy=path=>METADATA_PROXY+'/api/hf'+path
const request=(path,options)=>new Request(proxy(path),options)
const env={ASSETS:{fetch:async()=>new Response('static')}}
test('fixed bucket metadata paths only, Unicode and cursor preserved',()=>{
  assert.equal(upstreamURL(new URL(proxy(tree+'/2026%2F1129?recursive=true&cursor=a%2Bb'))).href,hf+tree+'/2026%2F1129?cursor=a%2Bb&recursive=true')
  assert.equal(upstreamURL(new URL(proxy(file+'古风.json'))).href,hf+file+encodeURIComponent('古风.json'))
  for(const path of [file+'p001/scene.json',file+'image.png',file+'video.mp4',file+'a%2Fb.json',file+'a%5Cb.json',file+'a%00.json',file+'index.jsonl?url=https://other.example',tree+'/2026/p001',tree+'?recursive=true&recursive=false',tree+'?url=https://other.example','/api/buckets/other/bucket/tree']){
    assert.equal(upstreamURL(new URL(proxy(path))),null,path)
  }
})
test('worker forwards metadata, exposes pagination, caches successes and delegates static assets',async()=>{
  const store=new Map(), pending=[]
  const cache={match:async k=>store.get(k.url)?.clone(),put:async(k,r)=>{store.set(k.url,r)}}
  const ctx={waitUntil:p=>pending.push(p)}
  let calls=0
  const fetcher=async(target,options)=>{
    calls++; assert.equal(target.origin,hf);assert.equal(options.redirect,'follow')
    return new Response('[{"type":"directory","path":"2026"}]',{headers:{Link:'<'+hf+tree+'?cursor=next>; rel="next"','Set-Cookie':'private'}})
  }
  const r=await handle(request(tree+'?recursive=false'),env,ctx,fetcher,cache)
  assert.equal(r.status,200); assert.equal(r.headers.get('access-control-allow-origin'),'*');assert.equal(r.headers.get('X-Daily-Assets-Proxy'),'1')
  assert.match(r.headers.get('Link'),/cursor=next/);assert.equal(r.headers.get('Set-Cookie'),null);assert.equal(r.headers.get('Cache-Control'),'public, max-age=30')
  assert.equal((await r.json())[0].path,'2026'); await Promise.all(pending)
  assert.equal((await handle(request(tree+'?recursive=false'),env,ctx,fetcher,cache)).status,200)
  assert.equal(calls,1)
  assert.equal(await (await handle(new Request(METADATA_PROXY+'/'),env,ctx,fetcher,cache)).text(),'static')
})
test('worker rejects unsafe paths, methods, upstream errors and oversized metadata',async()=>{
  const never=async()=>{throw Error('unexpected request')}
  assert.equal((await handle(request(file+'image.png'),env,null,never)).status,404)
  assert.equal((await handle(request(tree,{method:'POST'}),env,null,never)).status,405)
  assert.equal((await handle(request(tree+'/%zz'),env,null,never)).status,400)
  assert.equal((await handle(request(tree),env,null,async()=>new Response('private',{status:403}))).status,502)
  assert.equal((await handle(request(tree),env,null,async()=>new Response(null,{status:404}))).status,404)
  assert.equal((await handle(request(file+'big.json'),env,null,async()=>new Response(new Uint8Array(4*1024*1024+1)))).status,413)
  assert.equal((await handle(request(tree),env,null,never)).headers.get('Cache-Control'),'no-store')
})
test('CF uses same-origin first; GitHub Pages direct first; media remains HF',async()=>{
  const url=hf+tree+'?recursive=false',pages='https://xiaoqianran.github.io'
  assert.equal(metadataRoutes(url,METADATA_PROXY)[0].href,proxy(tree+'?recursive=false'))
  assert.equal(metadataRoutes(url,pages)[0].href,url)
  assert.equal(assetURL('2026/1129/p001/photo.png'),hf+file+'p001/photo.png')
  const real=globalThis.fetch
  try{
    for(const origin of [pages,METADATA_PROXY]){
      let calls=[]
      globalThis.fetch=async input=>{
        calls.push(String(input))
        if(calls.length===1)throw Error('network failure')
        return new Response('[]',{headers:{'X-Daily-Assets-Proxy':'1'}})
      }
      assert.deepEqual(await (await fetchPublic(url,origin)).json(),[])
      assert.deepEqual(calls,metadataRoutes(url,origin).map(String))
    }
    let count=0
    globalThis.fetch=async()=>++count===1?new Response('<html>old deployment</html>'):new Response('[]')
    assert.deepEqual(await (await fetchPublic(url,METADATA_PROXY)).json(),[])
    globalThis.fetch=async()=>{throw Error('blocked')}
    await assert.rejects(fetchPublic(url,pages),/HF 直连.*Cloudflare 代理/)
  }finally{globalThis.fetch=real}
})
