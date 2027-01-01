# Release

One version for the whole repository, one tag and one GitHub release per version, all called `vX.Y.Z`. The
[panel](darsena.md) deploys that release and the desktop referee installers are attached to it. No other names: never
`deploy-n`, dates or per-app tags such as `referee-vX.Y.Z`. The only other tag is `referee-latest`, which the referee
workflow maintains for its updater.

## Version

`X.Y.Z` is the `version` of `apps/{api,web,worker,ws,referee}/package.json` and
`apps/referee/src-tauri/tauri.conf.json`: they always match.

`apps/bancho/package.json` is the exception, because changing it restarts bancho. Set it to the new version only when
bancho has to move (its code, a package it uses or the database changed) and no matches are being played. Otherwise it
keeps its older number. Library packages under `packages/` are not part of this version.

| Bump | When |
| --- | --- |
| Patch `X.Y.Z+1` | Only fixes, dependency updates or internal changes |
| Minor `X.Y+1.0` | Anything new or different for users or operators |
| Major `X+1.0.0` | Only when the owner asks for it |

A version is released once. Anything merged after `vX.Y.Z` needs a new number to be released.

## Publish a release

1. In a pull request, bump the version and add a `## X.Y.Z` section to [CHANGELOG.md](../../CHANGELOG.md). Commit:
   `chore(version): new version X.Y.Z`.
2. Merge it and wait for [CI](../../.github/workflows/ci.yml) to pass on that commit of `main`.
3. Create the tag and the release together, on that commit. The title is the tag; the notes are the CHANGELOG section,
   saved to a file:

   ```bash
   gh release create vX.Y.Z --target <full commit sha> --title vX.Y.Z --notes-file <notes.md>
   ```

   In the GitHub UI: Releases → Draft a new release → new tag `vX.Y.Z` on that commit → title `vX.Y.Z`.
4. Deploy it from the panel ([darsena](darsena.md)).
5. To ship the desktop referee, run its workflow on the tag ([referee-desktop](referee-desktop.md)). It adds the
   installers to the same release.

Never move, delete and recreate, or reuse a `v*` tag. If a release is wrong, publish the next patch.

AI agents create releases and tags only when asked to.

---

AI conventions: [AGENTS.md](../../AGENTS.md) · [docs/ai](../../docs/ai/README.md).
