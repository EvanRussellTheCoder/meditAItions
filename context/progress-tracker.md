# Progress Tracker

Update this file after every meaningful implementation change.

## Current Phase

Fix for the repeating imminent-violence safety check — complete.

## Current Goal

None; awaiting the next feature spec.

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

## Next Up

## Open Questions

- Self-harm follow-up shares the same lifecycle and may repeat its question in the same way. It was
  deliberately left unchanged and needs its own decision.
- The responsive test `primary mobile controls meet the 44px touch target` fails because
  `.schedule-card` never appears. It also fails at the same line on commit `8ab8851`, before the
  rename.

## Architecture Decisions

- Two violence denials (the second answering a confirmation question) end the check, even for an
  imminent concern. See decision 30 in `docs/conversation-routing-decisions.md`.
- Lowercase technical identifiers use `meditaitions`; display text uses `MeditAItions`.
- Dated verification records in `docs/observability-decisions.md` keep the old trace names,
  because they describe traces recorded under those names.
