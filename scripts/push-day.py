#!/usr/bin/env python3
"""成组归档推送（Python 版）：与 scripts/push-day.mjs 等价，供没有 hf CLI
或 hf 未登录的环境使用（例如只有 Python + huggingface_hub 的云端沙箱）。

用法（在仓库根目录，素材与主题 JSON 已放进本地 YYYY/MMDD 目录）：
    HF_TOKEN=<token> python3 scripts/push-day.py 2026/1207 [--preview]

前提：
- 环境变量 HF_TOKEN 是对 Bucket seachen/daily-assets 有写权限的令牌。
  令牌只从环境变量读取，禁止写进仓库、JSON 或日志。
- 需要 Node.js 22.18+ 生成 index.jsonl 与 prompts.md（调用 scripts/build-day.mjs）。
- 需要 Python 包 huggingface_hub。

流程与 push-day.mjs 完全一致：先把远端当天目录同步下来合并（避免覆盖
别人刚传的主题），再生成 index.jsonl 与 prompts.md，然后先传媒体与主题
JSON、最后单独传 index.jsonl，传完按远端文件大小逐个核验。
"""

import os
import subprocess
import sys
from pathlib import Path

BUCKET = "seachen/daily-assets"


def main() -> int:
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    preview = "--preview" in sys.argv
    if len(args) != 1 or len(args[0].split("/")) != 2:
        print("用法：python3 scripts/push-day.py YYYY/MMDD [--preview]")
        return 1
    day = args[0]
    root = Path.cwd()
    day_dir = root / day
    if not day_dir.is_dir():
        print(f"本地日期目录不存在：{day_dir}")
        return 1

    token = os.environ.get("HF_TOKEN")
    if not preview and not token:
        print("缺少环境变量 HF_TOKEN（对该 Bucket 有写权限的令牌）；本脚本不读取其他凭证来源。")
        return 1

    api = None
    if not preview:
        from huggingface_hub import HfApi

        api = HfApi(token=token)

        # 1) 下行合并：远端已有而本地缺失或大小不同的文件先下载补齐，
        #    否则重建的 index.jsonl 会漏掉别人刚传的主题。全新日期远端为空，跳过即可。
        remote_sizes = {}
        for item in api.list_bucket_tree(BUCKET, prefix=day, recursive=True):
            size = getattr(item, "size", None)
            if size is not None:
                remote_sizes[item.path] = size
        downloads = []
        for path, size in remote_sizes.items():
            local = root / path
            if not local.is_file() or local.stat().st_size != size:
                downloads.append((path, str(local)))
        if downloads:
            for _, dest in downloads:
                Path(dest).parent.mkdir(parents=True, exist_ok=True)
            api.download_bucket_files(BUCKET, files=downloads)
            print(f"已从远端合并 {len(downloads)} 个文件")

    # 2) 生成 index.jsonl 与 prompts.md（与 push-day.mjs 共用同一实现，保证格式一致）。
    result = subprocess.run(
        ["node", "scripts/build-day.mjs", day], cwd=root, capture_output=True, text=True
    )
    if result.returncode != 0:
        print("build-day 失败：", result.stderr.strip() or result.stdout.strip())
        return 1
    print(result.stdout.strip())

    files = sorted(
        p.relative_to(day_dir).as_posix() for p in day_dir.rglob("*") if p.is_file()
    )
    if preview:
        for f in files:
            print(f)
        print(f"预览结束，共 {len(files)} 个文件，未上传")
        return 0

    # 3) 先传媒体与主题 JSON，最后单独传 index.jsonl。
    add = [(str(day_dir / f), f"{day}/{f}") for f in files if f != "index.jsonl"]
    api.batch_bucket_files(BUCKET, add=add)
    api.batch_bucket_files(BUCKET, add=[(str(day_dir / "index.jsonl"), f"{day}/index.jsonl")])

    # 4) 核验：远端每个文件的大小必须与本地一致。
    remote_sizes = {}
    for item in api.list_bucket_tree(BUCKET, prefix=day, recursive=True):
        size = getattr(item, "size", None)
        if size is not None:
            remote_sizes[item.path] = size
    bad = [
        f"{day}/{f}"
        for f in files
        if remote_sizes.get(f"{day}/{f}") != (day_dir / f).stat().st_size
    ]
    if bad:
        print("远端核验失败，大小不符或缺失：" + "、".join(bad))
        return 1
    print(
        f"上传完成并已核验 {len(files)} 个文件："
        f"https://huggingface.co/buckets/{BUCKET}/tree/{day}"
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
