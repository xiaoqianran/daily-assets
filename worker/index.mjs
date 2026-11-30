const HOST = 'https://huggingface.co'
const BUCKET = 'seachen/daily-assets'
const PREFIX = '/api/hf'
const TREE = '/api/buckets/' + BUCKET + '/tree'
const FILE = '/buckets/' + BUCKET + '/resolve/'
const MAX_BYTES = 4 * 1024 * 1024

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

export async function handle(request, env, ctx, fetcher = fetch, cache = globalThis.caches?.default) {
  const url = new URL(request.url)
  if (!url.pathname.startsWith(PREFIX + '/') && url.pathname !== PREFIX) return env.ASSETS.fetch(request)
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
