import test from 'node:test'
import assert from 'node:assert/strict'
import {handle,upstreamURL,previewTarget} from '../worker/index.mjs'
import {assetURL,previewURL,fetchPublic,metadataRoutes,METADATA_PROXY} from '../src/archive.ts'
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

test('preview URL only accepts allowlisted media under the archive date hierarchy',()=>{
  const path='2026/1129/p001/水墨图.png'
  assert.equal(previewTarget(new URL(previewURL(path))).href,hf+'/buckets/seachen/daily-assets/resolve/'+path.split('/').map(encodeURIComponent).join('/'))
  assert.equal(previewURL(path),METADATA_PROXY+'/api/preview/2026/1129/p001/%E6%B0%B4%E5%A2%A8%E5%9B%BE.png')
  for(const path of [
    '/api/preview/2026/1129/p001/document.pdf',
    '/api/preview/2026/1129/p001%2Fescape.png',
    '/api/preview/2026/1129/p001/image.png?url=https://evil.example',
    '/api/preview/2026/1129/p001/image.svg',
    '/api/preview/2026/1129/p001/%zz.png'
  ]) assert.equal(previewTarget(new URL(METADATA_PROXY+path)),null,path)
  assert.throws(()=>previewURL('../outside.png'))
})

test('preview proxy follows HF redirect and serves a clean cacheable cross-origin image',async()=>{
  const path='2026/1129/p001/photo.png'
  const calls=[]
  const pending=[]
  const store=new Map()
  const cache={match:async k=>store.get(k.url)?.clone(),put:async(k,r)=>store.set(k.url,r)}
  const ctx={waitUntil:p=>pending.push(p)}
  const fetcher=async(target,options)=>{
    calls.push({target:String(target),redirect:options.redirect})
    return new Response(new Uint8Array([137,80,78,71,13,10,26,10]),{headers:{'Content-Type':'image/png','Content-Length':'8'}})
  }
  const url=METADATA_PROXY+'/api/preview/'+path.split('/').map(encodeURIComponent).join('/')
  const response=await handle(new Request(url),env,ctx,fetcher,cache)
  assert.equal(response.status,200)
  assert.equal(response.headers.get('Content-Type'),'image/png')
  assert.equal(response.headers.get('Cross-Origin-Resource-Policy'),'cross-origin')
  assert.equal(response.headers.get('Access-Control-Allow-Origin'),'*')
  assert.equal(response.headers.get('X-Content-Type-Options'),'nosniff')
  assert.equal(response.headers.get('X-Daily-Assets-Preview'),'1')
  assert.match(response.headers.get('Cache-Control'),/s-maxage=86400/)
  assert.deepEqual([...new Uint8Array(await response.arrayBuffer())],[137,80,78,71,13,10,26,10])
  await Promise.all(pending)
  const cached=await handle(new Request(url),env,ctx,fetcher,cache)
  assert.equal(cached.status,200)
  assert.equal(calls.length,1)
  assert.equal(calls[0].redirect,'follow')
})

test('preview proxy rejects non-image responses, oversized files and non-HF redirect hosts',async()=>{
  const url=METADATA_PROXY+'/api/preview/2026/1129/p001/photo.png'
  assert.equal((await handle(new Request(url),env,null,async()=>new Response('not image',{headers:{'Content-Type':'text/html'}}),null)).status,415)
  assert.equal((await handle(new Request(url),env,null,async()=>new Response('large',{headers:{'Content-Type':'image/png','Content-Length':String(17*1024*1024)}}),null)).status,413)
  const external=new Response('bad',{headers:{'Content-Type':'image/png'}})
  Object.defineProperty(external,'url',{value:'https://evil.example/image.png'})
  assert.equal((await handle(new Request(url),env,null,async()=>external,null)).status,502)
  assert.equal((await handle(new Request(url,{method:'POST'}),env,null,async()=>new Response(),null)).status,405)
})


test('media Range streaming preserves 206, headers and bytes without caching partial responses',async()=>{
  const url=previewURL('2026/1129/v001/video.mp4')
  let writes=0
  const cache={match:async req=>{assert.equal(req.headers.get('Range'),'bytes=10-12');return undefined},put:async()=>{writes++}}
  const r=await handle(new Request(url,{headers:{Range:'bytes=10-12'}}),env,{waitUntil:()=>{}},async(target,options)=>{
    assert.equal(target.href,hf+file+'v001/video.mp4')
    assert.equal(options.headers.get('Range'),'bytes=10-12')
    assert.equal(options.headers.get('Accept-Encoding'),'identity')
    return new Response(new Uint8Array([1,2,3]),{status:206,headers:{'Content-Type':'video/mp4','Content-Range':'bytes 10-12/100','Content-Length':'3','Accept-Ranges':'bytes'}})
  },cache)
  assert.equal(r.status,206)
  assert.equal(r.headers.get('Content-Range'),'bytes 10-12/100')
  assert.equal(r.headers.get('Content-Type'),'video/mp4')
  assert.equal(r.headers.get('Accept-Ranges'),'bytes')
  assert.deepEqual([...new Uint8Array(await r.arrayBuffer())],[1,2,3])
  assert.equal(writes,0)
})

test('media HEAD, invalid ranges, unsatisfiable range and full response fallback',async()=>{
  const url=previewURL('2026/1129/v001/video.mp4')
  const head=await handle(new Request(url,{method:'HEAD'}),env,null,async(target,options)=>{
    assert.equal(options.method,'HEAD')
    return new Response(null,{headers:{'Content-Length':'100','Content-Type':'video/mp4','Accept-Ranges':'bytes'}})
  },null)
  assert.equal(head.status,200);assert.equal(head.headers.get('Content-Length'),'100');assert.equal(await head.text(),'')
  const invalid=await handle(new Request(url,{headers:{Range:'bytes=0-1,3-4'}}),env,null,async()=>{throw Error('must not fetch')},null)
  assert.equal(invalid.status,400)
  const beyond=await handle(new Request(url,{headers:{Range:'bytes=100-'}}),env,null,async()=>new Response(null,{status:416,headers:{'Content-Range':'bytes */100'}}),null)
  assert.equal(beyond.status,416);assert.equal(beyond.headers.get('Content-Range'),'bytes */100')
  const full=await handle(new Request(url,{headers:{Range:'bytes=0-'}}),env,null,async()=>new Response('full',{headers:{'Content-Type':'video/mp4'}}),null)
  assert.equal(full.status,200);assert.equal(await full.text(),'full')
})

test('image preview with missing length enforces actual byte limit',async()=>{
 const url=previewURL('2026/1129/p001/photo.png')
 const make=bytes=>new Response(new Uint8Array(bytes),{headers:{'Content-Type':'image/png'}})
 const small=await handle(new Request(url),env,null,async()=>make(8),null)
 assert.equal(small.status,200);assert.equal(small.headers.get('Content-Length'),'8')
 assert.equal((await small.arrayBuffer()).byteLength,8)
 const large=await handle(new Request(url),env,null,async()=>make(16*1024*1024+1),null)
 assert.equal(large.status,413)
})

test('every valid subrange of a small video preserves the selected bytes and bounds', async () => {
  const bytes = Uint8Array.from({length: 12}, (_, i) => i)
  for (let start = 0; start < bytes.length; start++) {
    for (let end = start; end < bytes.length; end++) {
      const range = 'bytes=' + start + '-' + end
      const bounds = 'bytes ' + start + '-' + end + '/' + bytes.length
      const req = new Request(previewURL('2026/1129/p001/sample.mp4'), {headers: {Range: range}})
      const part = bytes.slice(start, end + 1)
      const response = await handle(req, env, null, async (_, options) => {
        assert.equal(new Headers(options.headers).get('range'), range)
        return new Response(part, {status: 206, headers: {'Content-Type': 'video/mp4', 'Content-Range': bounds}})
      })
      assert.equal(response.status, 206)
      assert.equal(response.headers.get('content-range'), bounds)
      assert.deepEqual(new Uint8Array(await response.arrayBuffer()), part)
    }
  }
})
