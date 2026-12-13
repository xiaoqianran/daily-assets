# 创作 JSON 模板

这里保存的是独立、可复制的 **虚构示例**，不包含真实创作数据，也不要求使用示例中的模型、文件名或目录名。复制某个模板至日期目录，改成自己的主题名称及 `folder`，并填入真实提示词和文件名。一个主题可以追加多次创作记录，也可以组合不同媒介。

| 模板 | 使用规则 |
| --- | --- |
| [01-text-to-image.json](01-text-to-image.json) | 文生图；同次生成的多个输出放在同一个数组 |
| [02-image-reference.json](02-image-reference.json) | 单图参考 |
| [03-multi-image-reference.json](03-multi-image-reference.json) | 多图参考；保留参考顺序 |
| [04-image-edit.json](04-image-edit.json) | 编辑及遮罩，必要时声明 role |
| [05-text-to-video.json](05-text-to-video.json) | 文生视频，可记录关键参数 |
| [06-first-frame-video.json](06-first-frame-video.json) | 首帧 |
| [07-first-last-frame-video.json](07-first-last-frame-video.json) | 首尾帧 |
| [08-multi-reference-video.json](08-multi-reference-video.json) | 多图参考视频 |
| [09-video-edit-extend.json](09-video-edit-extend.json) | 视频编辑、延长 |
| [10-music.json](10-music.json) | 音乐、歌词、封面 |
| [11-voice-audio.json](11-voice-audio.json) | 语音与声音参考 |
| [12-model3d.json](12-model3d.json) | GLB 等单文件三维模型 |
| [13-model3d-bundle.json](13-model3d-bundle.json) | GLTF 等多文件模型，保留依赖路径 |
| [14-splat3d.json](14-splat3d.json) | 3DGS；PLY 显式声明 kind |
| [15-world.json](15-world.json) | 历史场景文件归档兼容；仅保存原件、预览与依赖，不执行场景 |
| [16-cross-project.json](16-cross-project.json) | 跨主题、跨日期素材引用 |
| [17-draft.json](17-draft.json) | 草稿，outputs 为空 |
| [18-import.json](18-import.json) | 导入历史作品，没有提示词 |
| [19-mixed-media.json](19-mixed-media.json) | 同主题多次创作、多种媒介 |
| [20-film.json](20-film.json) | 完整短片：人物参考、首帧、镜头、最终成片；同一主题追加记录 |

所有模板使用同一个 [JSON Schema](../schema/theme.schema.json)，通过自动化测试。仅复制需要的字段，不需要填写其他可选项。模板中的输出文件只是占位名称；实际归档时必须对应真实文件。
