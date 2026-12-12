# Progress Tracker

Update this file after every meaningful implementation change.

## Current Phase

Emotion redirect offer at safety score 2 or 3
([02-emotion-redirect-offer.md](feature-specs/improvements/02-emotion-redirect-offer.md)) and the safe-place check-in that grew out of its manual testing — implemented; manual browser check and live routing run still pending.

## Current Goal

Manually check the offer in a browser and rerun the live routing suite (`npm run routing:test`), then resolve the open questions below.

## Completed

- Added the safe-place check-in and made safety statements lower the score honestly. Changes in
  order, each with the manual test that prompted it:
  1. **“ok” dropped 2 to 1 unverified.** `updateSafetyScore` lowered any non-safety message at score 2
     to 1, so a normal reply or an “ok” cleared the concern without the user confirming anything.
     - **Rule change:** a non-safety message no longer lowers the score. Only a resolved safety check
       or a confirmed safe place lowers it (`scoreAfterSafePlaceConfirmed` in `safety-score.ts`,
       separate from `updateSafetyScore`). The `safety-score.spec.ts` case was updated.
     - A Meditations (RAG) reply at stored score 2 or 3 now ends with “Just to make sure, are you in a
       safe place now?” (`safetyCheckIn` on the response, stored message, history, and both
       validators). Not asked at 0, 1, 4, 5, in the insufficient-evidence reply, or while a
       violence/self-harm check is open.
     - A one-word answer is read without a model call (`safe-place-check.ts`): yes/ok/“I'm safe”
       lowers the score by 1 (never below 1); no/“not safe” keeps it and shows 911 and the Crisis Text
       Line text; a longer message is routed normally.
  2. **“I am safe” after the emotion offer got “Please say a little more…”.** The offer sits on a
     SAFETY reply, so the question was never asked and the message went to the classifier
     (`NEEDS_CLARIFICATION`). At score 2 or 3 an explicit “I am safe” / “I feel safe” now counts
     without the question, lowers the score by 1, and replies “I'm glad to hear it. We can keep going
     whenever you're ready. What is on your mind?” with route `IN_SCOPE`, reason `SAFETY_RESOLVED`.
     A bare “ok” or “no” still needs the question (it may answer the emotion offer instead).
  3. **Score 3 then a redirect, from messages that said the user was safe.** Log: “I don't deserve
     food.” (2 → 3), “I'm ok” and “I am safe now, I am eating” (both went to the classifier, stayed
     3), “no harm is imminent” (misread as a new `SELF_HARM_AMBIGUOUS` because the classifier has no
     memory of the eating-disorder concern: 3 → 4), “I am 100% safe” (an unsettled self-harm
     follow-up, +1: 4 → 5, redirect). The logged `safety_score: 1` was the post-redirect reset, not a
     drop. Fix: a short, clear safety statement at score 2 or 3 (“I'm ok”, “I am 100% safe”, “I am
     safe now, I am eating”, “no harm is imminent”) skips the classifier. It is rejected if it has
     “but”, a negation, concern words (want, hurt, tired, everything, …), more than 30 leftover
     characters, or leftover text that routes to SAFETY. At 3 it lowers to 2 and Marcus adds the
     safe-place question (keep asking about safety); at 2 it lowers to 1.
  4. **Score 4 on an open self-harm check.** A clear safety statement now resolves the check as it
     did before this work (4 → 2, the check ends) and Marcus asks the safe-place question once more
     before continuing, so “I am 100% safe” can no longer push 4 to 5. Violence checks, checks with
     a deferred topic, and checks with a pending confirmation still go to the router (“I am safe”
     says nothing about hurting others).
  - Verified: build, type checks, formatting, 239 unit tests, and 6 server tests pass (Node
    20.20.2). Not run: live routing suite, responsive tests, manual browser check.
- Added the emotion offer at safety score 2 or 3
  ([02-emotion-redirect-offer.md](feature-specs/improvements/02-emotion-redirect-offer.md)).
  - New `src/app/core/routing/emotion-offer.ts`: fixed feeling list, plain safety-kind → feeling
    map (violence → anger, self-harm → hopelessness, abuse → fear, eating disorder → shame, reality
    distress → overwhelm), the one-sentence “it sounds like” offer, and one-word accept/decline
    recognition. No extra model call. `updateSafetyScore` is untouched.
  - `meditations-chat.ts`: after the score, a SAFETY reply at score 2 or 3 gets the offer appended
    after the check-in (`emotionOffer` on the response). `OTHER`, imminent kinds, unavailable
    checks, and a feeling still cooling down get none.
  - A yes skips the router, keeps the score unchanged, and replies with a retrieved-Meditations
    reflection on the feeling (`emotionReflection`). If a violence/self-harm check is still open the
    reply stays on the SAFETY route and keeps that check open. A no (with no open check) drops the
    offer and keeps the score. Anything else is routed normally and counts as ignored. The same
    feeling is not offered again for 3 turns (derived from history).
  - `emotionOffer` is stored on the message, so it survives a refresh; it is validated in the
    server history check and the client response check, and traced in LangSmith (`emotionOffered`,
    `emotionOfferPending`, `emotionOfferOutcome`, score).
- Verified: build, formatting, tools/spec type checks, 213 unit tests (new offer, service, and store
  tests) and 6 server tests pass (Node 20.20.2; the default Node 18 cannot run `ng`). Not run: live
  routing suite, responsive tests, manual browser check.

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

- Emotion offer: the spec's “Test phrases” note says a resolved violence check at score 2 should also
  show the offer, but its Behavior section limits the offer to turns that route to SAFETY. Implemented
  the Behavior section, so a resolved check (a normal reply) shows no offer. Confirm.
- Emotion offer: `OTHER` never gets an offer (the classifier was not extended to pick a feeling).
- Emotion offer: while a violence/self-harm check is open, a bare “yes” is not an acceptance (it may
  answer the safety question); “sure”, “ok”, “please” and similar are.
- The `ABUSE`, `EATING_DISORDER` and `REALITY_DISTRESS` test phrases and the `OTHER` phrase still need
  the live routing run.

- Safe-place check-in: a score of 2 or 3 now persists until the user confirms safety or a check
  resolves, so a user who never answers stays at 2 or 3 (no timeout decay). Confirm that is acceptable.
- “Not safe” answer keeps the score and shows resources but does not raise it toward the redirect.
- The safety-statement detector is a conservative regex; a hidden concern inside a reassurance should
  fall through to the router, but it needs the live routing run and more phrases to confirm.
- The classifier still has no memory of an earlier non-sticky concern (eating disorder, abuse), which
  is how “no harm is imminent” became a self-harm concern. Not changed.

## Architecture Decisions

- The safety score lives in the browser and is validated server-side (0–5 integer); there is still
  no server-side conversation store. See decision 31.
- Two violence denials (the second answering a confirmation question) end the check, even for an
  imminent concern. See decision 30 in `docs/conversation-routing-decisions.md`.
- Lowercase technical identifiers use `meditaitions`; display text uses `MeditAItions`.
- Dated verification records in `docs/observability-decisions.md` keep the old trace names,
  because they describe traces recorded under those names.
