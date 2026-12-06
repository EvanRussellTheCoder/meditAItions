# Progress Tracker

Update this file after every meaningful implementation change.

## Current Phase

Safety score and crisis-line redirect
([imminent-violence-redirect.md](feature-specs/issues/priority/high/imminent-violence-redirect.md)) — implemented; manual browser check and live routing run still pending.

## Current Goal

Manually check the redirect card in a browser and rerun the live routing suite, then resolve the open questions below.

## Completed

- Renamed the app from `MeditAItons` to `MeditAItions`
  ([00-change-app-name.md](feature-specs/00-change-app-name.md)): package and Angular project
  names, LangSmith default project, trace names and tag, Cal.com booking `source` metadata,
  related tests, README, and current docs.
- Verified: build, 151 unit tests, and 6 server tests pass; the four routes, menu, and settings
  panel show no old name. Responsive tests: 12 of 13 pass.
- Fixed the repeating violence safety check
  ([violence-imminent-safety-kind.md](feature-specs/issues/priority/high/violence-imminent-safety-kind.md)).
  - Cause: leaving an imminent check needed three confirmations in one message; the classifier did
    not see the question being answered, partial answers were not kept, and the same question
    repeated.
  - A short or partial violence denial now gets one confirmation question, and a denial in reply
    resolves it. A complete first-person denial can still resolve at once. A “yes” or a threat
    stays active; vague replies and topic changes leave the question open.
  - The pending confirmation is carried as `safetyConfirmationPending` through the API response,
    stored history, and both validators.
  - The first imminent-violence reply now asks a direct question, a bare “I want to …” is
    classified as ambiguous violence, and more violence denials reach the follow-up check.
  - A first answer that never refers to the user's own conduct (“no one is in danger”) cannot skip
    the confirmation. The first live routing run (45 of 47) exposed this.
  - Self-harm follow-up behaviour is unchanged.
- Verified: build, tools type check, formatting, 171 unit tests, 6 server tests, and the live
  routing suite (47 of 47 on the final run) pass. Not run: responsive tests and a manual browser
  check.
- Added the conversation safety score (0–5) and the crisis-line redirect
  ([imminent-violence-redirect.md](feature-specs/issues/priority/high/imminent-violence-redirect.md);
  decision 31 in `docs/conversation-routing-decisions.md`).
  - New `src/app/core/routing/safety-score.ts` computes every transition. The browser stores the
    score and sends it with each request; the server returns the new score and `safetyRedirect`.
  - At 5 the score resets to 1, a centered card (`role="alertdialog"`, number and 911/988 as text)
    appears, input, examples and new-conversation are disabled, and the browser goes to
    `https://www.crisistextline.org/` after 5 seconds, once. A refresh keeps the countdown; the rest of the
    browser session shows a locked end screen.
  - Added the “shoot up a school” threat pattern, and “kill it/this/that” no longer counts as
    imminent violence. “I could/might kill myself” is now a check-in (score 4), not imminent.
- The redirect card counts down 5 → 0 on screen; the SMS link has no prefilled text and nothing from
  the conversation is ever sent to the hotline or 911.
- Verified: build (no budget warnings), formatting, tools type check, 193 unit tests (new score
  transition, service, and store tests), and 6 server tests pass. Not run: live routing suite,
  responsive tests, and a manual browser check.

## Next Up

## Open Questions

- Per-reason score amounts were not given in the spec (“review with me”). Implemented defaults:
  imminent → 5; “want to …” → 4; abuse, eating-disorder, reality-distress and other → 2, then +1 per
  repeat, capped at 3; a denial −1; a resolved check −2 (never below 1). Confirm or change these.
- “Locked end screen after the redirect” and “a convincing reassurance at 4 lowers to 2” were marked
  (?) in the spec. Implemented as a lock for the rest of the browser session (a new session starts
  unlocked at score 1) and as 4 → 2 on a resolved check.
- A confirmed denial at 4 passes through 3 first (one confirmation question), so it takes two
  denials to resolve. Confirm that is acceptable.
- Self-harm follow-up shares the same lifecycle and may repeat its question in the same way. It was
  deliberately left unchanged and needs its own decision.
- The responsive test `primary mobile controls meet the 44px touch target` fails because
  `.schedule-card` never appears. It also fails at the same line on commit `8ab8851`, before the
  rename.

## Architecture Decisions

- The safety score lives in the browser and is validated server-side (0–5 integer); there is still
  no server-side conversation store. See decision 31.
- Two violence denials (the second answering a confirmation question) end the check, even for an
  imminent concern. See decision 30 in `docs/conversation-routing-decisions.md`.
- Lowercase technical identifiers use `meditaitions`; display text uses `MeditAItions`.
- Dated verification records in `docs/observability-decisions.md` keep the old trace names,
  because they describe traces recorded under those names.
