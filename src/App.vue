<script setup lang="ts">
import {computed, ref, onMounted, nextTick, watch} from 'vue'
import MediaAsset from './MediaAsset.vue'
import {bucketURL, years, days, loadDay, readTheme, type Summary, type Theme} from './archive'
import {galleryItems, itemPreview, initialRecord, initialOutput, adjacentArtwork, mediaLabel, assetName, type GalleryItem} from './gallery'

const homeURL = import.meta.env.BASE_URL
const yearList = ref<string[]>([])
const dayList = ref<string[]>([])
const year = ref('')
const day = ref('')
const records = ref<Summary[]>([])
const unregistered = ref<Summary[]>([])
const warnings = ref<string[]>([])
const busy = ref(false)
const error = ref('')
const query = ref('')
const kind = ref('')
const page = ref(1)
const showRaw = ref(true)
const mode = ref<'themes' | 'works'>('themes')
const count = ref(0)
const bytes = ref(0)
const dark = ref(false)
let epoch = 0
let detailEpoch = 0

const selected = ref<GalleryItem | null>(null)
const detail = ref<Theme | null>(null)
const detailBusy = ref(false)
const detailError = ref('')
const recordIndex = ref(0)
const outputIndex = ref(0)
const dialog = ref<HTMLDialogElement | null>(null)
const copied = ref('')
const record = computed(() => detail.value?.records[recordIndex.value])
const activeOutput = computed(() => record.value?.outputs[outputIndex.value])
const previousArtwork = computed(() => detail.value ? adjacentArtwork(detail.value, recordIndex.value, outputIndex.value, -1) : null)
const followingArtwork = computed(() => detail.value ? adjacentArtwork(detail.value, recordIndex.value, outputIndex.value, 1) : null)
function moveArtwork(direction: -1 | 1) {
  const next = direction === -1 ? previousArtwork.value : followingArtwork.value
  if (!next) return
  recordIndex.value = next.record
  outputIndex.value = next.output
}
function navigateDetail(event: KeyboardEvent) {
  if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
  if (event.target instanceof Element && event.target.closest('input, select, textarea, video, audio, [contenteditable]')) return
  if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
  event.preventDefault()
  moveArtwork(event.key === 'ArrowLeft' ? -1 : 1)
}
const fallbackOutputs = computed(() => selected.value?.asset ? [selected.value.asset] : selected.value?.theme.outputs || [])
const combined = computed(() => showRaw.value ? [...records.value, ...unregistered.value] : records.value)
const kinds = computed(() => [...new Set(combined.value.flatMap(r => r.outputs.map(a => a.kind)))])
const works = computed(() => combined.value.reduce((sum, theme) => sum + theme.outputs.length, 0))
const filtered = computed(() => galleryItems(combined.value, mode.value, kind.value, query.value))
const pageSize = 18
const maxPage = computed(() => Math.max(1, Math.ceil(filtered.value.length / pageSize)))
const visible = computed(() => filtered.value.slice((page.value - 1) * pageSize, page.value * pageSize))
const featuredItems = computed(() => galleryItems(records.value, 'themes').filter(item => {
  const cover = itemPreview(item)
  return cover && (cover.kind === 'image' || cover.preview)
}))
const featureIndex = ref(0)
const featured = computed(() => featuredItems.value[featureIndex.value])
watch(day, () => { featureIndex.value = 0 })
watch(featuredItems, items => { featureIndex.value = Math.min(featureIndex.value, Math.max(0, items.length - 1)) })
function changeFeature(direction: -1 | 1) {
  if (featuredItems.value.length) featureIndex.value = (featureIndex.value + direction + featuredItems.value.length) % featuredItems.value.length
}
watch([query, kind, mode, showRaw], () => { page.value = 1 })
watch(maxPage, max => { page.value = Math.min(page.value, max) })
watch(recordIndex, () => { copied.value = ''; outputIndex.value = 0 }, {flush:'sync'})

const promptLabels: Record<string, string> = {partial:'部分记录', reconstructed:'重建版本', missing:'缺失', unknown:'完整性未确认', not_applicable:'不适用'}
const formatDay = (d: string) => d ? d.slice(0, 4) + '.' + d.slice(5, 7) + '.' + d.slice(7) : '—'
const size = (n: number) => n >= 1e9 ? (n / 1e9).toFixed(2) + ' GB' : (n / 1e6).toFixed(2) + ' MB'
const itemCover = itemPreview
const itemTitle = (item: GalleryItem) => item.asset ? assetName(item.asset) : item.theme.title
const itemKinds = (item: GalleryItem) => item.asset ? mediaLabel(item.asset.kind)
  : Object.keys(item.theme.counts).map(mediaLabel).join(' · ') || '创作记录'
const itemMeta = (item: GalleryItem) => item.asset ? item.theme.title
  : item.theme.record ? item.theme.outputs.length + ' 件作品' : '未登记素材'

async function applyDay(d: string) {
  const id = ++epoch
  day.value = d
  page.value = 1
  busy.value = true
  error.value = ''
  warnings.value = []
  records.value = []
  unregistered.value = []
  count.value = bytes.value = 0
  try {
    if (!d) return
    const data = await loadDay(d)
    if (id !== epoch) return
    records.value = data.records
    unregistered.value = data.unregistered
    warnings.value = data.warnings
    count.value = data.files.length
    bytes.value = data.files.reduce((sum, file) => sum + (file.size || 0), 0)
    if (kind.value && !kinds.value.includes(kind.value)) kind.value = ''
  } catch (e) {
    if (id === epoch) error.value = String(e)
  } finally {
    if (id === epoch) busy.value = false
  }
}
async function applyYear(y: string) {
  const id = ++epoch
  year.value = y
  busy.value = true
  error.value = ''
  try {
    const result = y ? await days(y) : []
    if (id !== epoch) return
    dayList.value = result
    await applyDay(result.includes(day.value) ? day.value : result[0] || '')
  } catch (e) {
    if (id === epoch) { error.value = String(e); busy.value = false }
  }
}
async function refresh() {
  const id = ++epoch
  busy.value = true
  error.value = ''
  try {
    const result = await years()
    if (id !== epoch) return
    yearList.value = result
    await applyYear(result.includes(year.value) ? year.value : result[0] || '')
  } catch (e) {
    if (id === epoch) { error.value = String(e); busy.value = false }
  }
}
async function open(item: GalleryItem) {
  const id = ++detailEpoch
  const path = item.theme.record ? day.value + '/' + item.theme.record : ''
  selected.value = item
  detail.value = null
  detailError.value = ''
  detailBusy.value = !!path
  recordIndex.value = 0
  outputIndex.value = 0
  copied.value = ''
  await nextTick()
  if (id !== detailEpoch) return
  if (!dialog.value?.open) dialog.value?.showModal()
  if (!path) return
  try {
    const data = await readTheme(path)
    if (id === detailEpoch) {
      recordIndex.value = initialRecord(data, item.asset)
      outputIndex.value = initialOutput(data, recordIndex.value, item.asset)
      detail.value = data
    }
  } catch (e) {
    if (id === detailEpoch) detailError.value = String(e)
  } finally {
    if (id === detailEpoch) detailBusy.value = false
  }
}
function close() {
  detailEpoch++
  selected.value = null
  detail.value = null
  detailBusy.value = false
}
function toggleTheme() {
  dark.value = !dark.value
  document.documentElement.dataset.theme = dark.value ? 'dark' : 'light'
  try { localStorage.setItem('theme', dark.value ? 'dark' : 'light') } catch {}
}
async function copy(value: string, key: string) {
  try { await navigator.clipboard.writeText(value); copied.value = key }
  catch { copied.value = 'error:' + key }
}
onMounted(() => {
  try { const stored = localStorage.getItem('theme'); dark.value = stored ? stored === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches } catch {}
  document.documentElement.dataset.theme = dark.value ? 'dark' : 'light'
  refresh()
})
</script>

<template>
  <header class="masthead">
    <a class="identity" :href="homeURL" aria-label="Daily Assets 首页">
      <span class="wordmark">D<span>A.</span></span>
      <span class="identity-label">DAILY ASSETS<span>创作档案馆</span></span>
    </a>
    <span class="masthead-center">A LIVING COLLECTION <span aria-hidden="true">✧</span></span>
    <div class="header-right">
      <a :href="bucketURL" target="_blank" rel="noopener noreferrer">素材库 <span aria-hidden="true">↗</span></a>
      <a href="https://github.com/xiaoqianran/daily-assets" target="_blank" rel="noopener noreferrer">GitHub <span aria-hidden="true">↗</span></a>
      <button class="theme-toggle" @click="toggleTheme" :aria-label="dark ? '切换浅色主题' : '切换深色主题'"><span aria-hidden="true">{{ dark ? '☀' : '☾' }}</span></button>
    </div>
  </header>

  <main class="shell">
    <section class="hero" aria-label="每日展览">
      <div class="hero-copy">
        <p class="kicker"><span class="edition-mark" aria-hidden="true">✳</span> A CABINET OF IMAGINED WORLDS</p>
        <div class="hero-type">
          <h1><span>Daily</span><em>Assets<span>.</span></em></h1>
          <span class="hero-orbit" aria-hidden="true"></span>
        </div>
        <p class="subtitle">在想象与真实之间，收藏每一次创作。</p>
        <p class="hero-english">An ongoing collection of images, ideas &amp; imagination.</p>
        <div class="hero-index" aria-label="当日档案统计">
          <div><span class="index-label">THE DAILY EDITION</span><strong>{{ day ? day.slice(5,7) + ' / ' + day.slice(7) : '—' }}</strong></div>
          <div class="index-info"><span class="index-year">{{ day ? day.slice(0,4) : 'ARCHIVE' }}</span><span>{{ records.length }} 个主题 · {{ works }} 件作品</span><small>{{ count }} 文件 · {{ size(bytes) }}</small></div>
        </div>
      </div>
      <div class="hero-exhibit">
        <div class="exhibit-top"><span>FIG. {{ String(featureIndex + 1).padStart(2,'0') }}</span><span>每日展览 / IN VIEW</span></div>
        <button v-if="featured && itemCover(featured)" :key="featured.id" class="exhibit-art" :aria-label="'观赏 ' + featured.theme.title" @click="open(featured)">
          <MediaAsset :asset="itemCover(featured)!" eager/>
          <span class="exhibit-enter" aria-hidden="true">观赏 <span>↗</span></span>
        </button>
        <div v-else class="exhibit-art exhibit-empty" aria-hidden="true"><span>✧</span></div>
        <div class="exhibit-caption">
          <div><p>{{ featured?.theme.title || '创作档案' }}</p><small>{{ featured ? itemMeta(featured) : 'A LIVING COLLECTION' }}</small></div>
          <div v-if="featuredItems.length > 1" class="exhibit-nav">
            <button @click="changeFeature(-1)" aria-label="上一张展览封面">←</button>
            <span>{{ String(featureIndex + 1).padStart(2,'0') }} / {{ String(featuredItems.length).padStart(2,'0') }}</span>
            <button @click="changeFeature(1)" aria-label="下一张展览封面">→</button>
          </div>
        </div>
      </div>
    </section>

    <nav class="controls" aria-label="档案筛选">
      <div class="views" aria-label="浏览方式">
        <button :aria-pressed="mode === 'themes'" @click="mode = 'themes'">主题 <span class="view-en">Collections</span></button>
        <button :aria-pressed="mode === 'works'" @click="mode = 'works'">作品 <span class="view-en">Works</span></button>
      </div>
      <div class="date-controls">
        <select v-model="year" :disabled="busy" aria-label="年份" @change="applyYear(year)">
          <option v-if="!yearList.length" value="">年份</option>
          <option v-for="y in yearList" :key="y">{{ y }}</option>
        </select>
        <select v-model="day" :disabled="busy" aria-label="日期" @change="applyDay(day)">
          <option v-if="!dayList.length" value="">日期</option>
          <option v-for="d in dayList" :key="d" :value="d">{{ formatDay(d) }}</option>
        </select>
      </div>
      <select v-model="kind" aria-label="类型"><option value="">全部媒介</option><option v-for="k in kinds" :key="k" :value="k">{{ mediaLabel(k) }}</option></select>
      <div class="search-field"><span aria-hidden="true">⌕</span><input v-model="query" placeholder="搜索作品、模型、标签…" aria-label="搜索" type="search"/></div>
      <button class="refresh-button" :disabled="busy" @click="refresh" aria-label="刷新档案">刷新 <span aria-hidden="true">↻</span></button>
      <label v-if="unregistered.length" class="raw-toggle"><input v-model="showRaw" type="checkbox"/> 未登记 {{ unregistered.length }}</label>
    </nav>

    <div v-if="busy" class="loading-state" role="status" aria-label="正在读取档案">
      <p class="loading-label">正在读取档案…</p>
      <div class="loading-grid" aria-hidden="true">
        <div v-for="n in 3" :key="n" class="skeleton-card">
          <div class="skeleton-cover"></div>
          <div class="skeleton-lines"><i></i><i></i></div>
        </div>
      </div>
    </div>
    <p v-else-if="error" role="alert" class="notice">{{ error }} <button @click="refresh">重试</button></p>
    <template v-else>
      <p v-for="w in warnings" :key="w" class="notice">{{ w }}</p>
      <div v-if="!visible.length" class="empty-state"><span aria-hidden="true">✧</span><h2>此处尚无作品</h2><p>尝试选择其他日期或清除筛选条件。</p><button v-if="query || kind" @click="query = ''; kind = ''">清除筛选</button></div>
      <section v-else class="collection">
        <div class="section-heading">
          <div><p class="section-eyebrow">{{ mode === 'themes' ? '01 / COLLECTIONS' : '02 / WORKS' }}</p><h2>{{ mode === 'themes' ? '创作主题' : '全部作品' }}</h2></div>
          <span class="result-count">{{ String(filtered.length).padStart(2,'0') }} <span>{{ mode === 'themes' ? 'COLLECTIONS' : 'WORKS' }}</span></span>
        </div>
        <div class="gallery" :class="{ 'work-gallery': mode === 'works', 'theme-gallery': mode === 'themes', 'editorial-gallery': mode === 'themes' && visible.length >= 3 }">
          <button v-for="(item, i) in visible" :key="item.id" class="work" :aria-label="itemTitle(item) + '，' + itemKinds(item) + '，' + itemMeta(item)" @click="open(item)">
            <div class="card-cover">
              <MediaAsset v-if="itemCover(item)" :asset="itemCover(item)!"/>
              <div v-else class="empty-cover">创作记录</div>
              <span class="media-badge">{{ itemKinds(item) }}</span>
              <span class="card-open" aria-hidden="true">↗</span>
            </div>
            <div class="work-info">
              <span class="work-number">{{ String((page - 1) * pageSize + i + 1).padStart(2,'0') }} /</span>
              <div class="work-caption">
                <strong>{{ itemTitle(item) }}</strong>
                <span>{{ itemMeta(item) }}<template v-if="!item.asset && item.theme.models.length"> · {{ item.theme.models.join(' / ') }}</template></span>
              </div>
              <span class="work-arrow" aria-hidden="true">↗</span>
            </div>
          </button>
        </div>
      </section>
      <div v-if="maxPage > 1" class="pagination">
        <button :disabled="page <= 1" @click="page--">上一页</button><span>{{ page }} / {{ maxPage }}</span>
        <button :disabled="page >= maxPage" @click="page++">下一页</button>
      </div>
    </template>
  </main>

  <footer><span class="footer-signature">Daily <em>Assets.</em></span><span>创作是一场漫长的收集。</span><span>ARCHIVE / Media on Hugging Face</span></footer>

  <dialog ref="dialog" @close="close" @keydown="navigateDetail" aria-labelledby="detail-title">
    <div v-if="selected" class="detail">
      <div class="detail-head">
        <div><p class="kicker">{{ formatDay(day) }} · {{ selected.theme.group }}</p><h2 id="detail-title">{{ selected.theme.title }}</h2></div>
        <button class="close-button" @click="dialog?.close()" aria-label="关闭详情" autofocus>关闭 <span aria-hidden="true">×</span></button>
      </div>
      <p v-if="detailBusy" role="status" class="notice">正在读取创作记录…</p>
      <p v-if="detailError" role="alert" class="notice">{{ detailError }} <button @click="open(selected)">重试</button></p>

      <template v-if="detail">

        <div v-if="detail.records.length > 1" class="record-nav">
          <label for="record-choice">创作记录</label>
          <select id="record-choice" v-model="recordIndex">
            <option v-for="(entry, i) in detail.records" :key="i" :value="i">{{ String(i+1).padStart(2,'0') }} · {{ entry.title || '创作记录' }}{{ entry.status === 'draft' ? '（草稿）' : '' }}</option>
          </select>
          <button :disabled="recordIndex === 0" @click="recordIndex--" aria-label="上一条记录">←</button>
          <span>{{ recordIndex + 1 }} / {{ detail.records.length }}</span>
          <button :disabled="recordIndex + 1 >= detail.records.length" @click="recordIndex++" aria-label="下一条记录">→</button>
        </div>
        <section v-if="record" class="record-section">
          <div class="viewing-room">
            <div class="artwork-stage">
              <div class="stage-toolbar">
                <span>ARTWORK / <span>{{ activeOutput ? String(outputIndex + 1).padStart(2,'0') + ' — ' + String(record.outputs.length).padStart(2,'0') : 'DRAFT' }}</span></span>
                <div class="artwork-navigation">
                  <button :disabled="!previousArtwork" @click="moveArtwork(-1)" aria-label="上一件作品">←</button>
                  <button :disabled="!followingArtwork" @click="moveArtwork(1)" aria-label="下一件作品">→</button>
                </div>
              </div>
              <MediaAsset v-if="activeOutput" :key="activeOutput.path" :asset="activeOutput" :poster="activeOutput.kind === 'video' ? record.inputs.find(input => input.role === 'start_frame' && input.kind === 'image')?.path || record.inputs.find(input => input.kind === 'image')?.path : undefined" detail/>
              <div v-else class="draft-stage"><span>✧</span><p>未出片草稿</p></div>
              <nav v-if="record.outputs.length > 1" class="output-strip" aria-label="选择作品">
                <button v-for="(asset, i) in record.outputs" :key="asset.path" :aria-label="'查看 ' + assetName(asset)" :aria-pressed="outputIndex === i" @click="outputIndex = i">{{ String(i+1).padStart(2,'0') }}</button>
              </nav>
              <p class="keyboard-hint">← → 切换作品 · Esc 返回档案</p>
            </div>
            <aside class="artwork-notes">
              <p class="section-eyebrow">THE MAKING OF / 创作手记</p>
              <h3>{{ record.title || '创作记录 ' + (recordIndex + 1) }}</h3>
              <p v-if="record.model || record.source || record.status === 'draft'" class="record-meta">{{ [record.model, record.source, record.status === 'draft' ? '草稿' : ''].filter(Boolean).join(' · ') }}</p>
              <details v-if="detail.description" class="description"><summary>关于此主题</summary><p class="record-notes">{{ detail.description }}</p></details>
              <div v-if="record.prompt && Object.keys(record.prompt).length" class="record-block">
                <h4>提示词 <small v-if="record.prompt_status && record.prompt_status !== 'complete'">{{ promptLabels[record.prompt_status] || record.prompt_status }}</small></h4>
                <div v-for="(value, name) in record.prompt" :key="name" class="prompt">
                  <div><strong>{{ name === 'text' ? '原文' : name }}</strong><button @click="copy(value, name)">{{ copied === name ? '已复制' : copied === 'error:' + name ? '请手动复制' : '复制' }}</button></div>
                  <pre>{{ value }}</pre>
                </div>
              </div>
              <div v-if="record.inputs.length" class="record-block">
                <h4>参考素材</h4><div class="detail-grid input-grid"><MediaAsset v-for="(asset, i) in record.inputs" :key="asset.path + ':' + i" :asset="asset" detail/></div>
              </div>
              <p v-if="record.notes" class="record-notes">{{ record.notes }}</p>
              <details v-if="record.parameters"><summary>生成参数</summary><pre>{{ JSON.stringify(record.parameters, null, 2) }}</pre></details>
            </aside>
          </div>
        </section>
        <p v-else class="notice">没有创作记录。</p>
      </template>
      <template v-else-if="!detailBusy">
        <div class="detail-grid"><MediaAsset v-for="asset in fallbackOutputs" :key="asset.path" :asset="asset" detail/></div>
      </template>
    </div>
  </dialog>
</template>
