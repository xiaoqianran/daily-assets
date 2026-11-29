# Daily Assets · 每日创作素材库

用于长期保存日常创作的图片、视频、参考素材与提示词，按日期和项目组织，不绑定生成模型或供应商。

## 架构

- CNB：日常创作与素材同步。
- GitHub：保存画廊源码和使用说明（公开仓库，main 分支）。
- Hugging Face Bucket：`seachen/daily-assets`，保存素材原件和创作记录。目前为公开存储桶。
- Vercel：计划部署静态 HTML 画廊，尚未上线。

## 目录规范

```text
2026/
  1129/
    v001/
      001.png
      002.mp4
      prompts.md
```

目录固定为 `YYYY/MMDD/项目/`。图片和视频直接存放于项目目录，按扩展名识别；模型、参考图、参数和迭代过程记录于文件名及 `prompts.md`。不强制转换原件。

## 同步与恢复

使用 Hugging Face 官方 CLI，先执行 `hf auth login`（已有登录无需重复操作）。

上传前预览：

```bash
hf sync ./2026/1129 hf://buckets/seachen/daily-assets/2026/1129 --dry-run --no-delete
```

确认计划后上传：

```bash
hf sync ./2026/1129 hf://buckets/seachen/daily-assets/2026/1129 --no-delete
```

恢复到空目录：

```bash
hf sync hf://buckets/seachen/daily-assets/2026/1129 ./2026/1129 --no-delete
```

默认不删除远端文件。同步前检查同名文件是否会被覆盖；新版本使用新文件名，避免覆盖历史原件。密钥和年度素材目录不提交到 GitHub。公开存储桶中的素材和提示词可被任何人访问，不应上传私密内容；不得在静态网页中公开令牌。

## 当前进度

已创建 GitHub 仓库及 HF Bucket，完成 PNG、MP4、Markdown 真实上传、下载与 SHA-256 一致性验证，重复同步预览跳过全部三个未变化文件。画廊与 Vercel 部署待实现。
