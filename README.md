<div align="center">
  <img src="https://raw.githubusercontent.com/AtlasReaper311/AtlasReaper311/main/atlas-icon-dark-256.png" width="88" alt="Atlas Systems"/>
</div>

# atlas-systems

```
┌─────────────────────────────────────────────┐
│  ATLAS SYSTEMS // atlas-systems             │
│  the front of the system, showing the       │
│  infrastructure it documents                │
└─────────────────────────────────────────────┘
```

[![Deploy](https://github.com/AtlasReaper311/atlas-systems/actions/workflows/deploy.yml/badge.svg)](https://github.com/AtlasReaper311/atlas-systems/actions)
![Static](https://img.shields.io/badge/static-html%2Fcss%2Fjs-f5a623?style=flat-square&labelColor=0a0a0f)
![Cloudflare Pages](https://img.shields.io/badge/cloudflare-pages-4ade80?style=flat-square&labelColor=0a0a0f)
![Cost](https://img.shields.io/badge/cost-%C2%A30-aaa9a0?style=flat-square&labelColor=0a0a0f)

Live source for [atlas-systems.uk](https://atlas-systems.uk). Hand-built HTML, CSS, and JavaScript with no framework. A push to `main` runs the existing checks and does not publish production. Production Cloudflare Pages publish runs only after those checks pass, through the reusable `atlas-infra` static-site workflow.

## Stack

- Static HTML, CSS, and JavaScript
- No framework and no build step
- Cloudflare Pages for hosting
- GitHub Actions for validation, publishing, notification, sitemap generation, and corpus refresh
- Live data from `github-pulse`, `site-pulse`, `deploy-watch`, and `atlas-api-public`

## Pipeline

| Stage | Workflow | Trigger | Does |
|---|---|---|---|
| Sitemap | `deploy.yml` | after Pull request CI succeeds on `main` | Regenerates `sitemap.xml` from real file history |
| Static validation | `atlas-infra/validate-static.yml` | called by `deploy.yml` after checks pass | Runs `html-validate` and offline internal-link checks |
| Deploy | `atlas-infra/validate-static.yml` | successful Pull request CI on `main` | Stages the `.pagesignore`-filtered site artifact, then publishes it to Cloudflare Pages through Wrangler |
| Notify | `atlas-infra/validate-static.yml` | once publish has started | Reports deploy outcome to Discord and the Lab failure log |
| Corpus refresh | `atlas-corpus/refresh-corpus.yml` | after production verification | Re-ingests the estate docs into the searchable corpus |
| Outcome verification | `deploy-watch` | Cloudflare cron | Confirms the actual Pages deployment result from Cloudflare's API |
| Interface preview | `interface-preview.yml` | same-repository PR changing governed interface paths | Publishes a non-production PR branch and captures deterministic Chromium and Firefox evidence |
| Branch preview | `preview.yml` | push to `feat/system-symphony-h1-h8-preview` | Validates and publishes a non-production `pages.dev` branch preview |

A push to `main` runs Pull request CI and does not publish production. `deploy.yml` starts only after that workflow succeeds on `main`. The check result, the publish result, and the Cloudflare Pages outcome stay separate signals. If publish fails, the workflow names the stage that failed. `deploy-watch` independently verifies whether Cloudflare actually produced the expected deployment.
Deployment secret ownership and rotation notes live in [`docs/deployment-secrets.md`](docs/deployment-secrets.md).

### System SYMPHONY branch preview

The System SYMPHONY preview branch has an intentionally narrow deployment path. Pushing
`feat/system-symphony-h1-h8-preview` runs the complete static-site checks, then
publishes the repository root with Wrangler's non-production `--branch` flag
under the shorter Pages branch name `system-symphony-h1-h8`.
The expected stable alias is
`https://system-symphony-h1-h8.atlas-systems-44t.pages.dev`. The workflow also
records Wrangler's immutable deployment URL in the GitHub environment and job
summary.

The preview job uses the `pages-preview` GitHub environment and the existing
least-privilege `CF_PAGES_DEPLOY_TOKEN` and `CF_ACCOUNT_ID` secrets. It cannot
run for `main`, does not regenerate or commit the sitemap, does not purge the
production zone cache, does not refresh the corpus, and does not send a
production deployment notification. Pushing the named branch is therefore an
explicit preview-deployment action; local work does not publish anything.

The same branch now carries the H9 Ghost Circuit candidate: seeded arpeggio
direction and gating, a separate cyberpunk riff voice, five-phase arrangements,
visible phase and audition controls, a focus A/B mix, codec retry and stricter
resource bounds. Demo scene changes now wait for the next bar and move through a
four-second crossfade instead of swapping score state and arrangement at
different times. Production remains unchanged until the branch is explicitly
approved and merged.

The preview alias is not currently on the production `specular-sonify` and
`deploy-watch` Worker origin allowlists. Demo mode is the complete listening
surface on the branch preview; live mode deliberately remains stale/Unknown for
those feeds until a separate, exact-origin Worker change is reviewed and
approved. The preview workflow does not widen CORS or deploy those Workers.

### Governed interface previews

Pull requests from this repository that change governed public-interface paths
run `interface-preview.yml`. The workflow validates the exact pull-request head,
deploys only to an `interface-pr-<number>` Pages branch, and records deterministic
Chromium and Firefox screenshots, accessibility results, console errors,
semantic structure, overflow, and mobile-navigation clearance for 14 days.
Production remains unchanged until a separately approved merge and deployment.

Phase G adds a read-only repository surface declaration and exact-authority
validation without changing the rendered site. The scope and rollback boundary
are documented in
[`docs/PHASE-G-INTERFACE-CONFORMANCE.md`](docs/PHASE-G-INTERFACE-CONFORMANCE.md).

## Live data

The homepage stops claiming activity and starts showing it. The Live Signal section and GitHub Pulse feed read from real endpoints so the page reflects the estate instead of describing it from memory.

`github-pulse` holds the GitHub token server-side and exposes a cached read-only JSON shape for repository activity. `site-pulse` exposes Cloudflare Analytics in a browser-safe form. `deploy-watch` confirms the latest Cloudflare Pages deployment outcome. `atlas-api-public` exposes the versioned public surface for registry, health, search, stats, and badge data.

## Estate search

The site has one reusable search component in `static/js/estate-search/`.
The homepage widget, the persistent nav overlay, and the Lab corpus
panel all share `client.js` for endpoint failover and `render.js` for
result rows. Search stays literal: it renders ranked corpus hits with
repo, path, type, score, excerpt, and an "ask ramone about this" action.
Ramone remains the synthesis surface and still cites its sources.

Browser search tries the local corpus when previewing on localhost,
then `https://corpus.atlas-systems.uk/search`, then the edge proxy at
`https://api.atlas-systems.uk/v1/search`. Both production hosts are
already present in `_headers` `connect-src`. The full wiring notes live
in `docs/README-estate-search.md`.

Quick verification after changes:

1. Search the homepage widget for `kv write limits` and confirm ranked
   hits render with the Ramone bridge action.
2. Press Ctrl+K or Cmd+K, type `tunnel`, arrow through results, press
   Enter, then Esc and confirm focus returns to the trigger.
3. Click "ask ramone about this" and confirm `/lab/#ramone-card`
   pre-fills the composer without submitting.

## Evidence Console

`/systems/evidence/` is the public Change / Service / Estate console. It projects ADR-0013 delivery stages and ADR-0014 profile applicability for four Phase 2.3 archetypes: Static / Public Site, Runtime Worker, Library / Toolkit, and Article Publication. Change View also carries a separate, public-only Twin context layer for relationships that could be affected; it never turns impact context into lifecycle, health, deployment, or live evidence.

The Console does not invent estate-wide delivery, fleet health, or live-production state. Article Publication is inspectable in Change View because current public topology does not model published writing as an estate component.

Phase 2.5 enforces lifecycle chronology and expected deployed identity: endpoint, runtime, and live observations remain supporting evidence while the required identity is unknown, and stale availability is warning/unknown with explanatory text. Twin `generated_at` remains generation time, and Twin impact remains separate from health, delivery, failure, and live verification.

Architecture, profile mappings, and public-safe projection boundaries live in [`docs/EVIDENCE-CONSOLE.md`](docs/EVIDENCE-CONSOLE.md). Accepted lifecycle authority remains in `atlas-infra` [ADR-0013](https://github.com/AtlasReaper311/atlas-infra/blob/main/docs/adrs/ADR-0013-estate-wide-evidence-lifecycle.md) and [ADR-0014](https://github.com/AtlasReaper311/atlas-infra/blob/main/docs/adrs/ADR-0014-evidence-lifecycle-profiles.md).

## How it fits into Atlas Systems

This repo is the public surface of the estate. [`github-pulse`](https://github.com/AtlasReaper311/github-pulse), [`site-pulse`](https://github.com/AtlasReaper311/site-pulse), [`deploy-watch`](https://github.com/AtlasReaper311/deploy-watch), [`atlas-api-public`](https://github.com/AtlasReaper311/atlas-api-public), and [`atlas-corpus`](https://github.com/AtlasReaper311/atlas-corpus) all feed it; [`atlas-infra`](https://github.com/AtlasReaper311/atlas-infra) defines the deployment shape it runs through.

A portfolio becomes credible when the thing making the claim is wired to the system that proves it.

---

Part of [atlas-systems.uk](https://atlas-systems.uk)
