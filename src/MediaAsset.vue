<script setup lang="ts">
import {computed, ref, watch} from 'vue'
import {assetURL, type Asset} from './archive'
import {assetName, mediaLabel} from './gallery'

const props = defineProps<{asset: Asset; detail?: boolean}>()
const preview = computed(() => props.asset.preview || (props.asset.kind === 'image' ? props.asset.path : null))
const failed = ref(false)
watch(() => props.asset.path, () => { failed.value = false })
const glyph = computed(() => ({video:'▶', audio:'♫', model3d:'◇', splat3d:'✳', world:'◎', document:'▤', data:'◈'}[props.asset.kind] || '○'))
const roleLabel = computed(() => ({start_frame:'首帧', end_frame:'尾帧', reference:'参考', mask:'蒙版', source:'源素材'}[props.asset.role || ''] || props.asset.role))
</script>

<template>
  <figure class="media-asset">
    <div class="media-frame">
      <video v-if="detail && asset.kind === 'video'" :src="assetURL(asset.path)" :poster="asset.preview ? assetURL(asset.preview) : undefined" controls playsinline preload="none"/>
      <audio v-else-if="detail && asset.kind === 'audio'" :src="assetURL(asset.path)" controls preload="none"/>
      <img v-else-if="preview && !failed" :src="assetURL(preview)" :alt="assetName(asset)" loading="lazy" decoding="async" @error="failed = true"/>
      <div v-else class="media-placeholder"><span>{{ failed ? '◇' : glyph }}</span><small>{{ failed ? '预览不可用' : asset.format || mediaLabel(asset.kind) }}</small></div>
    </div>
    <figcaption v-if="detail">
      <span class="asset-name">{{ assetName(asset) }}</span>
      <span v-if="roleLabel" class="role-label">{{ roleLabel }}</span>
      <a :href="assetURL(asset.path)" target="_blank" rel="noopener noreferrer">原件 ↗</a>
    </figcaption>
    <div v-if="detail && asset.files?.length" class="bundle"><a v-for="file in asset.files" :key="file" :href="assetURL(file)" target="_blank" rel="noopener noreferrer">{{ file.split('/').at(-1) }} ↗</a></div>
  </figure>
</template>
