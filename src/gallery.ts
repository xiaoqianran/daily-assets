import type {Asset, Summary, Theme} from './archive.ts'

export const mediaLabels: Record<string, string> = {
  image: '图片', video: '视频', audio: '音频', model3d: '3D 模型',
  splat3d: '3DGS', world: '世界', document: '文档', data: '数据', file: '文件',
}
export const mediaLabel = (kind: string) => mediaLabels[kind] || kind
export const assetName = (asset: Asset) => asset.title || asset.path.split('/').at(-1)!
export const coverAsset = (theme: Summary): Asset | undefined =>
  theme.cover ? {path: theme.cover, kind: 'image', title: theme.title, preview:theme.outputs.find(asset => asset.path === theme.cover)?.preview}
    : theme.outputs.find(asset => asset.preview || asset.kind === 'image') || theme.outputs[0]

export interface GalleryItem {
  id: string
  theme: Summary
  asset?: Asset
}
export function galleryItems(themes: Summary[], mode: 'themes' | 'works', kind = '', query = ''): GalleryItem[] {
  const needle = query.trim().toLowerCase()
  return themes.flatMap<GalleryItem>(theme => {
    const items: GalleryItem[] = mode === 'works'
      ? theme.outputs.map(asset => ({id: theme.id + ':' + asset.path, theme, asset}))
      : [{id: theme.id, theme}]
    return items.filter(({asset}) => {
      if (kind && (asset ? asset.kind !== kind : !theme.outputs.some(a => a.kind === kind))) return false
      if (!needle) return true
      const search = [theme.title, theme.group, ...theme.models, ...theme.sources, ...theme.tags,
        ...(asset ? [assetName(asset), asset.path] : theme.outputs.map(a => a.path))].join(' ').toLowerCase()
      return search.includes(needle)
    })
  })
}
export function initialRecord(theme: Theme, asset?: Asset): number {
  const index = theme.records.findIndex(record => asset
    ? record.outputs.some(output => output.path === asset.path)
    : record.outputs.length > 0)
  return Math.max(0, index)
}


export function itemPreview(item: GalleryItem): Asset | undefined {
  if (!item.asset) return coverAsset(item.theme)
  if (item.asset.kind === 'video' && !item.asset.preview && item.theme.cover) {
    return {...item.asset, preview:item.theme.cover}
  }
  return item.asset
}

export function initialOutput(theme: Theme, index: number, asset?: Asset): number {
  return Math.max(0, theme.records[index]?.outputs.findIndex(output => output.path === asset?.path) ?? -1)
}

// Navigate across finished works, while keeping draft records accessible by the record selector.
export function adjacentArtwork(theme: Theme, record: number, output: number, direction: -1 | 1) {
  const current = theme.records[record]
  if (!current) return null
  const next = output + direction
  if (next >= 0 && next < current.outputs.length) return {record,output:next}
  for (let index = record + direction; index >= 0 && index < theme.records.length; index += direction) {
    const count = theme.records[index].outputs.length
    if (count) return {record:index,output:direction === 1 ? 0 : count - 1}
  }
  return null
}

// Keep every navigation button accessible, but only mount nearby media.
export function nearSelection(index: number, selected: number, count: number, wrap = false, radius = 2) {
  if (count <= 0 || index < 0 || selected < 0 || index >= count || selected >= count) return false
  const distance = Math.abs(index - selected)
  return (wrap ? Math.min(distance, count - distance) : distance) <= radius
}

// Prefer the lightweight preview for browsing and the original for image viewing.
export function imageCandidates(asset: Asset, original = false): string[] {
  const paths = asset.kind === 'image'
    ? original ? [asset.path, asset.preview] : [asset.preview, asset.path]
    : [asset.preview]
  return [...new Set(paths.filter((path): path is string => !!path))]
}

export function posterInput(inputs: Asset[]) {
  return inputs.find(input => input.kind === 'image' && input.role === 'start_frame')?.path
    || inputs.find(input => input.kind === 'image')?.path
}
