# Daily Assets · 个人创作档案馆

长期保存日常创作的原始提示词、参考素材与输出作品。不绑定任何生成平台、模型或媒体类型。

## 架构

- **Hugging Face Bucket**：公开存储桶 [seachen/daily-assets](https://huggingface.co/buckets/seachen/daily-assets)，保存真实素材、主题 JSON、每日 JSONL 和派生 Markdown。
- **GitHub**：仅保存 Vue 3 + Vite + TypeScript 静态前端、JSON Schema、虚构模板和轻量归档工具。
- **Vercel**：构建及托管静态前端，不需要后端、数据库或写入凭证。

## 目录规则

```text
2026/
  1129/
    p001-古风人物.json
    p001/
      001.png
      002.png
      prompts.md
    v001-墙角哭泣.json
    v001/
      reference.png
      001.mp4
      prompts.md
    index.jsonl
```

只固定日期层级 `YYYY/MMDD`。主题 JSON 放在日期根目录，名称自由；`folder` 显式关联当天的短目录。一个素材目录只对应一个主题 JSON。目录前缀只是人工命名习惯，不限制媒介类型。世界、GLTF 等作品内部的 JSON 放在素材子目录，保留原有依赖结构。

## JSON V1

最小的真实主题格式：

```json
{
  "version": 1,
  "title": "古风人物",
  "folder": "p001",
  "records": [
    {
      "model": "example-image-model",
      "prompt": "完整原始提示词",
      "outputs": ["001.png", "002.png"]
    }
  ]
}
```

上述模型、文件名均为示例。不同创作场景的完整可复制样例见 [templates/](templates/README.md)，数据契约见 [theme.schema.json](schema/theme.schema.json)。

| 主题字段 | 规则 |
| --- | --- |
| version、title、folder、records | 必填 |
| description、tags、cover | 可选；说明、标签、图片封面 |

| 创作记录字段 | 规则 |
| --- | --- |
| outputs | 必填；一次创作的所有实际输出。普通素材直接填文件名，复杂资产可填对象 |
| prompt | 原始提示词，支持字符串或字符串对象，如 text、lyrics、style、sound |
| title、source、model | 可选；单次创作标题、来源平台、具体模型；不知道就省略 |
| references | 可选；有序参考素材数组，普通参考用文件名；特殊角色用 path / role 对象 |
| start_frame、end_frame | 可选；首帧、尾帧，避免在 references 重复记录 |
| parameters、notes | 可选；确有价值的生成参数、创作备注 |
| prompt_status | 可选；complete、partial、reconstructed、missing、unknown、not_applicable。无证据不要标记为 complete |
| status | 可选；draft 表示未出片，outputs 必须为空；否则至少一个输出 |

### 路径与文件

- 同主题素材：`001.png` 或 `world/scene.json`，相对于 folder。
- 跨主题、跨日期引用：`/2026/1129/p001/001.png`，相对于 Bucket 根目录。输出原件必须位于当前主题目录。
- references 保留顺序；特殊角色如 mask、source、voice_reference 使用对象。普通文件无需填写 role 或 kind。
- outputs 支持字符串以及包含 path、可选 kind / format / preview / files / title 的对象。常见扩展名自动识别；世界 JSON、作为 3DGS 的 PLY 等歧义类型要声明 kind。
- preview 与 files 的路径也相对于主题目录，或显式使用 Bucket 根路径。files 只列出已知依赖，不改变模型或场景原有内部路径。
- 同一个输出不能由多条记录重复声明；编辑或再生成使用新文件名。重复使用参考素材是允许的。
- 保留提示词原文，不编造模型、参数或历史细节；没有提示词时可设置 prompt_status 为 missing。
- 不在公开 Bucket、GitHub 或 JSON 中保存 Token、私人素材和临时授权 URL。

## 索引与 Markdown

主题 JSON 是唯一创作数据源。每日 index.jsonl 每行对应一个主题摘要，包括文件名、目录、标题、封面、输出统计、平台及模型、源 JSON 字节数；不重复存完整提示词。索引内素材路径统一为 Bucket 根目录相对路径。

使用 Node.js 22.18+（推荐受支持的 LTS 版本）：

```bash
npm ci
npm run archive -- 2026/1129
```

归档命令只读取主题 JSON、校验引用和素材存在性，自动生成当天 index.jsonl 及各主题 prompts.md。不会修改 JSON 或媒体原件。当天素材缺失时在生成前报错；跨日期文件本地未下载时给出警告。Markdown 是展示文档，修改主题 JSON 后重新生成即可。只更新索引可用 `npm run index -- 2026/1129`。

前端使用 HF 目录 API 发现日期与主题。索引存在时核对主题文件列表、大小及上传时间（索引应晚于所有主题 JSON）；不满足条件、索引缺失或读取异常时回退到独立 JSON。这是保守的缓存判断，不是内容哈希校验。页面也显示尚未登记 JSON 的已知媒体文件。

## 同步与恢复

使用官方 Hugging Face CLI，先执行 `hf auth login`。归档后先预览计划，确认没有意外覆盖或旧名称重复：

```bash
hf sync ./2026/1129 hf://buckets/seachen/daily-assets/2026/1129 --dry-run --no-delete
```

确认后上传。正常新增创作时先同步媒体和主题 JSON，再单独同步索引，使索引上传时间晚于主题 JSON：

```bash
hf sync ./2026/1129 hf://buckets/seachen/daily-assets/2026/1129 --exclude 'index.jsonl' --no-delete
hf sync ./2026/1129 hf://buckets/seachen/daily-assets/2026/1129 --include 'index.jsonl' --no-delete
```

也可以直接在 HF 网页上传原件和主题 JSON；即使未生成索引也可以浏览。恢复时同步到空目录：

```bash
hf sync hf://buckets/seachen/daily-assets/2026/1129 ./2026/1129 --no-delete
```

同步不会自动清理旧名称。重命名历史素材时应先校验新旧内容和引用，再单独确认旧文件删除，不能盲目覆盖或删除。

## 前端开发

```bash
npm ci
npm test
npm run dev
npm run build
```

Vercel 选择 Vite，安装命令 npm ci，构建命令 npm run build，输出目录 dist。生产页面直接读取公开 Bucket，不需要环境密钥。图片懒加载，音频和视频按需播放；3D、3DGS、世界目前支持预览图、原件和依赖链接，不执行任意场景脚本，专用交互式查看器可后续按需实现。

真实年度目录已被 Git 忽略。请勿把生成的年度数据、凭证或媒体原件提交到公开仓库。
