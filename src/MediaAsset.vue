<script setup lang="ts">
import {computed, ref, watch} from 'vue'
import {assetURL, previewURL, type Asset} from './archive'
import {assetName, mediaLabel} from './gallery'

const props = defineProps<{asset: Asset; detail?: boolean; poster?: string; eager?: boolean; requestToken?: string}>()
const emit = defineEmits<{settled:[token:string, ok:boolean]}>()
const preview = computed(() => props.asset.preview || (props.asset.kind === 'image' ? props.asset.path : null))
const videoPoster = computed(() => props.asset.preview || props.poster || null)
const failed = ref(false)
const imageReady = ref(false)
const sourceIndex = ref(0)
const imageSrc = computed(() => preview.value ? sourceIndex.value === 0 ? previewURL(preview.value) : assetURL(preview.value) : null)
const playable = computed(() => props.asset.kind === 'video' || props.asset.kind === 'audio')
const mediaSrc = computed(() => sourceIndex.value === 0 ? previewURL(props.asset.path) : assetURL(props.asset.path))
function retryPreview() { failed.value = false; imageReady.value = false; sourceIndex.value = 0 }
function previewFailed() {
  imageReady.value = false
  if (sourceIndex.value === 0) sourceIndex.value = 1
  else { failed.value = true; emit('settled', props.requestToken || '', false) }
}
function imageLoaded(event: Event) {
  const img = event.currentTarget as HTMLImageElement
  if (!img.naturalWidth) { previewFailed(); return }
  imageReady.value = true
  emit('settled', props.requestToken || '', true)
}
watch(() => [props.asset.path, props.asset.preview], retryPreview)
const glyph = computed(() => ({video:'▶', audio:'♫', model3d:'◇', splat3d:'✳', world:'◎', document:'▤', data:'◈'}[props.asset.kind] || '○'))
const roleLabel = computed(() => ({start_frame:'首帧', end_frame:'尾帧', reference:'参考', mask:'蒙版', source:'源素材'}[props.asset.role || ''] || props.asset.role))
</script>

<template>
  <figure class="media-asset">
    <div class="media-frame" :class="{ 'image-pending': imageSrc && (!detail || !playable) && !failed && !imageReady }">
      <video v-if="detail && asset.kind === 'video' && !failed" :key="mediaSrc" :src="mediaSrc" @error="previewFailed" :poster="videoPoster ? previewURL(videoPoster) : undefined" controls playsinline preload="none"/>
      <audio v-else-if="detail && asset.kind === 'audio' && !failed" :key="mediaSrc" :src="mediaSrc" @error="previewFailed" controls preload="none"/>
      <img v-else-if="imageSrc && (!detail || !playable) && !failed" :key="imageSrc" :src="imageSrc" :alt="assetName(asset)" :loading="eager ? 'eager' : 'lazy'" :fetchpriority="eager ? 'high' : undefined" decoding="async" referrerpolicy="no-referrer" :class="{ 'image-ready': imageReady }" @load="imageLoaded" @error="previewFailed"/>
      <div v-else class="media-placeholder"><span>{{ failed ? '◇' : glyph }}</span><small>{{ failed ? '媒体暂时无法加载' : asset.format || mediaLabel(asset.kind) }}</small></div>
    </div>
    <button v-if="detail && failed" class="preview-retry" type="button" @click="retryPreview">重试预览</button>
    <figcaption v-if="detail">
      <span class="asset-name">{{ assetName(asset) }}</span>
      <span v-if="roleLabel" class="role-label">{{ roleLabel }}</span>
      <a :href="assetURL(asset.path)" target="_blank" rel="noopener noreferrer">原件 ↗</a>
    </figcaption>
    <div v-if="detail && asset.files?.length" class="bundle"><a v-for="file in asset.files" :key="file" :href="assetURL(file)" target="_blank" rel="noopener noreferrer">{{ file.split('/').at(-1) }} ↗</a></div>
  </figure>
</template>
