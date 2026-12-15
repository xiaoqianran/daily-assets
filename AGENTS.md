# 每日作品归档

用户要求把当天生成的作品归档到 HF，或已约定生成后自动归档时，由执行创作的 AI 在成品落盘后直接完成上传。目标为公开 Bucket `seachen/daily-assets`。使用本机已有 HF 登录。

1. 从本次创作的输出记录取得最终图片和视频的绝对路径。排除参考图、临时帧和草稿。如果只拿到仓库且会话中没有产物路径，请用户提供成品目录一次。
2. 在本仓库根目录执行命令。首次克隆先运行 `npm ci`，需要 Node.js 22.18 或以上。
3. 普通成品直接传入路径，可跨目录、可一次多个。也可以传入用户指定的成品文件夹，脚本会取其顶层图片和视频。

   ```powershell
   node scripts/upload.mjs "D:\输出\封面.png" "D:\导出\短片.mp4"
   ```

4. 如果本次创作有需要随作品保存的原始提示词、模型或首尾帧关系，按 [归档规范](docs/archive.md) 和 [模板](templates/README.md) 组织主题 JSON，走规范中的归档和同步流程。快速上传命令适用于仅归档成品，提示词会标记为缺失。
5. 同一批生成的多个成品是一个主题，不要用快速上传拆成多个 import-* 散件：由执行的 AI 自己取名，把主题 JSON 和素材放进本地 `YYYY/MMDD` 目录（主题目录如 `p002`，文件如 `001-水洼倒影.webp`），再在本仓库根目录运行成组推送脚本。脚本会先把远端当天目录同步下来合并（避免漏掉别人刚传的主题），再生成 index.jsonl 与 prompts.md，然后先传媒体与主题 JSON、最后单独传 index.jsonl，传完按远端文件大小逐个核验。

   ```powershell
   node scripts/push-day.mjs 2026/1207
   ```

   没有 hf CLI 或 hf 未登录的环境（如只有 Python 的云端沙箱）：先把有 Bucket 写权限的令牌放进环境变量 `HF_TOKEN`（hf CLI 本身也认这个变量，可免交互登录），或改用等价的 Python 版脚本（需 Python + `huggingface_hub` + Node.js，流程与核验标准与 mjs 版完全一致）。令牌只走环境变量，禁止写进仓库、主题 JSON 或日志。

   ```bash
   HF_TOKEN=<token> python3 scripts/push-day.py 2026/1207
   ```
6. 快速上传命令自动选取本地当天日期，先传媒体再传记录。等待退出码为 0 后，把作品数和 HF 日期目录链接交给用户。失败时保留实际错误。同一天用相同文件重试即可。`--preview` 仅在用户要求预演时使用。

7. 完整电影或短剧先读取 docs/archive.md 的电影 V1 扩展及 templates/20-film.json。CNB 在 /workspace/wk 下建立独立创作目录，默认允许远程 CodeBuddy ImageGen，推荐 kling-image-v4 4K（先核实模型能力与费用）；保留实际模型、提示词、尺寸和引用。主题固定首次创建日期，归档时复用既有 push-day 流程，不把各镜头拆成独立主题。

## Core Skills

- [Cinematic Director](skills/cinematic-director/SKILL.md)：创意、分镜、提示词、模型路由、视觉连续性、声音与审美审校。
- [CNB CodeBuddy Runtime](skills/cnb-codebuddy-runtime/SKILL.md)：唯一 CNB 执行入口，包含连接认证、tmux、ImageGen、VideoGen、传输和技术验收；详细操作见其 `references/`。


## Original worlds

For recurring original creative projects, consult [World Bibles](worlds/README.md). Keep project canon separate from reusable Skills and retain the existing media archive format.
