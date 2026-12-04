# Architecture Context

## Purpose and requirement sources

This repository is an existing, working application. Use this file to understand its boundaries and
invariants; do not treat it as a blank-project blueprint.

Before implementing a request, establish both the requested change and current behavior:

1. Read [`project-overview.md`](project-overview.md) for product goals, user flows, scope, and
   repository orientation.
2. Read [`ai-workflow-rules.md`](ai-workflow-rules.md) for the spec-driven workflow and how to
   handle missing requirements.
3. Read the relevant file(s) in [`feature-specs/`](feature-specs/) and identify explicit
   acceptance criteria. A spec's filename is not a requirement: for example,
   `00-change-app-name.md` does not authorize an app rename unless its contents define that work.
   If a relevant spec is empty, incomplete, or contradictory, record the open question in
   [`progress-tracker.md`](progress-tracker.md) and get clarification before making product
   decisions.
4. Read [`code-standards.md`](code-standards.md), [`ui-context.md`](ui-context.md), and
   [`progress-tracker.md`](progress-tracker.md) for implementation conventions, visual guidance,
   and current status.
5. Inspect the affected source, tests, [`README.md`](../README.md), and the applicable architecture
   or decision documents in [`docs/`](../docs/). The source and tests establish what currently
   works; the spec establishes what this request changes.

Follow documented architecture and safety contracts unless the user or a complete feature spec
explicitly changes them. Keep changes within the requested feature and its necessary dependencies.
Do not turn prototype UI, sample content, or a proposed future direction into an unstated product
requirement.

## Stack

| Layer | Technology | Role |
| --- | --- | --- |
| Browser application | Angular 21, standalone components, strict TypeScript, SCSS | Mobile-first Journal, Reflections, Library, and Profile experience |
| Client state and navigation | Angular signals, lazy-loaded routes, Angular HTTP client | Conversation/preferences state and same-origin API requests |
| Local API and scripts | Node.js (20.19+), TypeScript via `tsx` | Loopback chat API, corpus tooling, retrieval and routing checks |
| AI and data providers | OpenAI, Pinecone, Cal.com; optional LangSmith tracing | Server-side classification, moderation, embeddings, retrieval, grounded answers, confirmed bookings, and opt-in tracing |
| Tests and build | Angular CLI, Vitest, Playwright | Unit tests, production build, and responsive browser tests |

Use the existing project commands and patterns in `package.json`. `npm start` starts the local API
and Angular development server; Angular proxies `/api` to the API. The API is development
infrastructure, not a production service.

## System boundaries

### Browser application

- `src/app/app.*` owns the shell; `src/app/app.routes.ts` defines the lazy-loaded feature routes.
- `src/app/features/` contains the four route-level screens.
- `src/app/shared/` contains reusable UI components.
- `src/app/core/services/` contains Angular-facing API and state services.
- Only the Journal currently calls the AI backend. Inspect each feature before assuming that its
  state is persisted or server-backed.
- The browser sends requests to same-origin `/api/chat` and `/api/schedule`. Treat API data as
  untrusted and preserve the existing runtime validation and error behavior.

### Local API and shared core

- `scripts/chat-api.ts` owns the HTTP boundary and composes routing, retrieval, answer generation,
  scheduling, and observability.
- The API binds only to loopback (`127.0.0.1` or `localhost`); `proxy.conf.json` forwards `/api` to
  its local port.
- `src/app/core/` contains the domain modules. Several modules are intentionally framework-light
  and reused by the Node API and scripts; keep them independent of Angular UI APIs.
- Provider credentials and provider calls belong in the Node process, never in browser code or
  Angular-delivered configuration.

### Offline corpus pipeline and runtime retrieval

The offline pipeline reads the fixed source manifest, ingests George Long Wikisource pages, creates
canonical parent sections and searchable child chunks, then validates and uploads records to
Pinecone. The runtime pipeline uses that index; it does not regenerate or administer the corpus.

- Ingestion and parsing: `src/app/core/ingestion/`, `scripts/ingest-meditations.ts`
- Parent-aware chunking: `src/app/core/chunking/`
- Embeddings, Pinecone records, and clients: `src/app/core/pinecone/`, `scripts/pinecone.ts`
- Runtime orchestration and grounded answers: `src/app/core/chat/`
- Routing and safety: `src/app/core/routing/`
- Scheduling and Cal.com: `src/app/core/scheduling/`
- Detailed contracts and decisions: [`docs/system-architecture.md`](../docs/system-architecture.md)
  and the subsystem decision logs linked at its end

Do not replace an existing subsystem or move work across these boundaries merely for convenience.
Trace the relevant request from its UI entry point through its service/API boundary and tests before
changing it.

## Storage model

- There is no application database or server-side conversation store. Do not introduce one unless
  the request explicitly requires it and resolves the architecture consequences.
- `ChatStore` persists conversation messages in browser `localStorage` under
  `meditations.conversation.v3`. Attendee name and email are not persisted.
- `PreferencesStore` persists display preferences in browser `localStorage` under
  `meditations.preferences.v1`.
- Pending scheduling proposals are held in the local API process for a limited time; they are not
  durable across API restarts.
- Reflections currently keeps its entry in component memory. Library content and several profile
  or Journal display values are prototype/static UI, not database-backed product data.
- The generated parent/child JSONL files under `data/generated/` are local corpus artifacts;
  Pinecone is the runtime vector index. Neither implies a user/account database.

When changing persisted browser state, preserve compatibility with existing stored data or define
and test an intentional migration/reset. Do not silently persist sensitive form data or broaden
retention.

## Authentication and collaboration model

The current local API has no user authentication, accounts, authorization, collaboration, or
cross-device synchronization. It is intentionally loopback-only development infrastructure.
Do not add production deployment assumptions, user identity, shared workspaces, or server-side
conversation persistence without an explicit spec.

The separate scheduling confirmation is a consent boundary: preparing a proposal is not permission
to create a booking. Keep user confirmation explicit and tied to the details shown in the UI.

## Feature investigation guide

For each request, map the relevant files and current behavior before editing:

1. Find the route/component or script that starts the flow.
2. Follow state and data through its service, API contract, core module, and external boundary as
   applicable.
3. Read nearby tests and decision docs to identify edge cases and contracts.
4. Implement the smallest cohesive change; update directly related docs and progress status.
5. Run the focused tests and build checks that cover the changed boundary.

For a product-name or branding request, distinguish visible copy from technical identifiers. Inspect
the HTML document title and description, Angular route titles, visible shell text, README, package
name, Angular project name, asset references, and tests. Change only the surfaces included by the
spec; do not blindly replace every occurrence of “Meditations” or rename internal identifiers
without an explicit requirement.

## Invariants

- **Routing before retrieval:** only `IN_SCOPE` messages may reach query embedding, Pinecone, or
  grounded-answer generation. Safety, out-of-scope, reframe, clarification, and scheduling routes
  do not retrieve passages.
- **Grounded answers:** supported answers cite retrieved canonical sections. Displayed quotations
  must be exact retrieved child text validated against its canonical parent; unsupported answers
  abstain without citations.
- **Safety:** preserve deterministic safety priority, follow-up state, and fail-closed behavior.
  Do not weaken safety handling or route around it as part of unrelated work.
- **Scheduling consent:** proposals are editable and do not book. Only an explicit confirmation of
  the displayed details may call Cal.com, through the separate confirmation path.
- **Privacy and secrets:** provider keys stay server-side; API errors and logs must not expose
  credentials, attendee identity, or unnecessary user content. LangSmith content capture is
  optional and intended only for synthetic development content.
- **Local-only boundary:** keep the API loopback-only unless an explicit architecture change is
  requested and fully specified.
- **Type and UI contracts:** preserve strict TypeScript/API validation, accessible responsive UI,
  and existing error states when changing behavior.
- **Scope:** do not add accounts, a database, general-purpose assistant behavior, or backend
  persistence for prototype screens unless the relevant spec explicitly calls for it.

For detailed routing outcomes, API limits, citation validation, privacy controls, and testing
contracts, consult [`docs/system-architecture.md`](../docs/system-architecture.md) and its linked
decision documents rather than duplicating their full specifications here.
