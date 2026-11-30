const HOST = 'https://huggingface.co'
const BUCKET = 'seachen/daily-assets'
const PREFIX = '/api/hf'
const PREVIEW_PREFIX = '/api/preview/'
const TREE = '/api/buckets/' + BUCKET + '/tree'
const FILE = '/buckets/' + BUCKET + '/resolve/'
const MAX_BYTES = 4 * 1024 * 1024
const MAX_PREVIEW_BYTES = 16 * 1024 * 1024
const IMAGE_TYPES = {png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',webp:'image/webp',gif:'image/gif',avif:'image/avif',bmp:'image/bmp',tif:'image/tiff',tiff:'image/tiff'}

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


// Preview requests are limited to image files inside the public archive bucket.
export function previewTarget(url) {
  if (!url.pathname.startsWith(PREVIEW_PREFIX) || url.search) return null
  let parts
  try { parts = url.pathname.slice(PREVIEW_PREFIX.length).split('/').map(decodeURIComponent) }
  catch { return null }
  if (parts.length < 3 || !/^\d{4}$/.test(parts[0]) || !/^\d{4}$/.test(parts[1])) return null
  if (parts.some(part => !part || part === '.' || part === '..' || /[\/\\\x00-\x1f\x7f]/.test(part) || /^\w+:/.test(part))) return null
  const ext = parts.at(-1).split('.').at(-1).toLowerCase()
  if (!IMAGE_TYPES[ext]) return null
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

async function readBounded(response) {
  if (Number(response.headers.get('Content-Length')) > MAX_BYTES) {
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
      if (size > MAX_BYTES) { await reader.cancel(); throw new RangeError('Metadata exceeds size limit') }
      chunks.push(value)
    }
  } finally { reader.releaseLock() }
  const result = new Uint8Array(size)
  let offset = 0
  for (const chunk of chunks) { result.set(chunk, offset); offset += chunk.byteLength }
  return result
}

async function handlePreview(url, ctx, fetcher, cache) {
  let target
  try { target = previewTarget(url) } catch { return error(400, 'Invalid preview path') }
  if (!target) return error(404, 'Preview path not allowed')
  const key = new Request(url.origin + PREVIEW_PREFIX + target.pathname.slice(FILE.length))
  if (cache) {
    try { const hit = await cache.match(key); if (hit) return hit } catch {}
  }
  try {
    // Follow HF's signed CDN redirect on the server; browsers receive a clean image response.
    const upstream = await fetcher(target, {redirect:'follow', signal:AbortSignal.timeout(20000)})
    if (!upstream.ok) {
      await upstream.body?.cancel()
      return error(upstream.status === 404 ? 404 : 502, 'HF preview HTTP ' + upstream.status)
    }
    const finalURL = upstream.url ? new URL(upstream.url) : null
    if (finalURL && finalURL.hostname !== 'huggingface.co' && !finalURL.hostname.endsWith('.huggingface.co') && !finalURL.hostname.endsWith('.hf.co')) {
      await upstream.body?.cancel()
      return error(502, 'Unexpected preview host')
    }
    const length = Number(upstream.headers.get('Content-Length'))
    if (Number.isFinite(length) && length > MAX_PREVIEW_BYTES) {
      await upstream.body?.cancel()
      return error(413, 'Preview exceeds size limit')
    }
    const ext = target.pathname.split('.').at(-1).toLowerCase()
    const declared = (upstream.headers.get('Content-Type') || '').split(';')[0].trim().toLowerCase()
    if (declared && !declared.startsWith('image/') && declared !== 'application/octet-stream') {
      await upstream.body?.cancel()
      return error(415, 'HF response is not an image')
    }
    const h = new Headers({
      'Content-Type': IMAGE_TYPES[ext],
      'Content-Disposition': 'inline',
      'Cross-Origin-Resource-Policy': 'cross-origin',
      'Access-Control-Allow-Origin': '*',
      'X-Content-Type-Options': 'nosniff',
      'X-Daily-Assets-Preview': '1',
      'Cache-Control': 'public, max-age=300, s-maxage=3600'
    })
    if (Number.isFinite(length) && length > 0) h.set('Content-Length', String(length))
    const result = new Response(upstream.body, {headers:h})
    if (cache && ctx) ctx.waitUntil(cache.put(key, result.clone()).catch(() => {}))
    return result
  } catch { return error(502, 'HF preview unavailable') }
}

export async function handle(request, env, ctx, fetcher = fetch, cache = globalThis.caches?.default) {
  const url = new URL(request.url)
  const isPreview = url.pathname === '/api/preview' || url.pathname.startsWith(PREVIEW_PREFIX)
  const isMetadata = url.pathname.startsWith(PREFIX + '/') || url.pathname === PREFIX
  if (!isPreview && !isMetadata) return env.ASSETS.fetch(request)
  if (request.method !== 'GET') return error(405, 'Method not allowed')
  if (isPreview) return handlePreview(url, ctx, fetcher, cache)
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
