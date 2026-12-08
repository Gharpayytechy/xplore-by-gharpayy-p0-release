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

| Path | Responsibility |
| --- | --- |
| `src/routes` | Typed file-based route adapters, metadata and layout boundaries |
| `src/features/explore` | Customer pages, sourced catalogue, discovery rules and browser state |
| `src/features/stay-request` | Acquisition pages, preference forms, scenario wizard and request messages |
| `src/features/admin` | Training workspace schema, operations, reporting, pages and provider |
| `src/features/finance` | Training rates, quote validation, invoices, ledger, amounts and Finance UI |
| `src/components/ui` | Reusable Radix and shadcn primitives |
| `src/config`, `src/lib` | Public handoff configuration, date helpers and shared SSR support |
| `src/styles` | Ordered Tailwind, theme, feature and invoice print stylesheets |
| `src/assets`, `public` | Local imagery, provenance-related asset metadata and public files |
| `src/test` | Unit and integration regression suites |
| `docs` | Roadmap and historical release evidence |

## Future business API

The intended business backend is a separate Node.js, Express and TypeScript service backed by MongoDB. Integrate it through narrow request and response contracts. Keep local training records separate from production data. Real inventory and finance require server-side authorization, atomic reservation and ledger changes, and durable audit history. See [repository guidance](AGENTS.md) and the [roadmap](docs/roadmap.md).

The frontend is connected to [Lovable](https://lovable.dev/projects/a089512d-1ddf-43cd-a0a2-5bea92218334). Use the connected editor for Lovable-managed resources and preserve published Git history.
