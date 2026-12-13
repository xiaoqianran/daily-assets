# 归档规范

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

上述模型、文件名均为示例。不同创作场景的完整可复制样例见 [场景模板](../templates/README.md)，数据契约见 [theme.schema.json](../schema/theme.schema.json)。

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

## 完整电影与短剧（V1 扩展）

与 HF 的 2026/1213/last-light 实际归档兼容：主题增加 `"type": "film"`；记录可附 `id`（主题内唯一、稳定）、`role`（reference / concept / work；最终成片可用 final）、`shot`（镜头编号）、`created_at`（实际 ISO 8601 时间）。不要求历史普通主题补字段。采用 [电影模板](../templates/20-film.json)，同一项目固定首次创建日期，不拆散为多个每日主题。

```text
YYYY/MMDD/
  <film>.json
  index.jsonl
  <film>/
    assets/character/
    assets/concept/
    assets/frames/
    videos/
    prompts.md
    records.jsonl
```

主题 JSON 是唯一数据源；records.jsonl 是原始 records 的逐行派生，每次完整归档更新，不单独编辑。首帧、参考图、视频和最终剪辑分别记录真实输出及引用，保留未完成草稿，不把概念图当成成片。目录仅按实际素材需要创建，不新增空目录或另立元数据数据库。

CNB 创作在 /workspace/wk 下创建独立任务目录。默认允许 CodeBuddy ImageGen，推荐 kling-image-v4 4K；先查询当前能力与积分。HY 3.5 可请求 2K，MiniMax H3 Image 可请求 4K；指定模型优先，未经核实不静默降级。保存实际 prompt、model、source、请求与实际尺寸、校验结果；生成原件直接作为视频输入，避免跨平台中转。归档前按真实文件路径整理至仓库日期目录，通过现有 push-day 脚本发布。不要上传任务日志、临时文件、凭据或未授权私人素材。

## 索引与 Markdown

主题 JSON 是唯一创作数据源。每日 index.jsonl 每行对应一个主题摘要，包括文件名、目录、标题、封面、输出统计、平台及模型、源 JSON 字节数；不重复存完整提示词。索引内素材路径统一为 Bucket 根目录相对路径。

使用 Node.js 22.18+（推荐受支持的 LTS 版本）：

```bash
npm ci
npm run archive -- 2026/1129
```

归档命令只读取主题 JSON、校验引用和素材存在性，自动生成当天 index.jsonl；仅存在提示词的主题生成 prompts.md。没有提示词时清理旧的自动生成文档，保留人工编写的 Markdown。不会修改 JSON 或媒体原件。当天素材缺失时在生成前报错；跨日期文件本地未下载时给出警告。Markdown 是展示文档，修改主题 JSON 后重新生成即可。只更新索引可用 `npm run index -- 2026/1129`。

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

### 没有 hf 登录的环境

hf CLI 未安装或未登录时有两条等价路径，流程与核验标准不变（先下行合并远端当天目录 → 生成索引 → 先传媒体与主题 JSON → 最后传 index → 按远端大小逐个核验）：

1. 给 hf CLI 提供环境变量 `HF_TOKEN`（有 Bucket 写权限的令牌），免交互登录后照常使用上面的 sync 命令或 `scripts/push-day.mjs`。
2. 使用 `scripts/push-day.py`（Python + `huggingface_hub` + Node.js）：`HF_TOKEN=<token> python3 scripts/push-day.py 2026/1129`，`--preview` 只生成索引并列出文件、不上传。

令牌只允许经环境变量传入，禁止写进仓库、主题 JSON、Markdown 或日志。

同步不会自动清理旧名称。重命名历史素材时应先校验新旧内容和引用，再单独确认旧文件删除，不能盲目覆盖或删除。


## 可选 WebP 缩略图

安装带 libwebp 编码器的 FFmpeg 后执行：

```bash
npm run archive -- 2026/1201 --thumbnails
```

仅为没有人工 preview 的图片输出生成最长边 640 px、质量 78 的 WebP。原件和主题 JSON 不修改；已有人工 preview 优先。文件保存在各主题的保留目录 _previews/ 下，使用原件内容、路径及编码配置的 SHA-256 指纹命名。重复归档复用有效文件，源内容变化后生成新文件，不主动删除历史派生文件。

当天 _previews.json 是派生清单，index.jsonl 仍最后生成。正常同步时将缩略图及清单和媒体一起上传，再上传每日索引。前端在索引失效时读取该清单，找不到缩略图时回退原件；派生 WebP 不计作独立作品。未安装 FFmpeg 或单张转换失败时给出警告，继续归档原件。默认归档命令不执行新的图片转换。

## 三维交互观赏

详情页面可手动打开自包含 GLB 和明确标注为 splat3d 的 PLY、SPZ、SPLAT、KSPLAT。三维引擎仅在用户点击后加载，模型从 HF 直接读取；单文件读取上限为 128 MiB，3DGS 解码后最多 400 万个高斯点。三维加载失败时可关闭观赏并返回静态预览，原件链接始终可用。暂不支持外部依赖 GLTF、特殊压缩 GLB 和 SOG。历史 world 类型仅作为静态文件归档兼容，不开发或接入世界运行时、编辑器或模拟系统。
