# Release

Servers are deployed by every push to `main`: [update-deploy](update-deploy.md). Bump `apps/bancho` when bancho has to move.

## Global tags (changelog / referee)

```bash
git tag v1.12.0
git push origin v1.12.0
```

They do not deploy servers. Use the same tag when publishing the desktop referee
(see [referee-desktop](referee-desktop.md)), whose repository secrets are `TAURI_SIGNING_PRIVATE_KEY` and, optionally,
`TAURI_SIGNING_PRIVATE_KEY_PASSWORD`.

---

AI conventions: [AGENTS.md](../../AGENTS.md) · [docs/ai](../../docs/ai/README.md).
