<script setup lang="ts">
import {computed, ref, watch, defineAsyncComponent} from 'vue'
import {assetURL, previewURL, type Asset} from './archive'
import {assetName, mediaLabel, imageCandidates} from './gallery'

import {supportsModelViewer,splatFormat} from './model-viewer'
const ModelViewer=defineAsyncComponent(()=>import('./ModelViewer.vue'))
const SplatViewer=defineAsyncComponent(()=>import('./SplatViewer.vue'))
const viewerOpen=ref(false)
const props = defineProps<{asset: Asset; detail?: boolean; poster?: string; eager?: boolean; original?: boolean; requestToken?: string}>()
const emit = defineEmits<{settled:[token:string, ok:boolean]}>()
const imagePaths = computed(() => imageCandidates(props.asset, props.original || props.detail))
const videoPoster = computed(() => props.asset.preview || props.poster || null)
const failed = ref(false)
const imageReady = ref(false)
const sourceIndex = ref(0)
const imageSources = computed(() => imagePaths.value.flatMap(path => [previewURL(path), assetURL(path)]))
const imageSrc = computed(() => imageSources.value[sourceIndex.value] || null)
const playable = computed(() => props.asset.kind === 'video' || props.asset.kind === 'audio')
const mediaSrc = computed(() => sourceIndex.value === 0 ? previewURL(props.asset.path) : assetURL(props.asset.path))
const canViewModel=computed(()=>props.detail&&supportsModelViewer(props.asset))
const canViewSplat=computed(()=>props.detail&&!!splatFormat(props.asset))
watch(()=>props.asset.path,()=>{viewerOpen.value=false})
function retryPreview() { failed.value = false; imageReady.value = false; sourceIndex.value = 0 }
function previewFailed() {
  imageReady.value = false
  if (sourceIndex.value + 1 < (props.detail && playable.value ? 2 : imageSources.value.length)) sourceIndex.value++
  else { failed.value = true; emit('settled', props.requestToken || '', false) }
}
function imageLoaded(event: Event) {
  const img = event.currentTarget as HTMLImageElement
  if (!img.naturalWidth) { previewFailed(); return }
  imageReady.value = true
  emit('settled', props.requestToken || '', true)
}
watch(() => [props.asset.path, props.asset.preview, props.detail, props.original], retryPreview)
const glyph = computed(() => ({video:'▶', audio:'♫', model3d:'◇', splat3d:'✳', world:'◎', document:'▤', data:'◈'}[props.asset.kind] || '○'))
const roleLabel = computed(() => ({start_frame:'首帧', end_frame:'尾帧', reference:'参考', mask:'蒙版', source:'源素材'}[props.asset.role || ''] || props.asset.role))
</script>

<template>
  <figure class="media-asset">
    <div class="media-frame" :class="{ 'image-pending': !viewerOpen && imageSrc && (!detail || !playable) && !failed && !imageReady }">
      <ModelViewer v-if="canViewModel && viewerOpen" :key="asset.path" :path="asset.path"/>
      <SplatViewer v-else-if="canViewSplat && viewerOpen" :key="asset.path" :path="asset.path"/>
      <video v-else-if="detail && asset.kind === 'video' && !failed" :key="mediaSrc" :src="mediaSrc" @error="previewFailed" :poster="videoPoster ? previewURL(videoPoster) : undefined" controls playsinline preload="none"/>
      <audio v-else-if="detail && asset.kind === 'audio' && !failed" :key="mediaSrc" :src="mediaSrc" @error="previewFailed" controls preload="none"/>
      <img v-else-if="imageSrc && (!detail || !playable) && !failed" :key="imageSrc" :src="imageSrc" :alt="assetName(asset)" :loading="eager ? 'eager' : 'lazy'" :fetchpriority="eager ? 'high' : undefined" decoding="async" referrerpolicy="no-referrer" :class="{ 'image-ready': imageReady }" @load="imageLoaded" @error="previewFailed"/>
      <div v-else class="media-placeholder"><span>{{ failed ? '◇' : glyph }}</span><small>{{ failed ? '媒体暂时无法加载' : asset.format || mediaLabel(asset.kind) }}</small></div>
    </div>
    <button v-if="canViewModel || canViewSplat" class="preview-retry" type="button" :aria-expanded="viewerOpen" @click="viewerOpen=!viewerOpen">{{ viewerOpen ? '关闭三维观赏' : '打开三维观赏' }}</button>
    <button v-if="detail && failed && !viewerOpen" class="preview-retry" type="button" @click="retryPreview">重试预览</button>
    <figcaption v-if="detail">
      <span class="asset-name">{{ assetName(asset) }}</span>
      <span v-if="roleLabel" class="role-label">{{ roleLabel }}</span>
      <a :href="assetURL(asset.path)" target="_blank" rel="noopener noreferrer">原件 ↗</a>
    </figcaption>
    <div v-if="detail && asset.files?.length" class="bundle"><a v-for="file in asset.files" :key="file" :href="assetURL(file)" target="_blank" rel="noopener noreferrer">{{ file.split('/').at(-1) }} ↗</a></div>
  </figure>
</template>
