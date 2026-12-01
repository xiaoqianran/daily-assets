const HOST = 'https://huggingface.co'
const BUCKET = 'seachen/daily-assets'
const PREFIX = '/api/hf'
const PREVIEW_PREFIX = '/api/preview/'
const TREE = '/api/buckets/' + BUCKET + '/tree'
const FILE = '/buckets/' + BUCKET + '/resolve/'
const MAX_BYTES = 4 * 1024 * 1024
const MAX_PREVIEW_BYTES = 16 * 1024 * 1024
const MEDIA_TYPES = {mp4:'video/mp4',webm:'video/webm',mp3:'audio/mpeg',m4a:'audio/mp4',wav:'audio/wav',ogg:'audio/ogg',flac:'audio/flac',png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',webp:'image/webp',gif:'image/gif',avif:'image/avif',bmp:'image/bmp',tif:'image/tiff',tiff:'image/tiff'}

// Only the public archive hierarchy and top-level daily metadata are exposed.
export function upstreamURL(url) {
  if (!url.pathname.startsWith(PREFIX + '/')) return null
  const path = url.pathname.slice(PREFIX.length)
  if (path === TREE || path.startsWith(TREE + '/')) {
    const suffix = decodeURIComponent(path.slice(TREE.length))
    if (!/^(?:|\/\d{4}(?:\/\d{4})?)$/.test(suffix)) return null
    for (const [key, value] of url.searchParams) {
      if (url.searchParams.getAll(key).length !== 1) return null
      if (key === 'recursive' && /^(true|false)$/.test(value)) continue
      if (key === 'cursor' && value.length <= 4096) continue
      if (key === 'limit' && /^\d{1,4}$/.test(value) && +value > 0 && +value <= 1000) continue
      return null
    }
    const target = new URL(HOST + TREE + (suffix ? '/' + encodeURIComponent(suffix.slice(1)) : ''))
    target.search = url.search
    target.searchParams.sort()
    return target
  }
  if (path.startsWith(FILE) && !url.search) {
    const parts = path.slice(FILE.length).split('/').map(decodeURIComponent)
    if (parts.length !== 3 || !/^\d{4}$/.test(parts[0]) || !/^\d{4}$/.test(parts[1])) return null
    const name = parts[2]
    if (!name || /[\/\\\x00-\x1f\x7f]/.test(name) || /^\w+:/.test(name) || !(name === 'index.jsonl' || name.endsWith('.json'))) return null
    return new URL(HOST + FILE + parts.map(encodeURIComponent).join('/'))
  }
  return null
}


// Preview requests are limited to allowlisted media inside the public archive bucket.
export function previewTarget(url) {
  if (!url.pathname.startsWith(PREVIEW_PREFIX) || url.search) return null
  let parts
  try { parts = url.pathname.slice(PREVIEW_PREFIX.length).split('/').map(decodeURIComponent) }
  catch { return null }
  if (parts.length < 3 || !/^\d{4}$/.test(parts[0]) || !/^\d{4}$/.test(parts[1])) return null
  if (parts.some(part => !part || part === '.' || part === '..' || /[\/\\\x00-\x1f\x7f]/.test(part) || /^\w+:/.test(part))) return null
  const ext = parts.at(-1).split('.').at(-1).toLowerCase()
  if (!Object.hasOwn(MEDIA_TYPES, ext)) return null
  return new URL(HOST + FILE + parts.map(encodeURIComponent).join('/'))
}

const headers = () => new Headers({
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Expose-Headers': 'Link, X-Daily-Assets-Proxy',
  'X-Daily-Assets-Proxy': '1',
  'X-Content-Type-Options': 'nosniff',
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store'
})
const error = (status, message) => new Response(JSON.stringify({error:message}), {status, headers:headers()})

async function readBounded(response, limit = MAX_BYTES) {
  if (Number(response.headers.get('Content-Length')) > limit) {
    await response.body?.cancel()
    throw new RangeError('Metadata exceeds size limit')
  }
  if (!response.body) return new Uint8Array()
  const reader = response.body.getReader()
  const chunks = []
  let size = 0
  try {
    while (true) {
      const {done, value} = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > limit) { await reader.cancel(); throw new RangeError('Metadata exceeds size limit') }
      chunks.push(value)
    }
  } finally { reader.releaseLock() }
  const result = new Uint8Array(size)
  let offset = 0
  for (const chunk of chunks) { result.set(chunk, offset); offset += chunk.byteLength }
  return result
}

async function handlePreview(request, url, ctx, fetcher, cache) {
  const target = previewTarget(url)
  if (!target) return error(404, 'Preview path not allowed')
  const type = MEDIA_TYPES[target.pathname.split('.').at(-1).toLowerCase()]
  const image = type.startsWith('image/')
  const range = request.headers.get('Range')
  if (range && !/^bytes=(?:\d+-\d*|-\d+)$/.test(range)) return error(400, 'Invalid byte range')
  const upstreamHeaders = new Headers({'Accept-Encoding':'identity'})
  for (const name of ['Range', 'If-Range']) {
    const value = request.headers.get(name)
    if (value) upstreamHeaders.set(name, value)
  }
  const key = new Request(url.origin + PREVIEW_PREFIX + target.pathname.slice(FILE.length))
  // Cache API may satisfy a range from a previously cached complete object.
  if (cache && request.method === 'GET' && !upstreamHeaders.has('If-Range')) {
    try {
      const hit = await cache.match(range ? new Request(key, {headers:{Range:range}}) : key)
      if (hit && (!range || hit.status === 206 || hit.status === 416)) return hit
    } catch {}
  }
  try {
    // Bound connection/redirect time only, not the lifetime of a playing stream.
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 20000)
    let upstream
    try {
      upstream = await fetcher(target, {method:request.method, headers:upstreamHeaders, redirect:'follow', signal:controller.signal})
    } finally { clearTimeout(timer) }
    const finalURL = upstream.url ? new URL(upstream.url) : null
    if (finalURL && (finalURL.protocol !== 'https:' || (finalURL.hostname !== 'huggingface.co' && !finalURL.hostname.endsWith('.huggingface.co') && !finalURL.hostname.endsWith('.hf.co')))) {
      await upstream.body?.cancel()
      return error(502, 'Unexpected preview host')
    }
    if (upstream.status === 416) {
      await upstream.body?.cancel()
      const h = headers()
      const contentRange = upstream.headers.get('Content-Range')
      if (contentRange) h.set('Content-Range', contentRange)
      return new Response(null, {status:416, headers:h})
    }
    if (upstream.status !== 200 && upstream.status !== 206) {
      await upstream.body?.cancel()
      return error(upstream.status === 404 ? 404 : 502, 'HF preview HTTP ' + upstream.status)
    }
    const declared = (upstream.headers.get('Content-Type') || '').split(';')[0].trim().toLowerCase()
    if (declared && declared !== 'application/octet-stream' && declared.split('/')[0] !== type.split('/')[0]) {
      await upstream.body?.cancel()
      return error(415, 'HF response is not expected media')
    }
    const length = Number(upstream.headers.get('Content-Length'))
    if (image && length > MAX_PREVIEW_BYTES) {
      await upstream.body?.cancel()
      return error(413, 'Preview exceeds size limit')
    }
    if (upstream.status === 206 && !/^bytes \d+-\d+\/\d+$/.test(upstream.headers.get('Content-Range') || '')) {
      await upstream.body?.cancel()
      return error(502, 'Invalid upstream range')
    }
    const h = new Headers({
      'Content-Type': type,
      'Content-Disposition': 'inline',
      'Cross-Origin-Resource-Policy': 'cross-origin',
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Expose-Headers': 'Accept-Ranges, Content-Range, Content-Length, ETag, X-Daily-Assets-Preview',
      'X-Content-Type-Options': 'nosniff',
      'X-Daily-Assets-Preview': '1',
      'Cache-Control': 'public, max-age=300, s-maxage=86400'
    })
    for (const name of ['Content-Length','Content-Range','Accept-Ranges','ETag','Last-Modified']) {
      const value = upstream.headers.get(name)
      if (value !== null) h.set(name, value)
    }
    let body = request.method === 'HEAD' ? null : upstream.body
    if (image && body && !(length > 0)) {
      try { body = await readBounded(upstream, MAX_PREVIEW_BYTES) }
      catch (e) { if (e instanceof RangeError) return error(413, 'Preview exceeds size limit'); throw e }
      h.set('Content-Length', String(body.byteLength))
    }
    const result = new Response(body, {status:upstream.status,headers:h})
    // Never store a partial response as a full file or fetch extra bytes for cache warming.
    if (cache && ctx && request.method === 'GET' && !range && upstream.status === 200 && length > 0 && length <= MAX_PREVIEW_BYTES) {
      ctx.waitUntil(cache.put(key, result.clone()).catch(() => {}))
    }
    return result
  } catch { return error(502, 'HF preview unavailable') }
}

export async function handle(request, env, ctx, fetcher = fetch, cache = globalThis.caches?.default) {
  const url = new URL(request.url)
  const isPreview = url.pathname === '/api/preview' || url.pathname.startsWith(PREVIEW_PREFIX)
  const isMetadata = url.pathname.startsWith(PREFIX + '/') || url.pathname === PREFIX
  if (!isPreview && !isMetadata) return env.ASSETS.fetch(request)
  if (isPreview && ['GET','HEAD'].includes(request.method)) return handlePreview(request, url, ctx, fetcher, cache)
  if (request.method !== 'GET') return error(405, 'Method not allowed')
  let target
  try { target = upstreamURL(url) } catch { return error(400, 'Invalid metadata path') }
  if (!target) return error(404, 'Metadata path not allowed')
  // Canonical cache key excludes caller cookies, headers and origin.
  const key = new Request(url.origin + PREFIX + target.pathname + target.search)
  if (cache) {
    try { const hit = await cache.match(key); if (hit) return hit } catch {}
  }
  try {
    const upstream = await fetcher(target, {redirect:'follow', signal:AbortSignal.timeout(12000)})
    if (!upstream.ok) {
      await upstream.body?.cancel()
      return error(upstream.status === 404 ? 404 : 502, 'HF HTTP ' + upstream.status)
    }
    const bytes = await readBounded(upstream)
    const h = headers()
    if (target.pathname.endsWith('/index.jsonl')) h.set('Content-Type', 'application/x-ndjson; charset=utf-8')
    const link = upstream.headers.get('Link')
    if (link) h.set('Link', link)
    h.set('Cache-Control', 'public, max-age=30')
    const result = new Response(bytes, {headers:h})
    if (cache && ctx) ctx.waitUntil(cache.put(key, result.clone()).catch(() => {}))
    return result
  } catch (e) { return error(e instanceof RangeError ? 413 : 502, e instanceof RangeError ? 'Metadata exceeds size limit' : 'HF metadata unavailable') }
}

export default {fetch(request, env, ctx) { return handle(request, env, ctx) }}
