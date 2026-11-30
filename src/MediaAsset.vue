<script setup lang="ts">
import {computed, ref, watch} from 'vue'
import {assetURL, previewURL, type Asset} from './archive'
import {assetName, mediaLabel} from './gallery'

const props = defineProps<{asset: Asset; detail?: boolean; poster?: string}>()
const preview = computed(() => props.asset.preview || (props.asset.kind === 'image' ? props.asset.path : null))
const videoPoster = computed(() => props.poster || props.asset.preview || null)
const failed = ref(false)
const sourceIndex = ref(0)
const imageSrc = computed(() => preview.value ? sourceIndex.value === 0 ? previewURL(preview.value) : assetURL(preview.value) : null)
function retryPreview() { failed.value = false; sourceIndex.value = 0 }
function previewFailed() {
  if (sourceIndex.value === 0) sourceIndex.value = 1
  else failed.value = true
}
watch(() => [props.asset.path, props.asset.preview], retryPreview)
const glyph = computed(() => ({video:'▶', audio:'♫', model3d:'◇', splat3d:'✳', world:'◎', document:'▤', data:'◈'}[props.asset.kind] || '○'))
const roleLabel = computed(() => ({start_frame:'首帧', end_frame:'尾帧', reference:'参考', mask:'蒙版', source:'源素材'}[props.asset.role || ''] || props.asset.role))
</script>

<template>
  <figure class="media-asset">
    <div class="media-frame">
      <video v-if="detail && asset.kind === 'video'" :src="assetURL(asset.path)" :poster="videoPoster ? previewURL(videoPoster) : undefined" controls playsinline preload="none"/>
      <audio v-else-if="detail && asset.kind === 'audio'" :src="assetURL(asset.path)" controls preload="none"/>
      <img v-else-if="imageSrc && !failed" :key="imageSrc" :src="imageSrc" :alt="assetName(asset)" loading="lazy" decoding="async" referrerpolicy="no-referrer" @error="previewFailed"/>
      <div v-else class="media-placeholder"><span>{{ failed ? '◇' : glyph }}</span><small>{{ failed ? '图片暂时无法加载' : asset.format || mediaLabel(asset.kind) }}</small></div>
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
