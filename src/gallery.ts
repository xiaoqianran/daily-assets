import type {Asset, Summary, Theme} from './archive.ts'

export const mediaLabels: Record<string, string> = {
  image: '图片', video: '视频', audio: '音频', model3d: '3D 模型',
  splat3d: '3DGS', world: '世界', document: '文档', data: '数据', file: '文件',
}
export const mediaLabel = (kind: string) => mediaLabels[kind] || kind
export const assetName = (asset: Asset) => asset.title || asset.path.split('/').at(-1)!
export const coverAsset = (theme: Summary): Asset | undefined =>
  theme.cover ? {path: theme.cover, kind: 'image', title: theme.title}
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
