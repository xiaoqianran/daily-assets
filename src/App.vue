<script setup lang="ts">
import {computed, ref, onMounted, nextTick, watch} from 'vue'
import MediaAsset from './MediaAsset.vue'
import {bucketURL, years, days, loadDay, readTheme, type Summary, type Theme} from './archive'
import {galleryItems, coverAsset, initialRecord, mediaLabel, assetName, type GalleryItem} from './gallery'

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
const dialog = ref<HTMLDialogElement | null>(null)
const copied = ref('')
const record = computed(() => detail.value?.records[recordIndex.value])
const fallbackOutputs = computed(() => selected.value?.asset ? [selected.value.asset] : selected.value?.theme.outputs || [])
const combined = computed(() => showRaw.value ? [...records.value, ...unregistered.value] : records.value)
const kinds = computed(() => [...new Set(combined.value.flatMap(r => r.outputs.map(a => a.kind)))])
const works = computed(() => combined.value.reduce((sum, theme) => sum + theme.outputs.length, 0))
const filtered = computed(() => galleryItems(combined.value, mode.value, kind.value, query.value))
const pageSize = 18
const maxPage = computed(() => Math.max(1, Math.ceil(filtered.value.length / pageSize)))
const visible = computed(() => filtered.value.slice((page.value - 1) * pageSize, page.value * pageSize))
watch([query, kind, mode, showRaw], () => { page.value = 1 })
watch(maxPage, max => { page.value = Math.min(page.value, max) })
watch(recordIndex, () => { copied.value = '' })

const promptLabels: Record<string, string> = {partial:'部分记录', reconstructed:'重建版本', missing:'缺失', unknown:'完整性未确认', not_applicable:'不适用'}
const formatDay = (d: string) => d ? d.slice(0, 4) + '.' + d.slice(5, 7) + '.' + d.slice(7) : '—'
const size = (n: number) => n >= 1e9 ? (n / 1e9).toFixed(2) + ' GB' : (n / 1e6).toFixed(2) + ' MB'
const itemCover = (item: GalleryItem) => item.asset || coverAsset(item.theme)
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
  copied.value = ''
  await nextTick()
  if (!dialog.value?.open) dialog.value?.showModal()
  if (!path) return
  try {
    const data = await readTheme(path)
    if (id === detailEpoch) {
      recordIndex.value = initialRecord(data, item.asset)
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
  try { dark.value = localStorage.getItem('theme') === 'dark' } catch {}
  document.documentElement.dataset.theme = dark.value ? 'dark' : 'light'
  refresh()
})
</script>

<template>
  <header class="masthead">
    <a class="wordmark" :href="homeURL" aria-label="Daily Assets 首页">DA<span>.</span></a>
    <div class="header-right">
      <a :href="bucketURL" target="_blank" rel="noopener noreferrer">素材库 ↗</a>
      <a href="https://github.com/xiaoqianran/daily-assets" target="_blank" rel="noopener noreferrer">GitHub ↗</a>
      <button class="theme-toggle" @click="toggleTheme" :aria-label="dark ? '切换浅色主题' : '切换深色主题'">{{ dark ? '☀ 浅色' : '☾ 深色' }}</button>
    </div>
  </header>

  <main class="shell">
    <section class="hero">
      <div>
        <p class="kicker">PERSONAL CREATIVE ARCHIVE</p>
        <h1>Daily Assets<span>.</span></h1>
        <p class="subtitle">数字创作、灵感与过程。</p>
      </div>
      <div class="hero-index">
        <strong>{{ formatDay(day) }}</strong>
        <small>{{ records.length }} 个主题 · {{ works }} 件作品</small>
        <small>{{ count }} 文件 · {{ size(bytes) }}</small>
      </div>
    </section>

    <nav class="controls" aria-label="档案筛选">
      <div class="views">
        <button :aria-pressed="mode === 'themes'" @click="mode = 'themes'">主题</button>
        <button :aria-pressed="mode === 'works'" @click="mode = 'works'">作品</button>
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
      <input v-model="query" placeholder="搜索作品、模型、标签…" aria-label="搜索" type="search"/>
      <button :disabled="busy" @click="refresh" aria-label="刷新档案">刷新 ↻</button>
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
      <p v-if="!visible.length" class="notice">没有符合条件的作品。</p>
      <section v-else class="collection">
        <div class="section-heading">
          <h2>{{ mode === 'themes' ? '创作主题' : '全部作品' }}</h2>
          <span>{{ filtered.length }} {{ mode === 'themes' ? 'THEMES' : 'WORKS' }}</span>
        </div>
        <div class="gallery" :class="{ 'work-gallery': mode === 'works' }">
          <button v-for="item in visible" :key="item.id" class="work" @click="open(item)">
            <div class="card-cover">
              <MediaAsset v-if="itemCover(item)" :asset="itemCover(item)!"/>
              <div v-else class="empty-cover">创作记录</div>
              <span class="media-badge">{{ itemKinds(item) }}</span>
            </div>
            <div class="work-info">
              <strong>{{ itemTitle(item) }}</strong>
              <span>{{ itemMeta(item) }}</span>
              <span v-if="!item.asset && item.theme.models.length" class="model-name">{{ item.theme.models.join(' / ') }}</span>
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

  <footer><span>DAILY ASSETS / DIGITAL ARCHIVE</span><span>Media hosted on Hugging Face</span></footer>

  <dialog ref="dialog" @close="close" aria-labelledby="detail-title">
    <div v-if="selected" class="detail">
      <div class="detail-head">
        <div><p class="kicker">{{ formatDay(day) }} · {{ selected.theme.group }}</p><h2 id="detail-title">{{ selected.theme.title }}</h2></div>
        <button @click="dialog?.close()" aria-label="关闭详情">关闭 ×</button>
      </div>
      <p v-if="detailBusy" role="status" class="notice">正在读取创作记录…</p>
      <p v-if="detailError" role="alert" class="notice">{{ detailError }} <button @click="open(selected)">重试</button></p>

      <template v-if="detail">
        <p v-if="detail.description" class="record-notes">{{ detail.description }}</p>
        <div v-if="detail.records.length > 1" class="record-nav">
          <label for="record-choice">创作记录</label>
          <select id="record-choice" v-model="recordIndex">
            <option v-for="(entry, i) in detail.records" :key="i" :value="i">{{ String(i+1).padStart(2,'0') }} · {{ entry.title || '创作记录' }}{{ entry.status === 'draft' ? '（草稿）' : '' }}</option>
          </select>
          <button :disabled="recordIndex === 0" @click="recordIndex--" aria-label="上一条记录">←</button>
          <span>{{ recordIndex + 1 }} / {{ detail.records.length }}</span>
          <button :disabled="recordIndex + 1 >= detail.records.length" @click="recordIndex++" aria-label="下一条记录">→</button>
        </div>
        <section v-if="record" :key="recordIndex" class="record-section">
          <h3>{{ record.title || '创作记录 ' + (recordIndex + 1) }}</h3>
          <p v-if="record.model || record.source || record.status === 'draft'" class="record-meta">{{ [record.model, record.source, record.status === 'draft' ? '草稿' : ''].filter(Boolean).join(' · ') }}</p>
          <div v-if="record.outputs.length" class="detail-grid">
            <MediaAsset v-for="asset in record.outputs" :key="asset.path" :asset="asset" :poster="asset.kind === 'video' ? record.inputs.find(input => input.kind === 'image')?.path : undefined" detail/>
          </div>
          <p v-else class="notice">未出片草稿</p>
          <div v-if="record.prompt && Object.keys(record.prompt).length" class="record-block">
            <h4>提示词 <small v-if="record.prompt_status && record.prompt_status !== 'complete'">{{ promptLabels[record.prompt_status] || record.prompt_status }}</small></h4>
            <div v-for="(value, name) in record.prompt" :key="name" class="prompt">
              <div><strong>{{ name === 'text' ? '原文' : name }}</strong><button @click="copy(value, name)">{{ copied === name ? '已复制' : copied === 'error:' + name ? '请手动复制' : '复制' }}</button></div>
              <pre>{{ value }}</pre>
            </div>
          </div>
          <div v-if="record.inputs.length" class="record-block">
            <h4>参考素材</h4><div class="detail-grid input-grid"><MediaAsset v-for="(asset, i) in record.inputs" :key="i" :asset="asset" detail/></div>
          </div>
          <p v-if="record.notes" class="record-notes">{{ record.notes }}</p>
          <details v-if="record.parameters"><summary>生成参数</summary><pre>{{ JSON.stringify(record.parameters, null, 2) }}</pre></details>
        </section>
        <p v-else class="notice">没有创作记录。</p>
      </template>
      <template v-else-if="!detailBusy">
        <div class="detail-grid"><MediaAsset v-for="asset in fallbackOutputs" :key="asset.path" :asset="asset" detail/></div>
      </template>
    </div>
  </dialog>
</template>
