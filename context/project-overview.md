# MeditAItions

## Overview

This repository contains a mobile-first Angular application for private reflection and
conversation inspired by Marcus Aurelius's *Meditations*. Its Journal provides conversational
guidance grounded in the George Long translation; the surrounding Journal, Reflections, Library,
and Profile screens form the product experience.

The application is already a substantial working project, not a blank starter or an AI app
generator. Treat the current source, README, and architecture/decision documents as evidence of
existing behavior. Treat feature specs as the requests for new or changed behavior. Do not mistake
an existing prototype or example for a product requirement.

## Goals

- Deliver a calm, accessible, responsive space for reflection.
- Keep Journal responses within the supported Meditations corpus, cite their evidence, and abstain
  when the corpus does not support an answer.
- Handle safety and out-of-scope messages deliberately, before retrieval.
- Make external actions, such as meditation scheduling, visible and explicitly confirmed by the
  user.
- Preserve privacy-conscious local behavior and the system boundaries documented in
  `architecture-context.md` and `docs/system-architecture.md`.
- Implement requested changes narrowly, following their feature specs and the project's existing
  patterns.

## Core User Flows

1. **Reflect in the Journal:** The user sends a message from the Angular Journal. A local Node API
   classifies it before any retrieval. Only an in-scope message can reach embedding and Pinecone
   retrieval; an answer must be grounded in retrieved George Long text and show validated citations.
   Other routes return their appropriate response without retrieval.
2. **Schedule meditation:** A scheduling request produces an editable proposal. Cal.com is called
   only after the user reviews and confirms the displayed details.
3. **Use supporting screens:** Reflections offers guided prompts, Library presents searchable and
   filterable passages, and Profile exposes user preferences. Inspect the feature implementation
   before assuming these screens persist data or have server-backed behavior.

For exact routing, citation, safety, and scheduling constraints, consult
`docs/system-architecture.md` and the relevant decision documents. Do not weaken those contracts
while implementing an unrelated feature.

## Existing Product Areas

- **Application shell:** Responsive navigation, menu and settings panels, conversation reset, and
  display preferences.
- **Journal:** Conversation UI, message composer, grounded answers, citations, safety follow-up,
  and scheduling confirmation.
- **Reflections:** Guided reflection prompts and an entry interface.
- **Library:** Curated passages with text search, theme filtering, and bookmarks.
- **Profile:** Profile and preference presentation.
- **Corpus pipeline:** MediaWiki source manifest, canonical text ingestion, parent/child chunking,
  Pinecone upload/verification, and retrieval tooling.
- **Local runtime:** A loopback-only Node API for routing, retrieval, answer generation, and
  confirmed scheduling. Provider credentials belong on the server, not in browser code.

## Technical Orientation

- **Client:** Angular standalone components, lazy-loaded feature routes, strict TypeScript,
  signal-based stores, custom SCSS, and shared UI components.
- **API and tooling:** Node/TypeScript scripts run with `tsx`; `npm start` starts the Angular
  development server and local API, with `/api` proxied to the API.
- **Important code locations:**
  - `src/app/features/` contains route-level feature screens.
  - `src/app/core/` contains chat, routing, scheduling, ingestion, chunking, and Pinecone logic.
  - `src/app/shared/` contains reusable interface components.
  - `scripts/` contains the local API and corpus/retrieval command-line workflows.
  - `docs/` records system architecture and detailed implementation decisions.
- **Useful checks:** `npm run build`, `npm test -- --watch=false`, and the targeted scripts or
  Playwright checks relevant to the change. See `README.md` for setup and operational commands.

## Scope Boundaries

### In Scope

- Changes explicitly requested by a feature spec or by the user.
- Supporting implementation, focused tests, and directly related documentation needed to deliver
  that request.
- Small adjacent fixes that are necessary to preserve the requested behavior or an existing
  architecture invariant.

### Out of Scope Unless a Spec Explicitly Adds Them

- Replacing the reflective Marcus Aurelius product with a general-purpose assistant or an
  architecture/specification generator.
- Adding accounts, collaboration, a hosted production API, or a server-side conversation database.
- Changing the source edition, corpus, routing policy, safety behavior, or scheduling consent
  boundary as incidental work.
- Expanding a feature beyond its spec or treating mock/sample content as a requirement to build a
  backend.

## Instructions for Agents

Before editing, read the relevant files in this order:

1. This overview to understand the product and locate its boundaries.
2. `ai-workflow-rules.md` for the spec-driven process and missing-requirement rules.
3. The relevant file(s) in `feature-specs/` for the requested behavior and acceptance criteria.
4. `architecture-context.md`, `code-standards.md`, and `ui-context.md` for constraints that apply
   to implementation.
5. `progress-tracker.md` for current status and known open questions.
6. The affected source files, relevant tests, `README.md`, and the applicable documents in `docs/`
   to establish current behavior before making changes.

Implement only the requested feature unit. Do not infer behavior from a spec filename or from this
overview. If the relevant spec is empty, incomplete, or conflicts with another context document,
record the unresolved question in `progress-tracker.md` and get clarification before making
product-behavior decisions. Do not update progress to claim work is complete unless the
implementation and relevant verification are complete.

## Success Criteria

- The change satisfies the relevant spec's acceptance criteria without adding unspecified behavior.
- Existing architecture and safety/privacy invariants remain intact.
- Focused tests and the applicable build/type checks pass; any failure or limitation is reported
  explicitly.
- Directly related documentation and `progress-tracker.md` reflect the resulting implementation.
