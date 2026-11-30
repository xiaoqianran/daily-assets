import test from 'node:test'
import assert from 'node:assert/strict'
import {loadDay,assetURL,years,days,readTheme} from '../src/archive.ts'
import {normalizeTheme,summarizeTheme} from '../src/contract.ts'
const day='2026/1129',file='p001-古风人物.json',img=day+'/p001/图.png',raw=day+'/p001/manual.mp4'
const t={version:1,title:'古风',folder:'p001',records:[{source:'chatgpt',model:'example-model',prompt:'原始提示词',outputs:['图.png']}]}
const json=JSON.stringify(t),bytes=Buffer.byteLength(json)
const summary={...summarizeTheme(normalizeTheme(t,day),file),source_bytes:bytes}
const item=(path,uploadedAt='2026-11-29T12:00:00Z',size=10)=>({type:'file',path,uploadedAt,size})
const response=(body,headers={})=>new Response(body,{status:200,headers})
test('index fast path and conservative fallback for stale, malformed, equal-time, changed size or missing index',async()=>{
 const real=globalThis.fetch
 try{
  for(const scenario of ['fresh','stale','malformed','equal','size','missing','missing-entry']){
   const calls=[]
   globalThis.fetch=async input=>{
    const u=String(input);calls.push(u)
    if(u.includes('/tree')){
     const rows=[item(day+'/'+file,undefined,scenario==='size'?bytes+1:bytes),item(img),item(raw),item(day+'/p001/world.json'),item(day+'/p001/prompts.md')]
     if(scenario!=='missing')rows.push(item(day+'/index.jsonl',scenario==='stale'?'2026-11-29T11:00:00Z':scenario==='equal'?'2026-11-29T12:00:00Z':'2026-11-29T13:00:00Z'))
     return response(JSON.stringify(rows))
    }
    if(u.endsWith('index.jsonl'))return response(scenario==='malformed'?'invalid':scenario==='missing-entry'?'':JSON.stringify(summary)+'\n')
    if(decodeURIComponent(u).endsWith(file))return response(json)
    throw Error(u)
   }
   const d=await loadDay(day)
   assert.equal(d.records.length,1,scenario);assert.equal(d.records[0].record,file);assert.deepEqual(d.records[0].sources,['chatgpt']);assert.deepEqual(d.records[0].models,['example-model']);assert.equal(d.unregistered.length,1);assert.equal(d.unregistered[0].outputs[0].path,raw)
   assert.equal(calls.some(x=>decodeURIComponent(x).endsWith(file)),scenario!=='fresh',scenario)
  }
 }finally{globalThis.fetch=real}
})
test('hierarchy and pagination',async()=>{
 const real=globalThis.fetch;try{
  globalThis.fetch=async input=>{
   const u=new URL(String(input))
   if(u.pathname.endsWith('/tree')&&!u.searchParams.has('cursor'))return response(JSON.stringify([{type:'directory',path:'2026'}]),{Link:'<'+u.href+'&cursor=next>; rel="next"'})
   if(u.pathname.endsWith('/tree'))return response(JSON.stringify([{type:'directory',path:'2025'}]))
   return response(JSON.stringify([{type:'directory',path:day}]))
  }
  assert.deepEqual(await years(),['2026','2025']);assert.deepEqual(await days('2026'),[day])
 }finally{globalThis.fetch=real}
})
test('malformed source JSON is rejected by the same validator as CLI',async()=>{
 const real=globalThis.fetch;try{globalThis.fetch=async()=>response(JSON.stringify({...t,tags:42}));await assert.rejects(readTheme(day+'/'+file),/不符合 V1/)}finally{globalThis.fetch=real}
})
test('safe Unicode URL',()=>{assert.match(assetURL(img),/%E5%9B%BE/);assert.throws(()=>assetURL(day+'/../x'))})

test('gallery separates themes and individual works, filters true media type and opens correct record', async()=>{
 const {galleryItems, initialRecord, coverAsset}=await import('../src/gallery.ts')
 const theme=normalizeTheme({...t,cover:'图.png',records:[
  {status:'draft',prompt:'draft',outputs:[]},
  {model:'example-model',outputs:['图.png']},
  {model:'video-model',outputs:['video.mp4']},
 ]},day)
 const s={...summarizeTheme(theme,file),id:file,record:file,group:theme.folder,operation:'theme'}
 assert.equal(galleryItems([s],'themes').length,1)
 assert.equal(galleryItems([s],'works').length,2)
 assert.equal(galleryItems([s],'works','video').length,1)
 assert.equal(galleryItems([s],'themes','video').length,1)
 assert.equal(galleryItems([s],'works','','video.mp4').length,1)
 assert.equal(galleryItems([s],'themes','','missing').length,0)
 assert.equal(coverAsset(s).path,img)
 assert.equal(initialRecord(theme),1)
 assert.equal(initialRecord(theme,galleryItems([s],'works','video')[0].asset),2)
})

test('viewing room opens selected output, skips drafts, and navigates both directions',async()=>{
 const {galleryItems,itemPreview,initialRecord,initialOutput,adjacentArtwork}=await import('../src/gallery.ts')
 const theme=normalizeTheme({...t,cover:'图.png',records:[
   {outputs:['图.png','图二.png']},
   {status:'draft',outputs:[]},
   {outputs:['movie.mp4','last.mp4']}
 ]},day)
 const summary={...summarizeTheme(theme,file),id:file,record:file,group:theme.folder,operation:'theme'}
 const selected=galleryItems([summary],'works','video')[1]
 assert.equal(initialRecord(theme,selected.asset),2)
 assert.equal(initialOutput(theme,2,selected.asset),1)
 assert.equal(itemPreview(selected).preview,img)
 assert.equal(selected.asset.preview,undefined)
 assert.deepEqual(adjacentArtwork(theme,0,0,1),{record:0,output:1})
 assert.deepEqual(adjacentArtwork(theme,0,1,1),{record:2,output:0})
 assert.deepEqual(adjacentArtwork(theme,2,0,-1),{record:0,output:1})
 assert.deepEqual(adjacentArtwork(theme,1,0,1),{record:2,output:0})
 assert.deepEqual(adjacentArtwork(theme,1,0,-1),{record:0,output:1})
 assert.equal(adjacentArtwork(theme,0,0,-1),null)
 assert.equal(adjacentArtwork(theme,2,1,1),null)
})
