# Xplore by Gharpayy

Xplore helps people discover furnished extended stays in Bengaluru. Customers can browse a sourced catalogue, compare and save properties, keep local plans, and prepare a stay enquiry. Date-level availability and exact quotes require confirmation. The stay-request landing and four Stay Here campaigns provide requirement-first enquiry flows through WhatsApp.

The operations and finance console is a local training workspace for enquiries, inventory, quotations, reservations and invoices. Use synthetic records. The customer profile, saved plans and training workspace use separate versioned browser storage. The app has no production API, database, online authentication or payment processing.

## Development

The frontend uses TypeScript, React, TanStack Start and Router, Vite, Tailwind CSS, and Vitest. Install the existing dependencies with the npm lockfile for local development.

```sh
npm ci
npm run dev -- --port 8080
```

Open http://localhost:8080/. Run verification with:

```sh
./node_modules/.bin/tsc --noEmit
npm run lint
npm test -- --maxWorkers=2
npm run build
```

The production build uses the Lovable Vite preset, TanStack Start SSR and Nitro’s Cloudflare target. `src/server.ts` and `src/start.ts` configure rendering and middleware. The TanStack plugin owns `src/routeTree.gen.ts`.

## Production preview

Use an existing Wrangler 4 installation with support for the compatibility date in Nitro’s generated Worker configuration. The preview script uses Wrangler from the local npm toolchain or your PATH. Install Wrangler separately if it is unavailable.

```sh
npm run build
npm run preview
```

Wrangler runs the built Worker and serves its static assets locally using `.output/server/wrangler.json`.

## Repository layout

| Path                        | Responsibility                                                             |
| --------------------------- | -------------------------------------------------------------------------- |
| `src/routes`                | Typed file-based route adapters, metadata and layout boundaries            |
| `src/features/explore`      | Customer pages, sourced catalogue, discovery rules and browser state       |
| `src/features/stay-request` | Acquisition pages, preference forms, scenario wizard and request messages  |
| `src/features/admin`        | Training workspace schema, operations, reporting, pages and provider       |
| `src/features/finance`      | Training rates, quote validation, invoices, ledger, amounts and Finance UI |
| `src/components/ui`         | Reusable Radix and shadcn primitives                                       |
| `src/config`, `src/lib`     | Public handoff configuration, date helpers and shared SSR support          |
| `src/styles`                | Ordered Tailwind, theme, feature and invoice print stylesheets             |
| `src/assets`, `public`      | Local imagery, provenance-related asset metadata and public files          |
| `src/test`                  | Unit and integration regression suites                                     |
| `server/`                   | Separate Express and TypeScript API foundation                             |
| `docs`                      | Roadmap and historical release evidence                                    |

## Backend development

The backend package requires Node.js 24 or newer and npm. From the repository root:

```sh
cd server
npm ci
npm run dev
```

The development server defaults to `http://127.0.0.1:4000`. `GET /api/v1/health` reports API liveness and includes a request ID. The optional `server/.env` can override `HOST` (bind IP), `PORT`, and `CORS_ALLOWED_ORIGINS`. The default allowed frontend origin is `http://localhost:8080`. Use comma-separated HTTP(S) origins without paths or trailing slashes. An empty list disables cross-origin access. See [the environment example](server/.env.example).

From `server/`, use `npm run type-check` and `npm test` to verify the API. Use `npm run build` followed by `npm start` to run the compiled server. JSON request bodies are limited to 100 KiB.

Set both `MONGODB_URI` and `MONGODB_DB_NAME` in the local `server/.env` when development Atlas configuration is available. `GET /api/v1/health/ready` returns HTTP 200 after a successful database probe and HTTP 503 when the database is unconfigured or unavailable. Liveness remains available separately. Restart the API after updating database configuration or correcting an initial connection failure.

The server validates the [canonical schema manifest](docs/database/schema-manifest.json) before listening. Keep that file at its repository path when packaging the server. The current baseline authorizes neither schema registration nor provisioning. Follow [database governance](docs/database/DATABASE_RULES.md).

The frontend is connected to [Lovable](https://lovable.dev/projects/a089512d-1ddf-43cd-a0a2-5bea92218334). Use the connected editor for Lovable-managed resources and preserve published Git history.
