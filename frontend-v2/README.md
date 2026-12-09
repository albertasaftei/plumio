# Solid 2 migration experiment

This is a **separate, incomplete migration target**, not the production frontend.
The existing [Solid 1 application](../frontend/) and all production deployment
commands are unchanged. Work stops at the representative editing checkpoint.

See [PROGRESS.md](./PROGRESS.md) for completed work, recorded validation, remaining
migration steps, and production release gates.

## Run safely

Requires Node >=22.12.0 and pnpm.

```sh
cd frontend-v2
pnpm install --frozen-lockfile
pnpm exec playwright install chromium
pnpm typecheck
pnpm test
pnpm test:e2e
```

Browser tests start the development server on `127.0.0.1:4212`, intercept every
API request, use in-memory fixture documents and fake authentication, and block
service workers. No backend, database, production documents, or existing browser
profile is used. A missing API fixture fails the test instead of reaching a backend.
The unit tests exercise optimistic rollback and rename reconciliation under
Solid 2 staged writes.

For manual use with a **disposable** backend:

```sh
VITE_API_URL=http://127.0.0.1:4299 pnpm dev
```

The backend must permit that local frontend origin. There is deliberately no
implicit proxy to the existing backend. Without an explicit API URL or the
Electron preload bridge, API requests target this experiment's origin and fail.
Do not point the experiment at production storage. The existing Electron
`window.__plumio__.backendUrl` contract still takes precedence.

## Build and inspect

```sh
pnpm build
pnpm preview
```

The Vite plugin owns the output layout: static client assets and its prerendered
document are under `dist/client`. The minimal Node SSR probe is a separate build
mode, not a restored production deployment:

```sh
pnpm build:ssr
HOST=127.0.0.1 PORT=4213 node dist/server/node.js
```

It serves assets from `dist/client` and the SSR handler from `dist/server`.
The two modes share `dist/`; stop preview/Node processes before rebuilding in a
different mode. Both remain isolated from the original frontend's `.output`.

To run the same browser suite against an already-running preview or SSR probe:

```sh
MIGRATION_BASE_URL=http://127.0.0.1:4213 pnpm test:e2e
```

The external server option **still intercepts all API requests**. It verifies
production rendering, hydration and client interactions, not real backend storage.

## What is ported

- Login/session handling, homepage/document tree, and catch-all document routes.
- Plain editing, lazy Milkdown editing, autosave, failed-save recovery, and
  unsaved-navigation protection.
- Signal-backed document mutations and a failed optimistic-favorite rollback.
- Representative Kobalte document-menu portals, Escape handling, and keyboard
  focus return.
- The editor's existing dependency closure, styles, dictionary assets, and
  Milkdown plugins. Copied supporting features are not all independently certified.
- Solid 2 package/JSX boundaries, split effects, lifecycle cleanup, root i18n
  async memo with English placeholder, context components, and class bindings.
- File-system routing, correct decoded route-parameter handling, and a
  minimal SSR/Node-serving target.

Public icons are reused from the original frontend's `public/`; this sibling
target is not a standalone distributable. Its copied application code is a
temporary port and must not become a second independently maintained product.

Unported URLs show an explicit experiment-only fallback. Existing navigation to
settings, registration, search, archive and other routes does not imply those
screens have been migrated.

## Evidence checkpoint

- Existing Solid 1 web and desktop frontend production builds passed.
- Original frontend exploratory type-check failed with 76 diagnostics:
  72 dependency-declaration diagnostics and four application diagnostics. The
  original project was not changed to hide or repair them.
- Four initial original-frontend browser scenarios passed: login/plain autosave,
  Milkdown remount, failed-save/navigation protection, and encoded filenames.
  The original custom document popover did not restore the asserted keyboard
  focus. The experiment uses a native Kobalte trigger and explicit Escape focus.
- The experiment type-checks and its two staged-write unit tests pass.
- Eight development browser scenarios pass without uncaught errors or Solid
  migration diagnostics, adding client navigation, desktop backend-URL selection,
  failed optimistic-favorite rollback, and document-menu focus behavior.
- Client and SSR builds pass. All eight browser scenarios also pass against the
  production client preview and Node SSR probe, including initial hydration and
  document-menu portals.
- Runtime testing exposed and fixed effect-phase untracked reads, reactive writes
  during Mermaid cleanup, editor initialization/cleanup ownership, stale theme
  initialization, externalized Atlaskit directory imports in Node SSR, and a
  duplicate SSR editor caused by rendering before its first document load.

The browser intentionally logs the simulated failed-save/favorite errors.
Existing large editor/diagram chunks and a ProseMirror `white-space` warning
remain; neither is proof of a new migration regression. Visual detector findings
in the copied styling are not redesigned as part of this runtime migration.
Desktop and 390px-wide editor screenshots were compared with the original
frontend. The fixed sidebar leaves the narrow-screen editor unusably cramped in
both versions; this is a reproduced baseline limitation, not mobile-readiness
evidence. The detector reported two warnings and three advisories in preserved
styling.

## Not ready for cutover

**GO for continued isolated migration; NO-GO for production replacement.**

Still required after reviewing this checkpoint:

- Real disposable-backend integration and persistence tests, plus broader
  drag/drop, attachment, locale-switching, and failure/race coverage.
- Remaining routes, settings, and complete client parity.
- Packaged Electron smoke tests across supported platforms.
- Full web SSR/head/status/error parity and the API proxy, including multipart
  forwarding and runtime backend-port behavior.
- Service worker registration, updates, scope/header rules, caches and offline
  reopening. This target intentionally registers no service worker.
- Actual Docker and demo-host integration, followed by authorized deployment
  validation and a rollback plan.

Do not invoke the [publishing script](../scripts/push-docker-image.sh), push
`latest`, deploy the demo, or replace Electron packaging based on these results.

## References

- [Solid 1 to Solid 2](https://docs.solidjs.com/migration/from-solid-1/)
- [Extracting SolidStart 1](https://docs.solidjs.com/migration/from-solid-start/#start-from-solidstart-1)
- [Solid Router migration](https://docs.solidjs.com/migration/from-solid-router/)
- [Preserving fetching behavior](https://docs.solidjs.com/migration/data-fetching-from-solid-1/)
