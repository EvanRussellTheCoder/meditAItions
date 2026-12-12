# Specification: LangChain / LangSmith Current-State Audit

**Phase:** 0 — Discovery and cost-observability readiness  
**Mode:** Read-only; no implementation  
**Required output:** `docs/audits/langsmith-current-state.md` (or the repository's established documentation location)  
**Audience:** Repository owner and implementing engineer

## 1. Objective

Inspect the entire application to determine how LangChain, LangGraph (if present), LangSmith, and any other AI integrations are currently implemented. Establish what is already observable, what token and cost information is available, and what is missing before implementing AI cost monitoring.

The ultimate goal is to reliably see model API costs per invocation, user-facing operation, feature, model, and environment, and eventually compare costs before and after AI optimizations. This phase is discovery only: do not implement observability, optimize AI behavior, or change application configuration.

Answer these questions with repository and runtime evidence where available:

1. Where and how does the application invoke AI models?
2. Is LangSmith installed, configured, enabled, and actually receiving traces? Distinguish these four states.
3. Which AI execution paths are traced, and which are untraced or uncertain?
4. Are token usage and model costs captured accurately, including streaming, retries, fallback models, and nested workflows?
5. Can the owner see current costs in LangSmith today? If so, where and with what limitations?
6. What is the smallest safe set of changes needed in a later phase to make cost monitoring reliable?

## 2. Non-negotiable constraints

- Do not modify application code, dependencies, lockfiles, environment variables, deployment settings, existing traces, dashboards, projects, prompts, models, or tests.
- The only permitted repository write is the audit report. Do not overwrite an existing report without preserving its content or using a new filename.
- Do not install packages, enable tracing, start paid model calls, run live evaluations, or send application data to external services. Do not run the application or a test unless its execution is known to be offline/read-only and non-billable, or separately authorized by the owner.
- Existing LangSmith records may be inspected using already authorized, read-only access. Do not create credentials, request that secrets be pasted into the conversation, broaden permissions, or change projects or billing settings. If access is not available, record the blocker and continue with static analysis.
- Never print or include API keys, authorization headers, raw secrets, personal identifiers, private prompts, customer content, or sensitive environment values in the report. Use sanitized examples and opaque trace references.
- Do not treat an installed dependency or configured variable as proof of successful tracing. Do not treat absent usage or cost as zero.
- Do not fabricate usage, costs, trace IDs, coverage percentages, pricing, or test results.
- Preserve the existing architecture. No framework migrations or custom observability platform should be proposed unless a demonstrated gap warrants one.

## 3. Evidence and status conventions

For each finding, cite a repository-relative file path and line range or function/symbol, plus any sanitized runtime evidence. Note the inspected commit/revision, branch if available, and audit date. Distinguish:

| Status | Meaning |
|---|---|
| Runtime verified | Confirmed from an existing trace, log, or permitted offline check |
| Code verified | Explicitly established by source/configuration inspection, not runtime verified |
| Missing | Evidence establishes that a required implementation is absent in the inspected scope |
| Unknown / blocked | Insufficient access or evidence; cannot conclude |
| Not applicable | Feature is not used in the inspected path, with rationale |

Record discrepancies between documentation, source, and actual runtime evidence. Provide an inventory of directories/packages reviewed and material exclusions. Generated files, vendor trees, caches, and binaries may be excluded with explanation; do not silently exclude workers or secondary services.

## 4. Repository discovery and dependency inventory

Identify the actual technology stack, repository structure, packages/services, runtime entry points, deployment environments, CI, scheduled jobs, and workers. Follow imported abstractions and shared libraries rather than relying solely on keyword searches.

Inspect manifests, lockfiles, imports, configuration schemas, deployment templates, and startup scripts for:

- LangChain and provider integrations, LangGraph, LangSmith SDK, direct provider SDKs, AI gateways/proxies, and other tracing or metrics libraries.
- Actual resolved dependency versions when lockfiles establish them; distinguish declared, resolved, and runtime-installed versions. Identify Python, JS/TS, or other SDK variants.
- Model initialization/factories, shared clients, request wrappers, callbacks, tracing middleware, prompt loaders, graph compilation, agent construction, and execution helpers.
- Legacy and current tracing configuration, existing datasets, evaluation suites, and cost/accounting utilities.

Suggested search seeds (adapt to repository language and installed versions; these are not exhaustive): `langchain`, `langgraph`, `langsmith`, `LANGSMITH_`, `LANGCHAIN_`, `traceable`, `tracing_context`, `LangChainTracer`, `RunTree`, `wrapOpenAI`, `wrap_openai`, `callbacks`, `usage_metadata`, `token_usage`, `response_metadata`, `stream_usage`, `with_retry`, `with_fallbacks`, `invoke`, `ainvoke`, `stream`, `batch`, `generate`, `embeddings`, and provider client imports. Search secrets/config references without dumping secret files or process environments.

Produce a dependency table:

| Package/service | Declared/resolved version | Direct/transitive | Actual use | Evidence | Status |
|---|---|---|---|---|---|

## 5. Map the complete AI execution architecture

Trace each user-facing feature and background AI operation from entry point to model/provider call and result handling. Include synchronous and asynchronous requests, streaming and non-streaming paths, agents, tool calls, graph nodes, retrieval and embeddings, batch jobs, retries, fallbacks, caching, structured outputs, and any direct SDK calls bypassing LangChain.

For each distinct AI path, record:

- Feature / operation and stable audit ID; initiating route, job, or event.
- Call chain, responsible files/functions, model provider, configured model and actual resolved model if known, and routing conditions.
- Number of model invocations per operation if determinable; distinguish fixed, bounded, dynamic, and unknown counts. Identify loops and parallel branches.
- Input sources and prompt assembly at a structural level (do not reproduce sensitive content); context/history, tools, and output handling.
- Whether usage metadata is available, where it is produced, whether it is retained, and whether it reaches tracing/accounting.
- Existing trace root, child-run structure, correlation identifiers, and known gaps.
- Cache hits, failed or canceled calls, retry attempts, provider fallbacks, and non-token charges where applicable.

Provide an execution diagram (Mermaid or plain text) grounded in the actual architecture and an inventory:

| Path ID / feature | Entry point | Model/provider | Execution mode | Model calls | Tracing | Token usage | Cost visibility | Evidence |
|---|---|---|---|---|---|---|---|---|

Report paths that cannot be resolved and why. Do not infer production traffic shares from code structure.

## 6. Audit LangSmith configuration and instrumentation

### 6.1 Configuration and activation

Check current and legacy configuration supported by the installed versions, including references to `LANGSMITH_TRACING`, `LANGSMITH_API_KEY`, `LANGSMITH_PROJECT`, `LANGSMITH_ENDPOINT`, `LANGSMITH_WORKSPACE_ID`, sampling and privacy settings, and applicable legacy `LANGCHAIN_*` variables. Check explicit client configuration and runtime overrides as well as environment-based setup. Do not assume all variables are supported or required in every SDK version.

Identify how configuration is loaded, precedence, environment separation, and whether tracing is disabled or sampled in particular contexts. Verify secret presence only if it can be done safely without exposing values; otherwise mark unknown. Never print keys, even partially. Report only non-sensitive project/workspace/endpoint labels when needed.

| Setting | Local | Test/CI | Staging | Production | Evidence / limitation |
|---|---|---|---|---|---|

Use values such as enabled, disabled, defined, not defined in inspected source, default, unknown, or not applicable. A deployment template does not prove deployed configuration.

### 6.2 Instrumentation and trace structure

Determine how tracing is implemented today: automatic LangChain integration, explicit tracer callbacks, SDK wrappers/decorators, manual runs, OpenTelemetry or other integration, or none. Check:

- Whether each AI path is inside a trace and whether LLM calls are represented as appropriate child runs.
- Whether provider and model identifiers (for example `ls_provider`, `ls_model_name` where applicable) are propagated; identify aliases, gateways, and custom deployments that may break pricing lookup.
- Whether run metadata/tags correlate feature, environment, application request, and conversation/thread, without leaking sensitive identifiers.
- Whether trace context survives async, streaming, parallel jobs, queues, and service boundaries; whether cancellation/errors finalize runs and whether short-lived workers flush traces appropriately.
- Whether overlapping instrumentation creates duplicate runs or costs, and whether sampling, callbacks, or tracing failures hide operations.
- Whether raw inputs/outputs or sensitive metadata are being exported, and what existing redaction or retention controls apply.

For each path classify trace coverage as observed, expected from code, partial, missing, or unknown. Explain the basis. If reporting a percentage, clearly state the denominator: inventoried distinct paths versus actual production requests. Do not extrapolate from a small sample.

## 7. Audit token usage and cost calculation

Identify the source of token usage and cost data at each model call: provider response, SDK-normalized usage, custom counter, pricing map, runtime-reported cost, or unavailable. Trace data from provider response through LangChain and any wrappers to LangSmith. Inspect supported fields for the installed SDK/provider rather than assuming a uniform schema.

Evaluate separately:

- Input/prompt, output/completion, total token counts; cached reads/writes and reasoning tokens when reported. Check whether details are subsets of totals, not additional tokens. Include embeddings and other billable operations if used.
- Streaming usage delivery and final chunk aggregation, partial responses, errors/cancellation, retries/fallbacks, and batch requests.
- Provider/model naming, price mapping, effective pricing date, currency, discounts or account-specific rates, tiered pricing, cached-token rates, and custom or non-token billing where relevant.
- LangSmith cost attribution at the run and trace levels; check whether costs are derived from provider usage and mapped rates or explicitly reported. A calculated trace cost is not proof of the provider's actual invoice amount.
- Missing fields versus genuine zeros, duplicate counts, rounding, and whether untraced or failed-but-billable operations are excluded.
- Separate model/provider spend from LangSmith observability/platform fees and from optional evaluation model spend. Do not combine them without identifying each component and its coverage.

For each model/provider combination, report whether token capture and pricing are ready, partial, missing, or unknown. Use the following table:

| Provider/model | Usage source | Input/output | Cache/reasoning details | Pricing source | Cost status | Evidence / caveat |
|---|---|---|---|---|---|---|

If verified usage and rates exist, calculate or compare cost using mutually exclusive billable categories, documented units, and effective rates. Do not add reasoning or cached tokens a second time if already included. Do not apply generic rates to a model alias without verifying the actual model and pricing. Do not sum root aggregate costs and their child runs together. Unknown costs must remain unknown (not $0).

## 8. Inspect existing LangSmith traces (if accessible)

This is a read-only check of records that already exist. Do not trigger new traces. Prefer the existing authenticated UI or installed SDK's supported read/query interface. Use the correct workspace, project, and environment; do not assume access from source configuration.

1. List relevant existing projects and select the most representative available environment(s).
2. Use a bounded sample: the latest 7 days of available traces, up to 20 root traces total, covering distinct features/models and streaming/retry/error cases where already present. Record actual time range, timezone, sample method, and size. If traces are sparse, report that limitation; do not silently expand to all historical data.
3. For each sampled trace, inspect the root and relevant child model runs. Compare run types, provider/model metadata, usage, costs, parent-child structure, status, and applicable tags. Avoid exporting raw payloads.
4. Check whether trace-level totals can be reconciled with the billable runs without double-counting, using SDK/UI semantics. Record mismatches or missing values explicitly.
5. If an existing provider usage report is already available through authorized read-only access, compare a matching time range and scope. Explain sampling, timezone, pricing, other apps sharing a key, and billing/reporting latency as possible differences. Do not require invoice access for static discovery.

Report only sanitized metadata and links/opaque IDs when safe:

| Trace reference | Feature | Model calls | Input tokens | Output tokens | Total cost (USD or actual currency) | Status | Evidence / caveat |
|---|---|---|---|---|---|---|---|

If there is no access or no existing trace, state `Runtime verification not completed: [reason]`. Leave measurements unavailable. Do not enable tracing as a workaround.

## 9. Establish the current cost visibility baseline

Fill the matrix below with `Verified`, `Partial`, `Missing`, `Unknown`, or `N/A`, evidence, and any known limitations:

| Capability | Status | Existing mechanism / where to view | Evidence / gap |
|---|---|---|---|
| Individual LLM invocation cost | | | |
| Complete user-facing request/workflow cost | | | |
| Cost per feature | | | |
| Cost per provider/model | | | |
| Cost by environment | | | |
| Cost per conversation/session (if relevant) | | | |
| Input/output token breakdown | | | |
| Cache/reasoning breakdown where applicable | | | |
| Streaming, retry and fallback accounting | | | |
| Embeddings / non-token API costs if applicable | | | |
| Total spend over a time window | | | |
| Provider billing reconciliation | | | |
| LangSmith platform fees separately | | | |
| Existing quality/cost regression tests | | | |
| Trace privacy / sampling controls | | | |

If existing measurements are available, provide a baseline with sample count, time window, currency, cost-bearing trace coverage, total observed cost, average and median cost per completed workflow, p95 if sample is sufficient (otherwise label descriptive only or unavailable), input/output tokens, and model call counts. Include failed operations separately if costs are known. Report how missing-cost traces affect metrics; do not silently exclude them without showing denominators. Avoid generalizing a biased sample to total production spend.

### Owner walkthrough: what can be viewed today

Give exact, practical navigation steps for the existing setup, verified where possible: sign in to the correct LangSmith workspace, open the relevant tracing project, select a trace, inspect its model child runs and token/cost fields, and locate existing cost/token dashboard views or filters if available. UI wording may differ by account/version. Clearly label a route that is documentation-based but not personally verified against the owner's workspace. State whether the owner can view cost today, what they can see, what remains unavailable, and why.

## 10. Inspect existing tests and operational safeguards

Inventory current AI tests and evaluations: unit tests, mocked provider responses, integration tests, LangSmith datasets/experiments, streaming tests, cost assertions, and CI workflows. Identify whether test runs themselves incur model or trace charges, whether a budget or opt-in exists, and whether test traces are separated from production.

Identify existing offline fixtures that can later validate usage propagation, cost aggregation, streaming, retries, fallback paths, and functionality preservation. Do not add or modify tests in this phase. If no safe existing tests can run, say so. Never run a paid test without separate authorization.

## 11. Prioritized gaps and recommended Phase 1 scope

Return no more than three highest-priority changes needed to achieve reliable cost observability. If fewer are justified, report fewer. These are recommendations only, not an implementation request.

For each recommendation include:

- Gap and supporting path/file/trace evidence.
- What it prevents the owner from seeing or measuring.
- Minimal proposed change, affected components, and why existing native LangSmith/LangChain functionality is or is not sufficient.
- Dependencies, risk (including privacy and cost overhead), effort (low/medium/high), and verification/acceptance test.
- Whether it must precede another recommendation and what existing functionality should be reused.

Prioritize coverage of billable model calls, trustworthy usage/model pricing, and workflow/feature attribution according to actual gaps; do not recommend enabling something already working. Distinguish visibility improvements from cost savings: observing costs does not automatically reduce them. Do not optimize prompts, change models, or add a dashboard during this audit. Prefer existing native dashboard capabilities in the next phase where they meet requirements.

End with a readiness decision: `Ready for Phase 1`, `Conditionally ready`, or `Blocked`, the reasons, unresolved questions, and any owner action needed (for example, authorized access to the existing project or a sanitized usage export). A missing runtime check may justify conditional readiness rather than blocking all discovery.

## 12. Required audit report structure

Write the report to `docs/audits/langsmith-current-state.md` (or established documentation location). It must include:

1. Executive summary: installed/configured/enabled/receiving traces status, and whether costs are visible today.
2. Audit scope, revision, reviewed locations, evidence levels, and exclusions.
3. Dependency and configuration inventory.
4. Current AI execution architecture and complete path inventory.
5. Existing tracing implementation and coverage.
6. Token capture, pricing, and cost accounting assessment.
7. Existing trace sample and baseline, or explicit runtime blockers.
8. Owner walkthrough and cost visibility matrix.
9. Current tests and operational/privacy safeguards.
10. Up to three prioritized recommendations, readiness decision, and unresolved questions.
11. Read-only compliance summary: commands/checks performed, files written, and confirmation that no application/config changes or new paid requests were made (or disclose any deviation).

At the end of the Claude Code session, provide a concise summary and the report path. Include the actual answer to whether costs can be viewed now; do not merely say that a report was created.

## 13. Acceptance criteria

- [ ] All in-scope AI entry points, model calls, and secondary services are inventoried or explicitly identified as unresolved.
- [ ] Installed, configured, enabled, and runtime-receiving states of LangSmith are separated with evidence.
- [ ] Existing instrumentation, trace hierarchy, and untraced/uncertain paths are documented with code references.
- [ ] Token capture, pricing identification, aggregation, and missing-data treatment are assessed for applicable execution modes.
- [ ] Existing trace data is inspected when authorized and available; otherwise the runtime blocker is explicit.
- [ ] The owner can understand exactly where to look for current AI costs, or why costs cannot currently be viewed.
- [ ] Model spend and LangSmith platform fees are distinguished; sampled or incomplete costs are not presented as total actual billing.
- [ ] Existing tests, potential paid executions, and relevant privacy safeguards are identified.
- [ ] The next implementation phase has a short, evidence-based scope and verification criteria.
- [ ] No application code, dependencies, runtime settings, dashboards, prompts, models, or tests were changed; no secrets were disclosed or new paid calls made.

## 14. Reference documentation

Use official documentation matching the repository's installed versions. These links describe capabilities, not evidence that this application has them enabled:

- LangSmith tracing quickstart: https://docs.langchain.com/langsmith/observability-quickstart
- LangChain tracing: https://docs.langchain.com/langsmith/trace-with-langchain
- Cost tracking: https://docs.langchain.com/langsmith/cost-tracking
- Trace inspection and filters: https://docs.langchain.com/langsmith/view-traces and https://docs.langchain.com/langsmith/filter-traces
- Dashboards: https://docs.langchain.com/langsmith/dashboards
- Evaluations: https://docs.langchain.com/langsmith/evaluation-types
- LangSmith platform pricing (distinct from model billing): https://www.langchain.com/pricing

**Stop after delivering the audit report. Do not begin Phase 1 without explicit owner authorization.**
