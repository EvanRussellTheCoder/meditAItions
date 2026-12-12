# Implementation Specification: LangSmith / LangChain Observability & Cost Testing

**Status:** Ready for implementation  
**Audience:** Claude Code / application engineers  
**Priority:** High  
**Scope:** Existing AI workflows, tracing, token accounting, cost visibility and regression evaluation

## 1. Implementation directive

Act as a senior AI infrastructure engineer. Inspect the entire repository before making changes, then implement this specification using the application's existing architecture, language, package manager, model providers and test framework. Do not merely return recommendations: implement the integration, run the available tests and document how to use it.

The primary objective is to answer: **How much does each AI feature, user request and individual model invocation cost, and does a proposed optimization reduce that cost without degrading functionality?**

Use LangSmith as the primary tracing and evaluation interface. Prefer native LangChain/LangGraph instrumentation over a parallel telemetry system. Preserve current models, prompts, tools, response formats, streaming behavior, error semantics and user-facing functionality. This change establishes a baseline; it is not itself a prompt or model optimization project.

## 2. Repository discovery

Before editing, identify and record:

- Every LangChain/LangGraph entry point, model factory, agent, chain, tool, retriever, embedding operation and background AI job.
- Direct provider SDK calls that bypass LangChain, including fallback models.
- Streaming, batching, concurrency, retries, cancellation, caching and serverless execution paths.
- Installed SDK versions, existing telemetry, environment configuration, tests and CI workflows.
- Provider/model identifiers, billing units and whether usage metadata is available for each operation.

Produce a short inventory mapping `feature -> entry point -> provider/model -> instrumentation approach -> usage support`. Do not assume a particular framework or provider. Use the APIs supported by the installed dependency versions; make only necessary compatible dependency changes.

## 3. Configuration and environments

Add documented, server-side configuration to the existing environment template. Never commit a real API key. Example:

```dotenv
# Enable only where explicitly configured
LANGSMITH_TRACING=false
LANGSMITH_API_KEY=
LANGSMITH_PROJECT=my-app-dev
# Optional, if required by the account
LANGSMITH_WORKSPACE_ID=
# Optional regional or self-hosted endpoint
# LANGSMITH_ENDPOINT=https://api.smith.langchain.com
# Optional; verify supported by installed SDK
# LANGSMITH_TRACING_SAMPLING_RATE=1.0
```

Use distinct projects for development, test/evaluation, staging and production (e.g. `my-app-dev`, `my-app-eval`, `my-app-staging`, `my-app-prod`). Allow configuration overrides without editing application code. Use existing secret management and deployment conventions. Tracing must be off by default when not configured; invalid credentials or telemetry failures must not break user requests. Report configuration failures safely through existing logging.

Use 100% tracing in explicitly enabled cost benchmark runs. For production, document the cost/coverage trade-off and require an explicit configuration choice before enabling full tracing. Sample at the root trace level if sampling is enabled; never present sampled sums as full production spend. Document applicable SDK sampling and flush behavior, especially for serverless workers and short-lived test processes.

## 4. Trace architecture

Create one root trace per logical AI workflow execution, encompassing all AI work attributable to the request. If a single request initiates multiple workflows, retain their common request correlation identifier and define aggregation explicitly. Separate asynchronous jobs may use separate traces with safe correlation metadata. Use native context propagation to keep nested spans connected across awaits, concurrency and streaming.

```text
ai.workflow.<feature>                     root trace
  context.retrieve                        retriever/tool span
  context.prepare                         chain span
  model.generate                          LLM span (usage + cost)
  tool.execute                            tool span
  model.followup                          LLM span (usage + cost)
  output.validate                         chain span
```

This tree is illustrative, not a requirement to introduce these stages into workflows that do not have them.

- Enable automatic LangChain/LangGraph tracing. Add root wrappers or custom spans only where native tracing does not capture the logical workflow.
- Use LangSmith's supported tracing wrappers for direct provider SDK calls when available. Custom LLM spans must include the model/provider identity and supported usage metadata.
- Avoid double-instrumenting the same provider invocation through both a wrapper and an automatic callback.
- Capture each observable billable retry/fallback as a distinct model attempt. If provider SDK retries are opaque, document the coverage gap rather than claiming complete accounting or changing retry behavior silently.
- Streaming must keep its existing response behavior and capture final usage where supported. Capture cancellation or missing terminal metadata as partial/unknown usage.
- Do not add an extra model request solely to obtain token metrics.
- Use stable span names, not user input or arbitrary identifiers as span names.

### 4.1 Trace metadata

Attach the following where applicable, using the existing request context and an allowlisted metadata schema:

| Field | Purpose |
|---|---|
| `feature` / `workflow` | Stable business operation name |
| `request_id` | Opaque correlation ID |
| `environment` | Runtime environment |
| `app_version` | Build or commit identifier |
| `prompt_version` | Existing revision/hash or explicit version, if available |
| `ls_provider` / `ls_model_name` | Provider and actual model identity for custom LLM spans |
| `attempt` / `fallback` | Retry and fallback attribution when observable |
| `cache_status` | Application hit/miss/bypass where known |
| `dataset_version` / `experiment_id` | Evaluation-only attribution |

Use native provider/model fields if already populated by the integration. Optionally include pseudonymous user/tenant IDs only if permitted by the application's privacy requirements. Never place raw user identifiers or sensitive content into tags. Keep metadata request-scoped to avoid leakage between concurrent requests.

## 5. Token and cost accounting

### 5.1 Required metrics

At the model-call level, capture the following when supplied by the provider or reliably derived:

| Metric | Definition |
|---|---|
| Input tokens | Provider-reported input/prompt usage |
| Output tokens | Provider-reported generated/completion usage |
| Total tokens | Provider-reported total, or input + output when compatible |
| Cached input tokens | Provider-defined cache read usage |
| Cache write tokens | Provider-defined cache creation usage |
| Reasoning tokens | Provider-reported reasoning usage, if exposed |
| Input/output/total cost | USD, using the correct model-specific rates |
| Duration | Model latency; time to first token for streams if available |
| Outcome | Success, error, cancellation, fallback or partial |
| Usage status | Complete, partial, unknown or not applicable |
| Cost status | Calculated, provider-reported, estimated, unknown or not applicable |

Use the provider's actual usage metadata (e.g. LangChain message `usage_metadata` when available). Retain detailed token categories if they are supplied. Do not infer cached or reasoning usage from text length. A missing metric is unknown, not zero. If LangSmith displays an unavailable cost as empty or zero, the benchmark report must explicitly flag the missing coverage.

### 5.2 Pricing and correctness

1. Prefer LangSmith's native model pricing map and trace-level cost aggregation. Verify that every model in the inventory resolves to its actual provider/model and pricing tier.
2. Configure custom model prices when the default mapping is missing or differs from contracted pricing. Use provider pricing documentation or actual contract rates. Record the source, currency, effective date, model and billing units for reproducibility.
3. Where a provider reports actual cost at runtime, or billing is not token-based, use the supported LangSmith cost metadata mechanism if available. Avoid counting both explicit and automatically calculated cost for the same invocation.
4. Respect provider-specific pricing for cache reads/writes, reasoning tokens, input length tiers and other supported categories. Some categories are subsets of totals; others are additive. Normalize into mutually exclusive billable categories before calculating cost.
5. For embeddings and paid tools, capture supported usage and cost separately. If native accounting is unavailable, use a minimal supported custom span or report the charge as untracked. Non-model costs must not be silently included in model-token totals.
6. Use sufficient decimal precision; round only for display. Never infer that a failed/cancelled call was free. Distinguish genuinely free local/application-cache operations from unknown charges.

For a model with simple token pricing:

```text
cost_usd = input_tokens × input_usd_per_million / 1,000,000
         + output_tokens × output_usd_per_million / 1,000,000
```

For complex pricing, sum `billable_units_in_category × category_unit_price` over mutually exclusive categories. Do not double-charge cached tokens or reasoning tokens already included in totals.

**Synthetic test fixture only:** 1,000 input tokens at $2/M and 500 output tokens at $8/M = $0.006. These are illustrative rates, not current prices for any model.

### 5.3 Aggregation

- Workflow cost is the sum of unique billable leaf invocations plus separately identified paid operations. Never sum parent totals and their children together.
- Include failed attempts and fallbacks where usage is available. Keep a count of attempts whose usage is unknown.
- Application cache hits that bypass model calls incur zero model invocation cost; provider prompt cache hits still incur the provider's applicable charges.
- Track production provider spend, evaluation-provider spend and LangSmith platform fees separately. LLM-as-judge calls belong to evaluation cost, not the application workflow cost under test.
- Treat token-based LangSmith costs as calculated estimates unless reconciled with provider billing. Provider invoices/usage exports remain authoritative for billed spend.

## 6. Cost visibility and reporting

Use LangSmith's tracing project, trace tree and available dashboard/filtering features as the default UI. Verify that the developer can inspect total workflow cost, individual model invocations, token details, latency and errors. Document exact navigation for the deployed LangSmith environment. Do not build a separate frontend unless the existing app requires one.

Expose or document how to obtain the following for a chosen time window and environment, grouped by feature and model:

- Total measured/estimated model spend and number of workflows.
- Average cost per workflow; median and p95 cost where supported or calculated from exported runs.
- Average input/output tokens, number of model calls per workflow and cache hit rates where known.
- Most expensive workflows and model spans; retry/fallback frequency; error rate and latency percentiles.
- Usage coverage (known / eligible billable invocations), unknown-cost count and sampling rate.

If the native UI cannot provide a required breakdown, implement a small read-only report command using the supported LangSmith SDK and existing application tooling. Fetch finalized root runs for the requested project/time range; use root aggregates once, or unique leaf spans if necessary. Handle pagination, eventual consistency, missing fields, time zones and bounded queries. Output a human-readable table and optionally JSON for CI. Do not create a new database solely for this feature.

Example report (synthetic):

| Feature | Requests | Model calls | Known spend | Avg/request | Coverage |
|---|---:|---:|---:|---:|---:|
| Chat | 100 | 150 | $0.600 | $0.006 | 100% |
| Extraction | 50 | 50 | $0.100 | $0.002 | 100% |

If coverage is incomplete, label known spend as a partial total and do not present its average as the complete cost per request. Keep sampled and complete reports distinct.

## 7. Automated testing

Integrate with the repository's existing test runner. For Python, consider LangSmith's pytest integration; for JS/TS, use its Vitest/Jest integration if compatible. Otherwise use the LangSmith evaluation SDK with the existing runner. Do not introduce another test framework without necessity.

### 7.1 Offline unit tests (default CI; no paid requests)

Use mocks/fixtures to validate:

- [ ] Tracing off, enabled, and misconfigured; no secrets in logs or client bundles.
- [ ] Root/child context and feature metadata propagation; concurrent requests stay isolated.
- [ ] Simple pricing fixture ($0.006), decimal precision and aggregation with no duplicate charges.
- [ ] Provider-specific cached input, cache write and reasoning categories, including overlapping counts.
- [ ] Unknown usage/model pricing produces unknown cost, not zero; application cache bypass produces true zero model cost.
- [ ] Multiple model calls, retries and fallbacks; failure/cancellation and partial usage.
- [ ] Streaming and batch usage aggregation without counting cumulative chunks repeatedly.
- [ ] Trace redaction, error isolation and no tracing-induced change to application responses.
- [ ] Cost report grouping, coverage and filtering, including pagination if a report command exists.

Skip inapplicable provider-specific scenarios only with a documented reason. Mocked fixtures must reflect actual provider response shapes for installed integrations.

### 7.2 Live integration smoke test (explicit opt-in)

Using a separate evaluation project and secrets:

1. Execute a real, low-cost, representative application workflow with a small sanitized input; use the workflow's actual configured model unless testing a specific alternative.
2. Wait for trace ingestion with bounded polling/SDK flush where appropriate.
3. Retrieve the root and child runs through the supported SDK. Confirm correct nesting, feature metadata, model/provider, token counts and calculated cost for a supported billable model.
4. Compare usage against the provider response and compare calculated cost against the configured pricing for that call. Allow only documented rounding/tier differences.
5. For each provider/invocation mode in use, run a representative smoke case or record a specific coverage gap (streaming, fallback, embedding, etc.).
6. Fail the explicitly enabled test if expected trace data cannot be retrieved, usage is missing for a supported call, or pricing is unmatched. Do not treat an unconfigured/skipped test as proof of successful integration.

Limit calls and output sizes for the smoke dataset, not production behavior. Use explicit budget and maximum case count; never print keys or sensitive traces. Record observed trace IDs and test outcomes in the implementation report.

## 8. Baseline and cost regression evaluations

Create a versioned, sanitized evaluation dataset representing actual AI features, with ordinary, complex, long-context, edge and failure cases relevant to the app. Start small (suggested 3–5 cases per high-value feature, expand as needed). Use stable case IDs, expected outputs or business invariants, and feature labels. Do not copy production data without authorization.

Provide repeatable commands to run the current application as a baseline and a candidate revision against the same dataset using LangSmith experiments or compatible test integrations.

For each comparison:

- Record commit, prompt/model/provider versions, pricing version, dataset version, run configuration, concurrency, cache state and evaluation methodology.
- Use matched cases; control warm/cold cache conditions and provider settings. Repeat noisy cases as needed within the evaluation budget.
- Record mean and p95 cost, input/output tokens, model call counts, latency, quality score, errors and usage coverage.
- Use deterministic checks first (schema validity, business rules, expected tool calls, task success). Use a rubric, human review or optional budgeted LLM judge only for aspects that cannot be checked deterministically.
- Separate judge traces and their cost from the application under test. Never lower production quality just to satisfy a token threshold.
- Save a machine-readable comparison with baseline/candidate experiment IDs, case-level results and a summary of deltas. Do not overwrite the accepted baseline automatically.

```text
cost_change_pct = (candidate_mean_cost - baseline_mean_cost) / baseline_mean_cost × 100
cost_savings_pct = -cost_change_pct
```

When baseline cost is zero, report absolute change; when coverage is incomplete, mark cost comparisons inconclusive. Compare both actual cost under each run's pricing and constant-price usage where pricing changes would distort an optimization claim. Never extrapolate monthly savings without a stated workload assumption.

### 8.1 Proposed initial regression policy (configurable)

| Metric | Initial policy |
|---|---|
| Critical functional/business assertions | All pass; no new critical regressions |
| Quality | No decline beyond a feature-specific, approved tolerance; review borderline/non-deterministic results |
| Mean model cost per workflow | Flag > 10% increase versus accepted baseline |
| p95 model cost | Flag > 15% increase; treat tiny samples as descriptive only |
| Usage coverage | 100% for supported billable calls in benchmark; otherwise inconclusive |
| Latency and error rate | Report deltas; flag material regressions using existing service targets |

These numeric thresholds are suggested defaults, not known application requirements. Make cost thresholds configurable per feature. Initially report/warn on cost regressions; enable a blocking CI policy only after representative baselines and thresholds are reviewed. Critical deterministic failures should fail tests. Do not approve cost savings that cause unacceptable quality regressions.

## 9. CI and operational budget controls

- Normal pull requests: offline unit tests only; no real provider or LangSmith network calls by default.
- Manual/scheduled or explicitly labeled evaluation jobs: live smoke tests and baseline comparisons with scoped secrets and a maximum budget. Do not expose secrets to untrusted fork workflows.
- Prevent accidental large evaluation runs through a required opt-in flag, max case count, bounded concurrency and a pre-run budget estimate. Stop scheduling additional calls when the configured measured/estimated spend ceiling is reached; account for in-flight calls and note this is not a hard provider billing cap. If rates are unknown, fail closed for paid benchmark scheduling or require an explicit override.
- Start without automatic production LLM-as-judge evaluation or full historical backfill. Enable separately with approved sampling and budgets if needed.
- Document LangSmith plan/trace charges and retention separately from provider spend. Use provider usage/billing controls for hard limits where available.

## 10. Security, privacy and reliability

- Treat all traces as potentially sensitive. Keep secrets, credentials, raw personal identifiers, private documents and restricted tool payloads out of trace inputs, outputs, metadata and exception text.
- Use supported LangSmith input/output hiding or redaction; verify it across automatic and custom spans. If safe redaction cannot be guaranteed, disable payload tracing for the affected workflow. For sanitized cost-only traces, preserve non-sensitive usage/model fields needed for billing verification.
- Keep LangSmith keys on the server. Use existing access controls, approved data regions and retention settings.
- Use bounded/non-blocking export behavior where supported. Tracing failures must not alter production workflow behavior or cause unbounded memory/network retries.
- Measure representative latency before/after instrumentation; report overhead and address material regressions. Do not force synchronous flushes on ordinary requests unless required by the runtime and justified.

## 11. Implementation sequence and deliverables

1. Inventory AI pathways and document coverage gaps.
2. Add compatible SDK/configuration, project isolation and privacy controls.
3. Instrument all in-scope workflows and verify model pricing/usage mapping.
4. Configure or document native LangSmith cost views; add minimal reporting only if needed.
5. Implement offline tests, opt-in live smoke tests and evaluation baseline/comparison commands.
6. Run all locally available tests; run live tests only if credentials and explicit paid-test authorization exist.
7. Write a developer runbook covering setup, dashboard navigation, commands, pricing updates, privacy, CI and troubleshooting missing traces or cost data.

Adapt file paths to repository conventions. Illustrative deliverables:

```text
.env.example                         # server-side config template
<existing AI module>/observability   # minimal shared instrumentation if needed
<existing test dir>/observability    # mocked tests and opt-in live tests
<existing eval dir>/                 # dataset and comparison runner
<existing scripts dir>/              # optional read-only cost report
<existing docs dir>/ai-observability.md
<existing CI config>                 # offline and optional live workflows
```

## 12. Definition of done

- [ ] Every discovered AI path is instrumented or explicitly listed as unsupported with a reason.
- [ ] A supported real workflow produces one logically grouped trace with correctly attributed, non-duplicated model costs and tokens in LangSmith.
- [ ] Feature-level and per-request cost are inspectable; unknown usage and sampling limitations are visible.
- [ ] Automated offline accounting, privacy and behavior tests pass.
- [ ] A repeatable, budgeted baseline and candidate evaluation process exists, with quality and cost reported together.
- [ ] Existing application functionality and tests are preserved; no unrelated refactors or prompt/model changes.
- [ ] Tracing can be disabled without a code change; missing telemetry cannot cause production request failures.
- [ ] Documentation identifies manual LangSmith setup, pricing entries, credentials, data policies and any unverified steps.

If live credentials or authorization are missing, mark live acceptance criteria **not verified** and provide exact commands and manual setup steps. Do not fabricate successful runs or cost data.

## 13. Final report required from implementer

Return a concise summary of changed files, AI-path coverage, how to enable tracing and open cost views, exact test/evaluation commands, tests actually executed and results, example measured trace costs if available, untracked spend and limitations, manual dashboard/pricing setup, and recommended next steps. Clearly label any synthetic examples or estimates. Do not claim costs were reduced by instrumentation alone.

## 14. Official references

Verify APIs against the installed SDK versions and current provider documentation before implementing.

- LangChain tracing: https://docs.langchain.com/langsmith/trace-with-langchain
- LangSmith tracing quickstart: https://docs.langchain.com/langsmith/observability-quickstart
- Cost tracking and pricing mapping: https://docs.langchain.com/langsmith/cost-tracking
- Custom LLM traces: https://docs.langchain.com/langsmith/log-llm-trace
- Privacy and masking: https://docs.langchain.com/langsmith/mask-inputs-outputs
- Evaluation types: https://docs.langchain.com/langsmith/evaluation-types
- Python test integration: https://docs.langchain.com/langsmith/pytest
- JS/TS test integration: https://docs.langchain.com/langsmith/vitest-jest
- LangSmith plan pricing: https://www.langchain.com/pricing
