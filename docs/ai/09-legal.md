# 09 — Legal & license

Canonical detail: [docs/legal/license.md](../legal/license.md),
[LICENSE](../../LICENSE), [NOTICE](../../NOTICE), and
[THIRD_PARTY_NOTICES.md](../../THIRD_PARTY_NOTICES.md). This page and those
documents are **not legal advice**.

## The rule

Every first-party package and file in this repository is licensed under:

- Name: **OsuTourney Community License 1.0**
- SPDX: `LicenseRef-Osutourney-Community-1.0`
- Copyright holder: **Lehenna S.A.S. de C.V.**

Set `"license": "LicenseRef-Osutourney-Community-1.0"` in every `package.json`,
including the workspace root. Do not introduce `MIT` as our own license.

The license is MIT-derived in structure and uses the MIT-style "AS IS"
disclaimer, but it is **not** MIT and is **not** an OSI-approved open-source
license.

## Conditions to remember

| Case | Rule |
| --- | --- |
| Non-commercial use (personal, education, community, non-revenue events) | Allowed **with attribution** |
| Commercial use: paid hosting, SaaS, paid services, revenue-generating tournaments/products | Requires **prior written monetary compensation or a written sponsorship agreement** with Lehenna S.A.S. de C.V. |
| Code/docs/translation/bug-report contributions | Welcome, but do **not** satisfy the commercial requirement and grant no commercial right |
| Any use | Attribution is mandatory and independent: keep the copyright notice, `LICENSE`, and `NOTICE`; credit Lehenna S.A.S. de C.V. |
| Relicensing as MIT, Apache, GPL, proprietary, or any other license | Prohibited without prior written permission |
| Redistribution | Include copyright + `LICENSE` + `NOTICE`; third-party components keep their own licenses |

Attribution and commercial authorization are separate duties: satisfying one
never satisfies the other. When in doubt, ask before shipping.

## Contributions

Contributions are accepted under `packages/autoreferee/CLA.md`, which grants
rights to Lehenna S.A.S. de C.V. under the project license. The CLA does not
override the commercial-use rule and does not grant the contributor commercial
rights. Never remove or rewrite the license/NOTICE text to make a change
"simpler".

## Web legal pages

User-facing `/terms`, `/privacy`, `/cookies`, and `/refunds` copy is owned by
the web team in the web app's legal content module. This rule governs the
repository license; it does not change that copy.
