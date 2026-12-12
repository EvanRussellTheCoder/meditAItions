Act as a senior AI systems architect specializing in LLM optimization, token efficiency, and API cost reduction.

Conduct a comprehensive audit of my entire application's codebase, architecture, and AI integrations. Your objective is to identify the **three highest-impact improvements that will reduce my AI operating costs without sacrificing existing functionality, accuracy, reliability, or user experience.**

### Audit requirements

Examine every AI-related component of the application, including:

- System prompts and prompt construction
- Input and output token consumption
- Model selection and routing
- Conversation history and context management
- Redundant or unnecessary API calls
- Prompt caching and response caching
- Structured outputs and tool calling
- AI agent workflows and multi-step processing
- Retry logic and error handling
- Tasks currently handled by AI that could be performed deterministically through traditional code

Trace the complete lifecycle of AI requests throughout the application. Look for inefficiencies at both the individual request level and the overall architectural level.

### Prioritization criteria

Rank improvements according to:

- Potential token and API cost reduction
- Frequency of affected AI operations
- Preservation of existing functionality and output quality
- Implementation complexity
- Scalability as the user base grows
- Risk of introducing regressions

Prioritize recurring, high-volume inefficiencies over minor, isolated optimizations. Consider architectural improvements rather than simply shortening prompts.

### Required deliverables

Return exactly the three highest-value recommendations, ranked from greatest to least overall financial benefit.

For each recommendation, provide:

1. **Current inefficiency:** What is happening and why it wastes money.
2. **Codebase evidence:** Specific files, functions, and code sections responsible.
3. **Proposed solution:** Exactly what should change and how.
4. **Estimated token reduction:** Expected percentage reduction in input and output tokens.
5. **Estimated cost savings:** Expected percentage and dollar savings, where sufficient data exists.
6. **Implementation difficulty:** Rated from 1–10.
7. **Regression risk:** Potential consequences and how to mitigate them.
8. **Functionality preservation:** Explain why the proposed change will maintain existing capabilities.
9. **Implementation plan:** Concrete technical steps required.
10. **Validation strategy:** How to objectively verify that costs decrease without degrading performance or output quality.

Conclude with a comparison table showing estimated savings, implementation effort, regression risk, and return on engineering investment. Also estimate the combined savings of implementing all three improvements, accounting for overlapping savings.

### Strict constraints

- Do not sacrifice AI intelligence, accuracy, or functionality simply to reduce costs.
- Do not provide generic recommendations that are not supported by evidence from my actual codebase.
- Do not assume that cheaper models are adequate without explaining how equivalence would be validated.
- Do not fabricate token consumption statistics or cost estimates. Clearly distinguish measured data from assumptions and projections.
- Challenge existing architectural decisions where justified.
- Consider the marginal cost of serving each additional user.
- Use actual provider pricing where available, including cached input, uncached input, output, and reasoning tokens.
- Do not modify any code yet. This is strictly an audit and recommendation phase.

Be critical, technically rigorous, and financially minded. I am not looking for a long list of minor optimizations. I want the three changes that will deliver the greatest measurable return on investment while preserving the quality of my application.

Keep the final report concise, actionable, and free of unnecessary filler.