# Code Standards

How to work out what a request requires, and how to write code that fits this repository.

## Understanding the Requirements

### Sources of truth

| Question | Where to look |
| --- | --- |
| What should change? | The user's request and the assigned file in `context/feature-specs/` |
| What is the product, and what is out of scope? | `context/project-overview.md` |
| Which boundaries and invariants must hold? | `context/architecture-context.md` |
| How is work scoped and sequenced? | `context/ai-workflow-rules.md` |
| How must code be written? | This file |
| How must it look? | `context/ui-context.md` and `src/styles.scss` |
| What is done, pending, or undecided? | `context/progress-tracker.md` |
| What does the app do today? | Source and tests, then `README.md` and `docs/` |

### Before writing code

1. Read the assigned feature spec in full, then the context files in the table above.
2. Extract from the spec:
   - **Outcome:** what a user or developer can do or see afterwards.
   - **Acceptance criteria:** the observable checks that prove it works.
   - **Affected surfaces:** screens, API endpoints, core modules, scripts, stored data, providers.
   - **Constraints and exclusions:** what must stay unchanged.
3. Locate the affected code (see File Organization) and trace the flow from its entry point to its
   outer boundary. Read the neighbouring tests and the matching decision log in `docs/`.
4. Check the plan against the invariants in `architecture-context.md`.
5. List the files to change and how each acceptance criterion will be verified.

### When requirements are unclear

- An empty spec defines no work. A filename or title alone is not a requirement.
- If a spec is empty, incomplete, contradictory, or conflicts with an invariant, add the question
  to Open Questions in `progress-tracker.md` and ask the user before implementing that part.
- An empty section in a context file means no rule has been written for it. Follow the pattern in
  the surrounding code; do not invent a rule or a product behaviour.
- If documentation and code disagree about current behaviour, report the mismatch.

## General

- Keep modules small and single-purpose.
- Fix root causes. Do not layer workarounds.
- Do not mix unrelated concerns in one component or route.
- Respect the system boundaries defined in `architecture-context.md`.
- Make the smallest cohesive change that meets the spec. No unrequested features or refactors.
- Reuse existing helpers, types, and components before adding new ones.
- Do not add a dependency unless the spec requires it; state why when you do.
- Follow `.prettierrc` and `.editorconfig`: 2 spaces, single quotes, 100-column lines.

## TypeScript

- Strict mode is on, including `noImplicitReturns` and `noPropertyAccessFromIndexSignature`
  (read index-signature keys as `record['key']`). Do not loosen compiler options.
- Treat external data (HTTP bodies, provider responses, `localStorage`, files) as `unknown` and
  validate it before use. Do not use `any` or a bare cast in place of validation.
- Model data with `readonly` properties and `readonly` arrays.
- Derive union types and their validators from shared constant lists, as
  `src/app/core/routing/types.ts` does. Do not duplicate the allowed values.
- Use `import type` for type-only imports.
- Name constants for limits, timeouts, and default models instead of repeating literals.
- Use the subsystem's typed error classes. Do not swallow errors or replace a fail-closed path with
  a permissive fallback.

## Node

- Node 20.19 or later (`.nvmrc` pins the development version). Scripts run through `tsx`.
- Server and script entry points live in `scripts/`; reusable logic lives in `src/app/core/`.
- Inject provider clients and `fetch` through constructor configuration so tests can replace them.
- Give every outbound provider request a timeout.
- Read configuration from environment variables and fail with a clear message when a required one
  is missing. Add any new variable to `.env.example` with a placeholder value.
- Never read secrets into browser code, print them, or commit `.env`.

## Angular

- Angular 21 standalone components. No NgModules.
- Every component uses `ChangeDetectionStrategy.OnPush`. The app is zoneless, so drive the view
  with signals.
- Use `signal`, `computed`, `input()`, `output()`, `viewChild()`, and `inject()`.
- Use built-in template control flow (`@if`, `@for`), not `*ngIf` or `*ngFor`.
- Put each component's template and styles in separate `.html` and `.scss` files.
- Shared state belongs in a store in `core/services/`; HTTP calls belong in an API client.
- Routes are lazy-loaded from `app.routes.ts` and need a `title`.

### Styling and accessibility

- Use the CSS custom properties in `src/styles.scss` for colour, type, tap-target, and safe-area
  values. Do not add a UI framework.
- Layouts are mobile-first and must work from 320px wide without horizontal overflow.
- Keep semantic elements, labelled controls, keyboard operation, visible focus, focus management in
  panels, and reduced-motion support.
- Component styles must stay within the budgets in `angular.json` (warning 8kB, error 12kB).

## API Routes

All routes are handled in `scripts/chat-api.ts`: `GET /api/health`, `POST /api/chat`, and
`POST /api/schedule`.

- A new or changed `POST` route must keep the origin check, JSON content-type check, body size and
  concurrency limits, and security headers.
- Validate and bound every request field on the server before any provider call.
- Keep request and response types in `src/app/core/models/`, and update the server validator, the
  browser validator in `chat-api.client.ts`, and their tests together.
- Return safe error messages. Never return raw provider errors or stack traces.
- Wrap new pipeline stages with the helpers in `src/app/core/observability/`, keeping attendee
  details, credentials, and user content out of safe trace fields and logs.

## Data and Storage

- There is no application database. See the storage model in `architecture-context.md`.
- `localStorage` keys are versioned. If a stored shape changes incompatibly, migrate or bump the
  version, and handle corrupt stored data.
- Do not edit `data/generated/` by hand. It is produced by `npm run ingest:meditations`.
- Do not change the source manifest, chunking configuration, embedding model, or namespace unless
  the spec requires it.

## File Organization

| Path | Contents |
| --- | --- |
| `src/app/app.*` | Application shell, navigation, routes, configuration |
| `src/app/features/<name>/` | One folder per routed screen |
| `src/app/shared/<name>/` | Reusable UI components |
| `src/app/core/models/` | Types shared by the browser and the API |
| `src/app/core/services/` | Angular stores and API client |
| `src/app/core/<domain>/` | `chat`, `routing`, `scheduling`, `pinecone`, `chunking`, `ingestion`, `observability` |
| `scripts/` | Local API and command-line workflows |
| `e2e/` | Playwright browser tests |
| `data/` | Corpus sources and generated artifacts |
| `docs/` | Architecture and decision logs |
| `context/` | Agent context files and feature specs |

- Domain modules in `core/` (everything except `services/`) must not import Angular.
- Export a domain module's public API through its `index.ts`.
- Use kebab-case filenames and keep `*.spec.ts` next to the code it tests.

## Testing and Verification

- Add or update tests for every behaviour change, including failure paths.
- Unit tests use fakes for OpenAI, Pinecone, Cal.com, and LangSmith. They must not call live
  services.

| When | Command |
| --- | --- |
| Any code change | `npm test -- --watch=false` and `npm run build` |
| Scripts or server-side code | `npx tsc -p tsconfig.tools.json` |
| LangSmith adapter | `npm run test:server` |
| Layout or responsive behaviour | `npm run test:responsive` (needs Google Chrome) |
| Formatting | `npx prettier --check "src/**/*.{ts,html,scss}" "scripts/**/*.ts" "e2e/**/*.ts"` |

- `npm run routing:test` and the `pinecone:*` commands use real credentials and may incur cost.
  `npm run pinecone:upsert` writes to the remote index. Ask the user before running any of them;
  `npm run pinecone:upsert -- --dry-run` is local only.
- Never create a real Cal.com booking as a test.

## Definition of Done

1. Every acceptance criterion in the spec is met and was checked.
2. The relevant commands above pass. Report any failure or skipped check.
3. Invariants in `architecture-context.md` still hold.
4. Affected context files, `README.md`, and `docs/` decision logs are updated.
5. `progress-tracker.md` records what was completed and what remains open.
