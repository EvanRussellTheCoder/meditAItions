# LangSmith / LangChain current-state audit

- **Audit date:** 2026-12-09
- **Revision:** `c4054dd` on branch `development` (HEAD committed 2026-12-06). The working tree had one untracked path, `context/feature-specs/improvements/`. It was not reviewed.
- **Spec:** `context/feature-specs/issues/priority/high/langsmith-current-state-audit.spec.md`
- **Mode:** read-only, static analysis. No LangSmith access was available in this session, so runtime verification was not completed.

Evidence labels follow the spec: **Code verified**, **Runtime verified**, **Missing**, **Unknown / blocked**, **Not applicable**.

---

## 1. Executive summary

**LangChain is not used.** There is no `langchain`, `@langchain/*` or `langgraph` dependency, import or lockfile entry. The only LangChain-family package is the standalone `langsmith` SDK. Every model call is a hand-written `fetch` to the OpenAI REST API. There is no OpenAI SDK either.

| Question | Answer | Status |
|---|---|---|
| LangSmith **installed**? | Yes. `langsmith` is declared as `^0.10.11` and resolved as 0.10.11 in `package-lock.json` and `node_modules`. It is a direct dependency. | Code verified |
| LangSmith **configured**? | Yes, in the local `.env`. `LANGSMITH_TRACING` is `true`, and the API key, project and endpoint are defined (values not inspected or recorded). `MEDITATIONS_LANGSMITH_CAPTURE_CONTENT` is not set, so the default `false` applies. Only the local `.env` was inspected; see §3 for other environments. | Code verified |
| LangSmith **enabled**? | Enabled in the code path the local API takes at startup: `LANGSMITH_TRACING=true` makes `createLangSmithObservability()` build a tracer. No staging or production deployment exists in the repo. | Code verified |
| LangSmith **receiving traces**? | Not checked by me. `docs/observability-decisions.md` (items 18–23) says live synthetic runs on 2026-10-09 and 2026-10-10 produced traces. I could not confirm that. | **Unknown / blocked** (documentation claim only) |
| Can the owner see **model cost** in LangSmith today? | **No, not reliably, and probably not at all.** See below. | Code verified |

**Why cost is not visible.** The tracer in `scripts/langsmith-observability.ts` wraps *pipeline stages* in `traceable`. The run types it uses are `chain`, `embedding`, `retriever` and `tool`. It never creates an `llm` run. No code reads `usage` from any OpenAI response (a repo-wide grep finds none outside a test fixture). No `usage_metadata`, `ls_provider` or `ls_model_name` is ever set. Each OpenAI call is a raw `fetch`, so no SDK wrapper reports usage. The traces therefore carry timings, routing metadata and (optionally) content, but no token counts, and I found no code that would give them a model cost. How LangSmith prices `embedding` runs is a docs-level question I did not verify.

**Absent is not zero.** Any cost figure LangSmith shows for these traces would be missing, not $0. The only source of truth for model spend today is the OpenAI usage dashboard or invoice, which I did not have access to.

**Readiness:** *Conditionally ready for Phase 1*, because the runtime check was not done. See §10.

---

## 2. Scope, reviewed locations, exclusions

**Reviewed in full or in the relevant parts:**
- `package.json`, `package-lock.json` (langsmith entry), `.env.example`
- `.env` (see the safety note below)
- `scripts/`: `chat-api.ts`, `langsmith-observability.ts` (+ spec), `query-meditations.ts`, `pinecone.ts`, `test-routing.ts`, `ingest-meditations.ts` (grep)
- `src/app/core/`: `observability/`, `routing/`, `chat/`, `scheduling/`, `pinecone/`
- `docs/observability-decisions.md`, `docs/system-architecture.md` (diagram and env table)
- The spec files and mocks in `src/app/core/**/*.spec.ts`, searched by grep

**Excluded:**
- `node_modules/`, `dist/`, `.angular/` and `test-results/`: generated or vendor content.
- Angular UI components (`src/app/features`, `src/app/shared`): they only call the local API through `chat-api.client.ts`. No AI SDK or LangSmith import exists there (grep).
- `data/generated/*`: ingestion output.
- `context/feature-specs/improvements/`: untracked, out of scope.
- `.github/` does not exist, so there is **no CI**. There are no workers, queues or scheduled jobs. The runtime is a single local Node process (`tsx scripts/chat-api.ts`) bound to loopback.

**`.env` safety note.** I read `.env` only through a command that printed `LANGSMITH_TRACING` and `MEDITATIONS_LANGSMITH_CAPTURE_CONTENT` as plain values and replaced every other value with a placeholder. No key, project name or endpoint was displayed. The file is gitignored.

---

## 3. Dependency and configuration inventory

### 3.1 Dependencies

| Package / service | Declared / resolved | Direct / transitive | Actual use | Evidence | Status |
|---|---|---|---|---|---|
| `langsmith` (JS/TS SDK) | `^0.10.11` / 0.10.11 | Direct | `Client` and `traceable` are loaded by dynamic import, only when tracing is enabled | `package.json`; `package-lock.json`; `scripts/langsmith-observability.ts:326-335` | Code verified |
| `langchain`, `@langchain/*`, `langgraph` | none | n/a | Not present | `package.json`, `package-lock.json`, `node_modules/`, and no imports in `src/` or `scripts/` | Missing (not applicable to this architecture) |
| `openai` SDK | none | n/a | Not present. OpenAI is called with raw `fetch`. | `src/app/core/routing/openai-routing.ts:277-335`; `src/app/core/pinecone/openai-embeddings.ts:122-171` | Code verified |
| OpenAI REST API | models from env or defaults (below) | external | `/responses`, `/moderations`, `/embeddings` | `OPENAI_BASE_URL` is defined in `.env`; its value was not inspected, so whether traffic goes to a proxy or gateway is unknown | Code verified / Unknown for gateway |
| Pinecone REST | `PineconeRestClient` | external | vector search (not billed per token) | `src/app/core/pinecone/client.ts` | Code verified |
| Cal.com | `CalComClient` | external | booking tool | `src/app/core/scheduling/cal-com.ts` | Code verified |
| Other tracing or metrics libraries | none | n/a | Only custom `[pipeline]`, `[routing]` and `[scheduling]` console logs | `src/app/core/observability/observability.ts` | Code verified |

**Default and configured models** (`.env.example` and constants):
- Router and scheduling extraction: `gpt-5.6-luna` (`openai-routing.ts:23`)
- Grounded answer: `gpt-5.6-sol` (`openai-grounded-answer.ts:4`)
- Embeddings: `text-embedding-3-small` (`openai-embeddings.ts:4`)
- Moderation: `omni-moderation-latest` (`openai-routing.ts:24`)

Whether the local `.env` overrides these is unknown. The variables are optional, and I did not print their values.

### 3.2 Configuration (section 6.1 matrix)

| Setting | Local | Test/CI | Staging | Production | Evidence / limitation |
|---|---|---|---|---|---|
| `LANGSMITH_TRACING` | enabled (`true` in `.env`) | not defined (no CI). The spec injects fakes. | not applicable (none exist in repo) | not applicable (none exist in repo) | Read as `booleanEnvironmentValue(..., false)` at `langsmith-observability.ts:74` |
| `LANGSMITH_API_KEY` | defined, not shown | not applicable | not applicable | not applicable | Required when tracing is on (`:93-96`) |
| `LANGSMITH_PROJECT` | defined | not applicable | not applicable | not applicable | Defaults to `meditaitions-local` (`:8`) |
| `LANGSMITH_ENDPOINT` | defined | not applicable | not applicable | not applicable | Must be HTTPS (`:255-278`) |
| `LANGSMITH_WORKSPACE_ID` | not defined in inspected source | not applicable | not applicable | not applicable | Not read by the code |
| Legacy `LANGCHAIN_*` | not defined | not applicable | not applicable | not applicable | Not read by the code |
| `MEDITATIONS_LANGSMITH_CAPTURE_CONTENT` | not defined, so `false` | not applicable | not applicable | not applicable | Content (prompts, evidence, answers) is uploaded only if `true` |
| Sampling | none | not applicable | not applicable | not applicable | Every request is traced when enabled |

**Notes:**
- The code passes explicit client options (`apiKey`, `apiUrl`, `anonymizer`) and sets `tracingEnabled: true` on each `traceable` call. It does not rely on the SDK's own env-var auto-detection.
- The project name is `meditaitions-local` by default, and the `.env` value was not inspected. **There is no environment separation** (local/staging/prod) in the repo.
- Tags are fixed: `meditaitions`, `runtime-api`, `synthetic-development`. The `synthetic-development` tag shows this is intended for development use only.

---

## 4. Current AI execution architecture

Single process: `scripts/chat-api.ts`, with two endpoints (`/api/chat`, `/api/schedule`). Calls are non-streaming. There is no LangChain, graph, agent loop or tool-calling by the model. Control flow is deterministic TypeScript.

```mermaid
flowchart TD
  A[POST /api/chat] -->|root span meditaitons.chat| B[selector span]
  B --> B0[deterministic rules - no model]
  B0 -->|no match| B1[OpenAI /moderations - untraced as a run]
  B1 -->|flagged| S[SAFETY response]
  B1 -->|clean| B2[OpenAI /responses classifier - untraced as a run]
  B2 -->|IN_SCOPE| E[embedding span: OpenAI /embeddings]
  E --> P[pinecone span: retriever]
  P --> G[grounded_answer span: OpenAI /responses]
  B2 -->|SCHEDULE| X[scheduling span: OpenAI /responses]
  B2 -->|other routes| R[fixed reply, no further call]
  A2[POST /api/schedule] -->|root span meditaitons.schedule_confirmation| C[cal.com tool span - no model]
```

### 4.1 Path inventory

| Path ID / feature | Entry point | Model / provider | Mode | Model calls | Tracing | Token usage | Cost visibility | Evidence |
|---|---|---|---|---|---|---|---|---|
| **P1** Chat, IN_SCOPE answer | `POST /api/chat` | Moderation, router (`gpt-5.6-luna` by default), embedding, answer (`gpt-5.6-sol` by default) / OpenAI | Sync, non-streaming | **4 on the normal path**: moderation, classify, embed, answer. Fewer when deterministic rules match (0 model calls) or moderation flags (1). Each HTTP call retries up to 3 attempts. | Expected from code: root + `selector` / `embedding` / `pinecone` / `grounded_answer` spans | Not captured | Missing | `scripts/chat-api.ts:179-241`; `meditations-chat.ts:83,203,225,267`; `router.ts:55-94` |
| **P2** Chat, SCHEDULE | `POST /api/chat` | Moderation + router, then scheduling extractor (`gpt-5.6-luna`) | Sync | 3 | Expected: `selector` + `scheduling` | Not captured | Missing | `meditation-scheduler.ts:68`; `openai-scheduling.ts:21-45` |
| **P3** Chat, other routes (REFRAME / OUT_OF_SCOPE / NEEDS_CLARIFICATION / SAFETY) | `POST /api/chat` | Moderation + router | Sync | 1–2 (SAFETY by moderation: 1) | Expected: `selector` only | Not captured | Missing | `router.ts:55-100` |
| **P4** Pending-safety follow-up | `POST /api/chat` with stored safety state | Moderation, then safety follow-up assessor (same `/responses` model), then possibly the classifier again, then P1 steps | Sync | 2 to 3 before any P1 steps. This is one more call than the other chat paths. | Expected: all inside the `selector` span | Not captured | Missing | `router.ts:100-215` |
| **P5** Deferred-topic resume | `POST /api/chat` | Moderation, then classifier | Sync | 2 | Expected: inside `selector` | Not captured | Missing | `router.ts:218-258` |
| **P6** Schedule confirmation | `POST /api/schedule` | None (Cal.com only) | Sync | 0 | Expected: root + `cal.com` tool span | Not applicable | Not applicable | `chat-api.ts:240-260`, `meditation-scheduler.ts:215-235` |
| **P7** Ingestion embeddings | `npm run pinecone:upsert` (`scripts/pinecone.ts`) | `text-embedding-3-small` / OpenAI | Batch, manual | Dynamic (batches of texts) | **Not traced.** No LangSmith import in this script. | Response `usage` is not read | Missing (billable) | `scripts/pinecone.ts:125,249`; `openai-embeddings.ts:49-80` |
| **P8** Terminal query tool | `npm run pinecone:query` | Moderation, router, embedding | Manual | Dynamic | Not traced | Not captured | Missing (billable) | `scripts/query-meditations.ts:60-113` |
| **P9** Routing evaluation | `npm run routing:test` (`scripts/test-routing.ts`) | Moderation + router, concurrency 4 | Batch, manual | Dynamic: one routing pass per case in `edge-cases.ts` | Not traced | Not captured | Missing (billable, live) | `scripts/test-routing.ts:18-40` |

**Unresolved:** I did not count the cases in `edge-cases.ts`, so the P9 call count is unknown. Production traffic share cannot be inferred from code.

**Call counts:** P1–P5 are bounded by the code above, not fixed. Router decisions vary with deterministic rules and moderation results, so I mark the per-request count as bounded and route-dependent.

### 4.2 Structural observations

- Moderation and classification run inside the `selector` span. They are not separate child runs.
- `OpenAIJsonClient.post` (`openai-routing.ts:277-335`) retries up to 3 attempts on network errors, 429 and 5xx. The grounded-answer and scheduling clients reuse it. `OpenAIEmbeddingClient.requestJson` has its own loop (`openai-embeddings.ts:122-171`). **Retries are invisible to LangSmith** (one span regardless of attempts).
- There are no fallback models, no model caching layer and no streaming. The app asks for `store: false`, `reasoning.effort` of `none` (router, scheduling) or `low` (answer), and `max_output_tokens` of 250/300/900.
- Correlation: each request gets an `X-Request-Id` (UUID by default), placed in span `metadata.requestId` and in logs (`requestIdFromHeader`, `observability.ts:333`). There is no conversation/session or user identifier, which is good for privacy but means per-conversation cost is impossible. The only feature label is the root/stage name plus the `chat` tag.

---

## 5. Existing tracing implementation and coverage

**Mechanism:** a custom provider-neutral hook (`PipelineTracer`, `observability.ts:44`) with one LangSmith implementation (`LangSmithPipelineTracer`, `langsmith-observability.ts:111`). It is manual `traceable` wrapping of stages. It does not use the LangChain tracer, a callback handler, `wrapOpenAI`, `RunTree` or OpenTelemetry. Nesting depends on `traceable`'s async-context propagation. The spec and docs report correct nesting; I did not run it.

| Path | Trace coverage | Basis |
|---|---|---|
| P1–P5 (chat) | **Partial.** Stage-level spans exist; there are **no LLM-level runs**. | Expected from code. Run types are `chain` (default), `embedding`, `retriever`, `tool` only (`observability.ts:22`; `langsmith-observability.ts:138`). |
| P6 (schedule confirm) | Expected from code | Root span plus `cal.com` tool span |
| P7–P9 (scripts) | **Missing** | No tracer is configured in those scripts |
| Startup preflights | Intentionally excluded | `chat-api.ts:118-120` registers the tracer after preflight |

**Coverage denominator:** 6 chat/schedule paths (P1–P6) out of 9 inventoried paths are expected to be traced at stage level. That is a statement about *inventoried code paths*, not production requests. None of them have per-LLM-call runs.

**Other trace findings:**
- **Provider/model identifiers.** `ls_provider` and `ls_model_name` are never set. Model names appear only as ordinary metadata strings on the root (`routerModel`, `answerModel`, …, `chat-api.ts` metadata) and as `model` on the `embedding` span input. Even if usage existed, LangSmith's model-based price lookup would have no metadata to match on. (This is a documentation-based expectation, not tested.)
- **Duplicates:** no overlap. There is a single instrumentation layer, so double counting is not an issue today.
- **Async and flush:** context is a single request in one process. On shutdown, `flush()` awaits pending batches and then `cleanup()` (`chat-api.ts:344-349`). Abrupt kills (SIGKILL, crash) can lose pending batches. A failure inside the traced work finalises the span with a sanitised error (`safeTraceError`).
- **Fail-open:** if trace delivery fails, the work runs once and a warning is logged (`langsmith-observability.ts:155-164`). Tracing failures can hide operations, but they are logged as `trace.delivery.warning`.
- **Privacy:** content capture is off by default. When on, prompt/evidence/answer text is uploaded. A recursive anonymizer redacts emails, bearer tokens, key-like strings and sensitive field names, and bounds string length (12,000), array size (50) and depth (8) (`:190-226`). The Client also receives the anonymizer. The spec itself tags traces `synthetic-development`.

---

## 6. Token capture, pricing and cost accounting

**Source of usage per call: none is read.**
- OpenAI's `/responses` and `/embeddings` replies include usage objects (per OpenAI documentation; I did not make a call to confirm). Embeddings return `prompt_tokens`/`total_tokens` (the test fixture at `pinecone.spec.ts:292` mimics this). `/responses` returns input/output tokens with detail objects for cached and reasoning tokens.
- `extractOpenAIOutputText(payload)` and the embedding parser take only the text or vectors. Usage is dropped at the parse step.

| Provider / model | Usage source | Input/output | Cache/reasoning details | Pricing source | Cost status | Evidence / caveat |
|---|---|---|---|---|---|---|
| OpenAI `gpt-5.6-luna` (router, safety follow-up, scheduling) | Provider response, not read | Not captured | Not captured. Reasoning is set to `none`, so reasoning tokens are expected to be 0 but that is unverified. | None in repo | **Missing** | `openai-routing.ts:86-95,117-131`; `openai-scheduling.ts:21-33` |
| OpenAI `gpt-5.6-sol` (grounded answer) | Provider response, not read | Not captured | Not captured. `reasoning.effort: low` means reasoning tokens are likely billed as output; unverified. | None in repo | **Missing** | `openai-grounded-answer.ts:52-70` |
| OpenAI `text-embedding-3-small` | Provider response, not read | Not captured | Not applicable | None in repo | **Missing** | `openai-embeddings.ts:55-80`; `meditations-chat.ts:203` |
| OpenAI `omni-moderation-latest` | Provider response, not read | Not applicable | Not applicable | None in repo | **Unknown.** I do not know whether moderation calls are billed. Confirm against current OpenAI pricing. | `openai-routing.ts:46-70` |

**Other findings:**
- No pricing map, currency, effective date or custom cost field exists anywhere in the repo.
- The model names `gpt-5.6-luna` and `gpt-5.6-sol` are the app's configured names. I did not verify what rates apply to them, and I did not apply any generic rates. **No dollar amounts are given in this report.**
- Streaming: not applicable (no streaming). Batch: only the ingestion script batches embeddings.
- Retries: failed attempts (429, 5xx) are normally not billed, but a timed-out attempt may be. That cannot be determined from this code. Billable-but-unrecorded retries cannot be seen in LangSmith.
- **Platform fees vs model spend:** LangSmith fees (trace volume, retention) are separate from OpenAI spend. This audit did not look at LangSmith billing. See https://www.langchain.com/pricing.
- Absent usage must be treated as unknown, not zero.

---

## 7. Existing trace sample and baseline

**Runtime verification not completed:** no authorised read access to the owner's LangSmith workspace was available in this session. I did not look for credentials and did not use the key in `.env` to query LangSmith. No traces were sampled, no baseline was calculated and no reconciliation against OpenAI usage was possible.

The only runtime evidence is the repo's own documentation, which I could not verify:
- `docs/observability-decisions.md` items 18–23: synthetic runs on 2026-10-09 and 2026-10-10 reportedly produced the expected span trees for all six routes, with one successful `meditaitons.chat` root each. None of the described spans carries usage or cost.

**Unavailable measurements:** trace sample size, time window, per-trace tokens, per-trace cost, totals, medians, p95 and call counts.

---

## 8. Owner walkthrough and cost visibility matrix

### 8.1 What you can look at today

*The route below is based on LangSmith documentation and the code, not on a session in your workspace.*

1. Sign in to LangSmith with the workspace that owns the API key in `.env` (the region matches `LANGSMITH_ENDPOINT` if you set one).
2. Open **Tracing** (Observability) and select the project named in `LANGSMITH_PROJECT`. If you did not set it, the default is `meditaitons-local`.
3. Open a trace named `meditaitons.chat`. Expand its children: `selector`, `embedding`, `pinecone`, `grounded_answer`.
4. Look for token and cost fields on each run. **Expect them to be empty,** because the code records no usage or model metadata.

**What you can see:** request timing per stage, route chosen, which stages ran, errors, and (if content capture is on) text. **What you cannot see:** tokens, cost, per-call model usage, retries, or the moderation and classifier calls separately.

**Where actual spend is visible today:** the OpenAI platform usage dashboard or invoice. It can be filtered by model and by time, but it cannot attribute spend to a feature or a request unless the key is dedicated to this app. I did not check it.

### 8.2 Cost visibility matrix

| Capability | Status | Existing mechanism | Evidence / gap |
|---|---|---|---|
| Individual LLM invocation cost | Missing | None | No `llm` runs, no usage read |
| Complete user-facing request cost | Missing | Root span exists, no cost on it | `chat-api.ts:179` |
| Cost per feature | Missing | Stage names and tags exist for grouping | Nothing to group (no cost) |
| Cost per provider/model | Missing | OpenAI dashboard (unchecked) | No `ls_model_name` |
| Cost by environment | Missing | Single local environment, one project | No environment tag |
| Cost per conversation/session | Missing | None | No conversation id (privacy-positive) |
| Input/output token breakdown | Missing | None | usage dropped at parse |
| Cache/reasoning breakdown | Missing | None | Not read |
| Streaming, retry and fallback accounting | Missing | Not applicable for streaming and fallback. Retries are hidden inside one span. | `openai-routing.ts:300-335` |
| Embeddings / non-token API costs | Missing | None | Ingestion and query scripts untraced |
| Total spend over a time window | Unknown | OpenAI dashboard | Not accessed |
| Provider billing reconciliation | Unknown | None | Not possible without usage data |
| LangSmith platform fees separately | Unknown | LangSmith billing page | Not accessed |
| Existing quality/cost regression tests | Missing | No cost tests. Quality: `routing:test` (live, billable) and mocked unit tests | See §9 |
| Trace privacy / sampling controls | Verified (code) | Content opt-in, anonymizer, bounds. No sampling. | `langsmith-observability.ts` |

---

## 9. Tests and operational safeguards

| Item | Description | Billable? |
|---|---|---|
| `npm run test:server` | Vitest on `scripts/langsmith-observability.spec.ts`. It uses an injected fake LangSmith runtime (`vi.fn` loader). | Appears offline by design. **Not run.** |
| `npm test` (`ng test`) | Unit specs for routing, chat, scheduling, pinecone, observability. They use mocked gateways or `fetchImplementation` fakes. | Appear offline. **Not run.** |
| `npm run test:responsive` | Playwright UI tests | No model calls expected (not run) |
| `npm run routing:test` | Live moderation and router calls for every evaluation case | **Billable, opt-in only** |
| `npm run pinecone:upsert`, `pinecone:query`, `pinecone:query:test` | Live embeddings and routing | **Billable, opt-in only** |
| LangSmith datasets / experiments | None found | – |
| CI | None | – |
| Cost assertions | None | – |

**Reusable offline fixtures** for a later phase: the `fetchImplementation` injection point on `OpenAIJsonClient` and `OpenAIEmbeddingClient` lets a test return canned provider replies, including a `usage` object, with no network. `openai-scheduling.spec.ts` already does this. This is the safest way to test usage propagation, retries and aggregation. Phase 1 can reuse it without paid calls.

I did not run any test, so I make no claim about whether they currently pass.

---

## 10. Prioritised gaps, recommendations and readiness

### Recommendation 1: Capture provider usage and model identity at the HTTP boundary (precedes the others)
- **Gap:** `OpenAIJsonClient.post` and `OpenAIEmbeddingClient.requestJson` discard the response `usage`. Evidence: §6; `openai-routing.ts:300-335`.
- **Prevents:** any token or cost figure per call.
- **Minimal change:** have these two methods return (or report through an optional callback) the usage object, the resolved model string from the response, and the attempt count. Keep the existing parsing and retry behaviour unchanged. Treat a missing field as unknown, not zero. Do not add a framework.
- **Why native tooling is not enough:** LangSmith cannot see usage that the code never extracts. There is no SDK wrapper to switch on because there is no OpenAI SDK.
- **Risk / effort:** low risk, low to medium effort. Usage numbers carry no user content, so there is no privacy cost.
- **Verification:** offline unit tests using `fetchImplementation` fakes with a known `usage` payload (including a retry), asserting the values survive.

### Recommendation 2: Emit one correctly-typed child run per billable call
- **Gap:** moderation, classification, safety follow-up and scheduling/answer calls are not `llm` runs and carry no `ls_provider` or `ls_model_name`. Evidence: §5.
- **Prevents:** LangSmith token and cost views, and a per-call model breakdown.
- **Minimal change:** reuse the existing `observeStage` / `PipelineTracer` seam to create a child run (type `llm`, or the right type for embeddings) per HTTP call. Attach the usage from Recommendation 1 in LangSmith's expected `usage_metadata` shape, plus `ls_provider: "openai"` and the actual model. Confirm the exact field names against the docs for SDK 0.10.11 first. Confirm that the configured model names resolve in LangSmith's price list, or add custom prices in LangSmith for them. Do not apply rates by assumption.
- **Dependencies:** needs Recommendation 1. Moderation may be non-billable, so decide whether to trace it as a run at all.
- **Risk / effort:** low privacy risk if content capture remains separate. Medium effort.
- **Verification:** a trace from a synthetic request shows `llm` child runs with tokens and a cost. Parent/child totals are compared without double counting. Missing-usage runs stay unknown.

### Recommendation 3: Attribute traces and trace the scripts that spend money
- **Gap:** there is no environment tag, `P7–P9` are untraced, and no feature tag exists beyond the root name.
- **Prevents:** cost by environment and feature, and visibility of ingestion and evaluation spend (potentially the biggest one-off costs).
- **Minimal change:** add `environment` and `feature` tags or metadata on roots, and use a separate project for scripts, or accept that OpenAI's dashboard is the source for script spend. Prefer LangSmith's native dashboards and filters over a custom dashboard.
- **Risk / effort:** low / low. Verification: filter by tag in the LangSmith UI.

**Not recommended:** a framework migration to LangChain, a custom observability platform, or any prompt or model optimisation in this phase.

**Visibility is not savings.** These changes let you measure spend. They do not reduce it.

### Readiness decision: **Conditionally ready for Phase 1**

**Reasons:** the code gap is clear and does not depend on runtime access. It is the missing usage capture and the missing `llm` runs. The one thing I could not confirm is whether traces actually arrive in LangSmith.

**Unresolved questions:**
1. Are traces actually landing in the project today? Are there any `llm`-type runs I missed? (needs read access to the project)
2. What do the real values of `OPENAI_ROUTER_MODEL`, `OPENAI_CHAT_MODEL` and `OPENAI_BASE_URL` resolve to? Is the base URL a proxy or gateway?
3. Is `omni-moderation-latest` billed on your account?
4. Does LangSmith have a price entry for `gpt-5.6-luna` and `gpt-5.6-sol`, or are custom prices needed?
5. Is the OpenAI key shared with other apps (this affects reconciliation)?

**Owner action:** share a sanitised export, or authorise read-only access, for up to 20 recent root traces in the project. A matching OpenAI usage export for the same dates would let me reconcile. Explicit go-ahead is needed before Phase 1 starts.

---

## 11. Read-only compliance summary

- **Commands run:** `git` (revision, branch, tracked-file list), `ls`, `grep` and `sed`/`cat` reads of source, docs and manifests. `.env` was read only through a filter that hid values (§2). No other file under `.git` or `node_modules` was altered.
- **File written:** this report, `docs/audits/langsmith-current-state.md` (the `docs/audits/` folder is new).
- **Not done:** no application code, dependency, lockfile, environment, test, dashboard or LangSmith setting was changed. No package was installed, no test or app was run, no tracing was enabled, no model, LangSmith or OpenAI call was made, and no secrets were printed.
- **Deviations:** none. The runtime checks (§7) were not completed for lack of access.
