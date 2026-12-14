---
name: codebuddy-imagegen
description: Generate images through CNB CodeBuddy ImageGen using an explicitly requested model, verify outputs and archive final assets.
---

# CodeBuddy image generation

First follow ../cnb-codebuddy-connect/SKILL.md and require a successful smoke test. Execute generation in the same verified tmux session.

1. Use an independent creation directory under /workspace/wk. Preserve prompt, requested model, reference images, dimensions and timestamps.
2. Use CodeBuddy's built-in ImageGen, not code drawing or a substitute model. For HY Image 3.5 use hy-image-3.5; the main model is separate (verified deepseek-v4.1-flash).
3. Check CLI help for permission flag spelling. Prefer per-invocation allowlisting of only necessary tools. Candidate command (permission fix not yet verified):
   ```bash
   codebuddy -p --model deepseek-v4.1-flash \
     --text-to-image-model hy-image-3.5 \
     --allowedTools 'ToolSearch,DeferExecuteTool,ImageGen' \
     --strict-mcp-config --output-format stream-json \
     '使用 ImageGen，明确指定 hy-image-3.5，生成一张图片并报告实际文件路径。'
   ```
4. Respect tool confirmation and credit requirements. If permission is denied, use the authorized interactive terminal to approve the specific operation; do not silently disable all permissions.
5. Verify actual output file exists, is nonempty, decodes as an image, and record actual dimensions and model evidence. Exit code 0 alone is insufficient. Measure generation and transfer separately.
6. Return a preview using Nexus view_image or an authorized file transfer. When archiving is requested or agreed, follow repository AGENTS.md and docs/archive.md. Group related images into a theme, preserve prompts and metadata, run push-day, and verify remote sizes. The HF bucket is public; never upload credentials or private assets.

## Verification status
2026-12-14: ImageGen discovery succeeded, but DeferExecuteTool was denied in noninteractive acceptEdits mode. No image was produced. Exact allowlisting and image transfer remain to be tested. The connection skill has separately verified tmux authentication.
