# Daily Assets

每日 AI 创作资产档案馆，专注图片、视频、音频、三维模型及 3DGS 的收录、归档与观赏。保存提示词、参考素材与生成作品，不承担创作编辑器或世界运行时职责。

**Vue 3 · TypeScript · Vite · Hugging Face Bucket**

[素材库](https://huggingface.co/buckets/seachen/daily-assets) · [JSON 模板](templates/README.md) · [归档规范](docs/archive.md) · [Schema](schema/theme.schema.json)

## 每天上传成品

让 AI 执行时，可以直接说「读仓库根目录的 [AGENTS.md](AGENTS.md)，把你今天生成的成品归档到 HF」。

在仓库目录运行，一次上传一个文件夹顶层的图片和视频：

```powershell
node scripts/upload.mjs "D:\今日成品"
```

首次使用先运行 `npm ci`，并用有 Bucket 写权限的账号执行 `hf auth login`（安装了 uv 的电脑也可用 `uvx --from huggingface_hub hf auth login`）。加 `--preview` 可在本地查看文件名单和目标日期。归档使用电脑当天日期，保留原始文件名，每个作品生成一份主题记录。同一天重传相同文件会使用相同路径。文件夹内的子目录会跳过。

## 目录

```text
2026/1129/
├── index.jsonl
├── p001-古风人物.json
├── p001/
│   ├── 001.png
│   └── prompts.md
├── v001-风景短片.json
└── v001/
    ├── start.png
    ├── end.png
    ├── 001.mp4
    └── prompts.md
```

| 文件 | 用途 |
| --- | --- |
| 主题 JSON | 原始创作记录 |
| 素材目录 | 图片、视频、音频、3D、3DGS |
| index.jsonl | 每日索引，自动生成 |
| prompts.md | 有提示词时自动生成 |

## 创作记录

```json
{
  "version": 1,
  "title": "风景短片",
  "folder": "v001",
  "records": [
    {
      "prompt": "从清晨平滑过渡到黄昏。",
      "start_frame": "start.png",
      "end_frame": "end.png",
      "outputs": ["001.mp4"]
    }
  ]
}
```

其他场景直接参考 [19 份 JSON 模板](templates/README.md)。主题名称自由，素材通过 `folder` 关联。

## 归档

Node.js 22.18+，Hugging Face CLI 已登录。

```bash
npm ci
npm run archive -- 2026/1129
```

上传前预览：

```bash
hf sync ./2026/1129 hf://buckets/seachen/daily-assets/2026/1129 --dry-run --no-delete
```

确认后按 [同步规范](docs/archive.md#同步与恢复) 上传，也可直接使用 HF 网页。

## 开发与部署

```bash
npm ci
npm run dev
npm test
npm run build
```

GitHub Pages：推送 main 后由 GitHub Actions 自动部署（Settings → Pages → GitHub Actions）。

Cloudflare Workers（Static Assets）：在 Cloudflare 控制台的 Workers & Pages 中导入本 GitHub 仓库，选择 `main` 分支，构建命令 `npm ci && npm run build`，部署命令 `npx wrangler deploy`。配置文件 `wrangler.jsonc` 指向 `dist/`，包含轻量元数据 Worker，无需额外 GitHub Secret。不要设置 `GITHUB_PAGES`，使用根路径构建。首次连接成功后，推送 main 自动部署。

Cloudflare 站点优先通过同源 `/api/hf/` 读取年份、日期、文件列表与每日顶层 JSON/JSONL；GitHub Pages 优先直连 HF，失败时回退到该公开代理。代理固定 Bucket、仅 GET、限制 4 MiB，成功响应边缘缓存 30 秒。3D 等大文件及原件下载仍直连 HF。

图片封面和图片预览通过固定白名单的 /api/preview/ 由 Worker 跟随 HF 签名 CDN 跳转后返回标准图片 MIME，避免浏览器拦截中间重定向；同一接口支持常用视频和音频格式，原生 Range 流式转发；完整小文件可缓存一天，分段响应不写入完整文件缓存，不主动预下载视频。原件链接和 3D 文件仍直连 HF。

也可在已登录 Cloudflare CLI 的环境手动执行 `npm run build && npx wrangler deploy`。

GitHub 仅保存源码与示例；真实素材和创作记录存入 HF。Bucket 公开，请勿上传私密素材或凭证。
