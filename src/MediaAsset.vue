<script setup lang="ts">
import {computed} from 'vue'
import {assetURL,type Asset} from './archive'
const props=defineProps<{asset:Asset;detail?:boolean}>()
const preview=computed(()=>props.asset.preview||(props.asset.kind==='image'?props.asset.path:null))
const glyph=computed(()=>({video:'▶',audio:'♫',model3d:'◇',splat3d:'✳',world:'◎',document:'▤',data:'◈'}[props.asset.kind]||'○'))
</script>
<template>
  <figure class="media-asset">
    <div class="media-frame">
      <video v-if="detail && asset.kind==='video'" :src="assetURL(asset.path)" :poster="asset.preview ? assetURL(asset.preview) : undefined" controls playsinline preload="none"/>
      <audio v-else-if="detail && asset.kind==='audio'" :src="assetURL(asset.path)" controls preload="none"/>
      <img v-else-if="preview" :src="assetURL(preview)" :alt="asset.title||asset.kind" loading="lazy" decoding="async"/>
      <div v-else class="media-placeholder"><span>{{glyph}}</span><small>{{asset.format||asset.kind}}</small></div>
      <span v-if="!detail" class="media-badge">{{asset.kind}}</span>
    </div>
    <figcaption v-if="detail"><strong>{{asset.title||asset.path.split('/').at(-1)}}</strong><span>{{asset.role||'primary'}} · {{asset.kind}}</span><a :href="assetURL(asset.path)" target="_blank" rel="noopener noreferrer">原件 ↗</a></figcaption>
    <div v-if="detail && asset.files?.length" class="bundle"><a v-for="file in asset.files" :key="file" :href="assetURL(file)" target="_blank" rel="noopener noreferrer">{{file.split('/').at(-1)}} ↗</a></div>
  </figure>
</template>
