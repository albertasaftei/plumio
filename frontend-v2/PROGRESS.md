# Solid 2 migration progress

Last updated: 2026-12-09.

## Current status

**Experimental editing checkpoint complete. Not ready for production cutover.**

The Solid 2 target is separate from the original frontend. Production deployment
and desktop packaging still use Solid 1. See [README.md](./README.md) for setup,
commands, safety constraints, and migration references.

Checked items below mean verified within their stated scope, not full feature
or delivery-mode parity. Update this file with each completed migration step;
record the check and result before marking an item done.

## 1. Feasibility and baseline - complete

- [x] Review the core, SolidStart extraction, router, and data-fetching guides.
- [x] Assess dependencies, reactive APIs, editor integration, and delivery modes.
- [x] Establish a separate experimental branch and sibling frontend target.
- [x] Preserve original frontend sources and production deployment wiring.
- [x] Build the original web and desktop frontends.
- [x] Record original type-check failures separately: 76 diagnostics, including
  72 dependency-declaration and four application diagnostics.
- [x] Compare original editing workflows and classify the existing popover
  focus-restoration failure.

## 2. Solid 2 foundation - complete for the experiment

- [x] Configure compatible Solid 2 runtime, renderer, compiler, Router, Kobalte,
  i18n, Vite, TypeScript, and UnoCSS dependencies.
- [x] Add independent client and minimal SSR/Node build modes.
- [x] Migrate renderer/JSX imports, class bindings, and context syntax.
- [x] Convert effects and lifecycle ownership for the ported workflow.
- [x] Adapt i18n dictionary loading and staged theme initialization.
- [x] Preserve file-system route organization and decoded parameter handling.
- [x] Preserve Electron preload backend-URL precedence.
- [x] Add isolated API fixtures, browser diagnostics checks, and unit tests.

This target still reuses public assets from the original frontend. A passing
minimal SSR probe does not establish full web SSR or production-host parity.

## 3. Representative editing workflow - complete

- [x] Login/session handling, homepage, and document tree.
- [x] Open documents through catch-all routes.
- [x] Plain editing and autosave with exact saved API content.
- [x] Lazy Milkdown editing, unmount/remount, and saved-content retention.
- [x] Failed-save state, cancelled navigation, and successful retry.
- [x] Encoded filenames, including Unicode, percent signs, and literal `%20`.
- [x] Client navigation between documents on the same route.
- [x] Failed optimistic-favorite mutation rolls back.
- [x] Document popover opens through a portal, closes on Escape, and returns focus.
- [x] Resolve runtime issues in effect tracking, Mermaid disposal, editor
  initialization/cleanup ownership, and Node SSR imports.
- [x] Resolve duplicate initial editor rendering during SSR hydration.

Supporting components and editor plugins were copied as dependencies of this
workflow; their presence does not mean every interaction has been validated.

## 4. Recorded validation

These are results from the experimental checkpoint, not automatically refreshed
test statuses.

| Check | Last recorded result |
| --- | --- |
| Original web production build | Passed |
| Original desktop frontend production build | Passed; not packaged Electron |
| Solid 2 type-check | Passed |
| Staged-write unit tests | 2 passed |
| Development browser workflow suite | 8 passed |
| Client production build | Passed |
| Production client browser workflow suite | 8 passed |
| SSR/Node production build and HTTP response | Passed |
| Production SSR browser workflow suite | 8 passed |
| Captured Solid diagnostics / uncaught browser errors | None in passing suites |
| Desktop visual comparison | Existing appearance preserved |
| 390px-wide visual comparison | Existing cramped layout reproduced in both versions |

All automated browser scenarios intercept API requests and block service workers.
They do **not** establish real-backend persistence, packaged desktop behavior, or
offline support. The eight scenarios are the same suite exercised in three
environments, not 24 distinct scenarios.

## 5. Real-backend integration - next

- [ ] Verify login/session validation against a disposable backend.
- [ ] Verify document creation, editing, save, reload, and persistence after a
  backend restart.
- [ ] Verify organization boundaries and authorization failures.
- [ ] Verify rename/move/delete/archive/favorite operations and rollback behavior.
- [ ] Verify rapid navigation, overlapping saves, slow responses, and failures.
- [ ] Verify uploads, attachments, downloads, and drag/drop.
- [ ] Record repeatable integration-test evidence.

Manual local testing can target port 3001 through `VITE_API_URL`; the backend must
allow the exact frontend origin through `ALLOWED_ORIGINS`. Backend reachability
or environment configuration alone does not complete these checks. Use disposable
data: manual operations perform real writes.

## 6. Complete client and desktop parity - pending

- [ ] Inventory remaining original routes and track each port and validation.
- [ ] Port settings, search, archive/trash, and remaining account/public routes.
- [ ] Complete remaining organization and document-management screens.
- [ ] Validate locale switching, theme persistence, and editor preferences.
- [ ] Validate import/export, diagrams, and remaining editor plugins.
- [ ] Verify client deep links and out-of-scope fallback removal.
- [ ] Resolve the shared-public-assets dependency for the chosen packaging layout.
- [ ] Verify Electron packaging, preload behavior, and deep links on supported
  platforms.

## 7. Web SSR, PWA, and deployment parity - pending

- [ ] Verify SSR content, head metadata, status codes, errors, and hydration.
- [ ] Restore the API proxy, including authentication headers, multipart uploads,
  error propagation, and runtime backend-port behavior.
- [ ] Restore service worker registration, scope, and required headers.
- [ ] Verify cache updates, offline reopening, and reconnect behavior.
- [ ] Verify actual Docker build/startup and runtime configuration.
- [ ] Verify demo-host build, routing, and environment configuration.
- [ ] Validate an isolated staging deployment with disposable data.

## 8. Production release gate - blocked by unfinished parity

- [ ] Complete required client, desktop, web, and PWA parity checks above.
- [ ] Rerun focused tests and production builds on the release candidate.
- [ ] Record remaining regressions and explicitly accept or resolve them.
- [ ] Verify a rollback to the original Solid 1 deployment.
- [ ] Review staging evidence and obtain explicit production deployment approval.
- [ ] Perform the authorized cutover and post-deployment smoke tests.

Do not replace production, publish `latest`, or switch desktop packaging based
only on the experimental checkpoint.

## Known limitations and observations

- Settings, registration, search, archive, and other unported URLs currently show
  an experiment-only fallback.
- There is no implicit backend API proxy or service worker in this target yet.
- Narrow-screen layout is unusably cramped in both original and migrated
  frontends; mobile readiness is not established.
- Large editor/diagram chunks, ineffective dynamic-import warnings, and a
  ProseMirror `white-space` warning remain.
- The visual detector reported two warnings and three advisories in preserved
  styling; no visual redesign was included.
- Simulated failed-save/favorite tests intentionally log errors.
- Successful local backend configuration has not yet been recorded as a verified
  end-to-end integration result.

## Subsequent progress log

Append an entry after each meaningful step using this structure:

```text
Date:
Scope completed:
Validation performed and result:
Remaining limitations or blockers:
```
