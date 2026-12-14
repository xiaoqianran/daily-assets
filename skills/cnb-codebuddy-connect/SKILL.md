---
name: cnb-codebuddy-connect
description: Connect to CodeBuddy on an authorized CNB node via Nexus, verify authentication and maintain a reusable terminal session.
---

# CNB CodeBuddy connection

1. Query Nexus context, select the requested online node, and verify cwd, CLI path, version and available tmux. Do not hardcode node IDs or process IDs.
2. Prefer the normal authenticated CNB terminal. If an existing authorized CodeBuddy process is running, reuse its environment locally on the same node, with the same account and working directory. Never print, export to another host, persist or commit credentials. Do not use unrelated process credentials.
3. Use a dedicated tmux session created from the authorized terminal when available. Check existing sessions before creating one; never kill unrelated sessions. tmux persistence does not establish authentication.
4. Smoke test using the installed CLI:
   ```bash
   codebuddy -p --model deepseek-v4.1-flash --tools '' --strict-mcp-config --no-session-persistence --max-turns 1 '只回复 CODEBUDDY_OK'
   ```
5. Require actual CODEBUDDY_OK output, not just exit code 0. Authentication required means the CLI lacks valid auth; MODEL_NOT_IN_LIST means select an account-supported model. If no authorized environment exists, request normal login or reopening the authorized terminal.
6. Record elapsed time and status. Do not change global permissions or credentials.

## Verified on cnb-chutianqiuer
2026-12-14: authorized environment reuse and deepseek-v4.1-flash returned CODEBUDDY_OK in 3.237 s. Default hy4-preview returned MODEL_NOT_IN_LIST. tmux persistence has not yet been verified.
