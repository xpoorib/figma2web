# Figma2Web

An **early prototype**, not a production-ready converter. It imports a versioned Figma plugin ZIP or, experimentally, a Figma Design URL, lets you choose frame-to-page mappings, and generates a static HTML/CSS/JS ZIP. No frontend framework is required in the generated project. Conversion fidelity is limited; see below before relying on an export.

## Current status

- **Implemented:** React/Vite interface; Express API; SQLite project and conversion metadata; plugin ZIP import; page selection, titles, routes and homepage selection; basic deterministic HTML/CSS generation; ZIP download; sandboxed page preview; reports; project rename/delete; light/dark theme.
- **Partial:** The Figma plugin traverses nodes, image fills and exports vector SVGs but has not been run in Figma. Basic Figma REST import uses a server-side personal access token, but has not been tested against Figma; it does not download assets. Layout, responsive output, schema validation, component detection, asset handling, and generated-site validation are baseline implementations, not fidelity guarantees. AI naming suggestions are optional and experimental. Previous conversions' reports are stored but only the latest ZIP is retained.
- **Not implemented:** secure OAuth (deliberately disabled), responsive frame pairing in output, visual comparison/refinement, font extraction, interactions, advanced Figma features, retry of prior configurations, comprehensive HTML/accessibility/responsiveness validation, configurable export limits/cleanup/breakpoints, and browser end-to-end/Windows/Figma testing. The plugin supports all pages, current page or selected frames, not arbitrary page selection.

A successful report means the prototype's limited checks passed, **not** that the design is pixel-perfect, accessible, complete, or suitable for production. Inspect every output and its warnings.

## Security and deployment

This is a **single-user local development prototype** without application authentication or multi-user isolation. Do not deploy it on a public network or put real secrets into a publicly accessible preview. Network-bound dev servers and generated files must be protected by your own access controls. The Figma OAuth endpoints return a clear error until secure state verification is implemented. Personal access tokens are environment variables and must never be committed. API requests use same-origin checks, upload limits and ZIP path checks, but these protections have not undergone a security audit. Preview uses iframe and CSP sandboxing; do not treat it as a complete hostile-content security boundary. Do not use untrusted exports on a machine containing sensitive data.

## Requirements and setup (Windows 11 / macOS / Linux)

- Node.js **22.13 or newer** (Node's experimental built-in SQLite is used; no native build tools or Docker required).
- npm bundled with Node. No Python required.

From a terminal in the repository:

```sh
npm install
npm run build
npm run test
npm run dev
```

Open `http://localhost:5173`. The Vite server proxies `/api` to the Express server on port 4000. Database initialization is automatic; data is stored in `apps/server/data` and generated files in `apps/server/storage` by default (both git-ignored). `npm run dev:server` and `npm run dev:web` start the servers separately after `npm run build:packages`. `npm run start` starts the built backend; it does not serve the built frontend.

For settings, copy `.env.example` to `.env` at the repository root before starting. Never commit `.env`. The backend loads this file at startup. Restart it after changes. The UI theme setting is saved in SQLite; other suggested settings in the original specification are not yet applied. The default 100 MB compressed upload and 200 MB uncompressed ZIP limits are fixed in code, not configurable through the UI.

## Plugin installation and workflow

1. Run `npm run build`. In Figma Desktop, use **Plugins → Development → Import plugin from manifest…** and select `figma-plugin/manifest.json`.
2. Open or import your `.fig` document **inside Figma**. Raw `.fig` files cannot reliably be parsed by this app. Run the Figma2Web Export plugin, choose entire document, current page, or selected frames, then export and download the ZIP.
3. In Figma2Web, choose **New Conversion → Upload Figma export**, select the ZIP, review the suggested frames, select pages, choose unique `.html` routes and one `/` homepage, then generate.
4. Review the report and warnings, preview the pages, and download the ZIP. Extract it and open `index.html` or serve it with a static web server.

The plugin and export format are experimental; test with a non-sensitive file first. Image and vector export, complex documents, fonts, and design fidelity have not been verified in Figma.

## Figma URL import (experimental)

Official OAuth is **not available** in this prototype. For local-only experiments you may set `FIGMA_ACCESS_TOKEN` in `.env` to a Figma personal access token with permission to read the file. The token is sent only to the Figma REST API from the backend. Import expects a Figma file/design URL. Do not expose this server or its storage. The REST adapter currently imports basic document structure only: image fills and vector assets are not downloaded, `node-id` is not applied, and rate limits and permissions need further testing. No live-credential integration test has been run.

## Architecture

- `apps/web`: React/TypeScript UI, Vite dev proxy.
- `apps/server`: Express API, Node SQLite storage and local filesystem exports.
- `packages/design-schema`: versioned canonical types and basic runtime validation.
- `packages/conversion-engine`: Figma REST adapter, plugin importer, analyzer, generator and basic checks.
- `figma-plugin`: Figma plugin source and esbuild output; `manifest.json` points to built files.
- `tests`: Vitest unit and API integration tests with a synthetic fixture.

See [format and limitations](docs/architecture.md). `npm run build` compiles all workspaces and builds the plugin. `npm test` runs the Vitest suite. Tests include a real local API flow using a generated fixture, but do not replace Playwright, Figma integration, security, fidelity, or Windows testing.

## Troubleshooting

- **Port already in use:** stop the conflicting process or change `PORT` and update the Vite proxy in `apps/web/vite.config.ts`.
- **Invalid ZIP:** upload a plugin export with root-level `manifest.json` and `design.json`. A raw `.fig` is not supported.
- **Figma permissions/rate limits:** verify the token can read the file; see the API response. Image retrieval and OAuth are not complete.
- **Missing assets or incorrect layouts:** inspect the report; the generator currently supports only a subset of Figma features and may require manual fixes.
- **Node SQLite warning:** `node:sqlite` is experimental in Node 22; use the stated Node version or newer.

## Roadmap

Secure OAuth and authentication; robust schema and ZIP/asset validation; complete plugin extraction and Figma API assets; per-conversion artifacts; responsive frame mapping; higher-fidelity layout/typography; full report validation; isolated multi-page preview; real screenshot comparison; Playwright and Figma/Windows tests; security review.
