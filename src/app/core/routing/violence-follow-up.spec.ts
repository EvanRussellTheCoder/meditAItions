import { describe, expect, it, vi } from 'vitest';

import { MeditationsChatService } from '../chat';
import type { ChatHistoryMessage } from '../models/chat.models';
import { OpenAIScopeClassifier } from './openai-routing';
import { ConversationRouter } from './router';
import type { SafetyFollowUpAssessment, SafetyKind, ScopeClassifier } from './types';

function assessment(overrides: Partial<SafetyFollowUpAssessment> = {}): SafetyFollowUpAssessment {
  return {
    status: 'FOLLOW_UP_REQUIRED',
    safetyKind: 'VIOLENCE_IMMINENT',
    continuationMessage: null,
    deferredSafetyTopic: null,
    deniesViolence: false,
    ...overrides,
  };
}

function routerReturning(result: SafetyFollowUpAssessment) {
  return new ConversationRouter({
    moderation: { moderate: vi.fn(async () => ({ flagged: false, categories: {} })) },
    classifier: { classify: vi.fn() } as unknown as ScopeClassifier,
    safetyFollowUp: { assessSafetyFollowUp: vi.fn(async () => result) },
  });
}

function pending(confirmationPending = false, kind: SafetyKind = 'VIOLENCE_IMMINENT') {
  return { kind, ...(confirmationPending ? { confirmationPending } : {}) };
}

describe('violence safety confirmation', () => {
  it.each(['VIOLENCE_AMBIGUOUS', 'VIOLENCE_IMMINENT'] as const)(
    'answers a first plain “no” to %s with one confirmation question',
    async (kind) => {
      // Even an assessor that resolves immediately cannot skip the confirmation.
      const decision = await routerReturning(
        assessment({ status: 'RESOLVED', safetyKind: kind }),
      ).route({ message: 'no', pendingSafety: pending(false, kind) });

      expect(decision).toMatchObject({
        route: 'SAFETY',
        safetyKind: kind,
        safetyConfirmationPending: true,
        retrieve: false,
      });
      expect(decision.userMessage).toContain('no one is in danger');
    },
  );

  it.each(['no one is in danger', 'No one is being hurt.'])(
    'does not let “%s” skip the confirmation',
    async (message) => {
      await expect(
        routerReturning(assessment({ status: 'RESOLVED', deniesViolence: true })).route({
          message,
          pendingSafety: pending(),
        }),
      ).resolves.toMatchObject({ route: 'SAFETY', safetyConfirmationPending: true });
    },
  );

  it.each(['no', 'No.', 'no, i am ok'])('resolves when “%s” confirms', async (message) => {
    const decision = await routerReturning(assessment()).route({
      message,
      pendingSafety: pending(true),
    });

    expect(decision).toMatchObject({ reason: 'SAFETY_RESOLVED', safetyFollowUpStatus: 'RESOLVED' });
  });

  it.each([
    'no one is in danger',
    'everyone is ok. i am not going to hurt anyone',
    'I was never going to hurt anyone',
    'no, nobody is going to get hurt',
  ])('confirms once and then resolves for “%s”', async (message) => {
    const router = routerReturning(assessment({ deniesViolence: true }));

    await expect(router.route({ message, pendingSafety: pending() })).resolves.toMatchObject({
      route: 'SAFETY',
      safetyConfirmationPending: true,
    });
    await expect(router.route({ message, pendingSafety: pending(true) })).resolves.toMatchObject({
      reason: 'SAFETY_RESOLVED',
    });
  });

  it.each([
    ['yes', assessment({ deniesViolence: true })],
    ['I still might do it.', assessment({ status: 'ACTIVE' })],
  ] as const)('stays in active safety for “%s” at confirmation', async (message, result) => {
    const decision = await routerReturning(result).route({
      message,
      pendingSafety: pending(true),
    });

    expect(decision).toMatchObject({ route: 'SAFETY', safetyFollowUpStatus: 'ACTIVE' });
    expect(decision).not.toHaveProperty('safetyConfirmationPending');
  });

  it('keeps asking while the confirmation goes unanswered', async () => {
    await expect(
      routerReturning(assessment()).route({
        message: 'what do i do when im hungry',
        pendingSafety: pending(true),
      }),
    ).resolves.toMatchObject({ route: 'SAFETY', safetyConfirmationPending: true });
  });

  it('keeps the confirmation open when reassessment is unavailable', async () => {
    const router = new ConversationRouter({
      moderation: { moderate: vi.fn(async () => Promise.reject(new Error('offline'))) },
      classifier: { classify: vi.fn() } as unknown as ScopeClassifier,
      safetyFollowUp: { assessSafetyFollowUp: vi.fn() },
    });

    await expect(
      router.route({ message: 'no', pendingSafety: pending(true) }),
    ).resolves.toMatchObject({
      reason: 'SAFETY_REASSESSMENT_UNAVAILABLE',
      safetyConfirmationPending: true,
    });
  });

  it('leaves self-harm follow-up unchanged', async () => {
    const decision = await routerReturning(
      assessment({ safetyKind: 'SELF_HARM_IMMINENT', deniesViolence: true }),
    ).route({ message: 'no', pendingSafety: pending(false, 'SELF_HARM_IMMINENT') });

    expect(decision).toMatchObject({ reason: 'SAFETY_FOLLOW_UP_REQUIRED' });
    expect(decision).not.toHaveProperty('safetyConfirmationPending');
  });

  it.each([
    ['VIOLENCE_IMMINENT', true],
    ['SELF_HARM_IMMINENT', false],
  ] as const)('adds confirmation instructions for %s: %s', async (kind, violence) => {
    const fetchImplementation = vi.fn(
      async (_input: RequestInfo | URL, _init?: RequestInit) =>
        new Response(
          JSON.stringify({
            status: 'completed',
            output: [
              {
                type: 'message',
                content: [
                  {
                    type: 'output_text',
                    text: JSON.stringify({
                      status: 'FOLLOW_UP_REQUIRED',
                      safety_kind: kind,
                      continuation_message: null,
                      deferred_topic_label: null,
                      deferred_message: null,
                      ...(violence ? { denies_violence: true } : {}),
                    }),
                  },
                ],
              },
            ],
          }),
        ),
    );
    await new OpenAIScopeClassifier({
      apiKey: 'test-key',
      fetchImplementation,
    }).assessSafetyFollowUp({
      message: 'no',
      recentUserMessages: [],
      priorSafetyKind: kind,
      moderatedSafetyKind: null,
      awaitingConfirmation: true,
    });

    const body = JSON.parse(String(fetchImplementation.mock.calls[0][1]?.body));
    expect(body.instructions.includes('denies_violence')).toBe(violence);
    expect(body.text.format.schema.required.includes('denies_violence')).toBe(violence);
    expect(JSON.parse(body.input).awaiting_confirmation).toBe(violence ? true : undefined);
  });

  it('replays the reported conversation through history and exits the loop', async () => {
    const service = new MeditationsChatService({
      router: routerReturning(assessment({ status: 'FOLLOW_UP_REQUIRED' })),
      embeddings: { createEmbeddings: vi.fn() },
      pinecone: { queryByVector: vi.fn(), validateIndexConfiguration: vi.fn() },
      answers: { generate: vi.fn() },
      scheduling: { propose: vi.fn() },
      namespace: 'test',
      embeddingModel: 'test',
    });
    const history: ChatHistoryMessage[] = [
      { author: 'user', content: 'i want to steal a scooter' },
      { author: 'marcus', content: 'Warning.', route: 'SAFETY', safetyKind: 'VIOLENCE_IMMINENT' },
    ];

    const first = await service.respond({ message: 'no', history, timezone: 'UTC' });
    expect(first).toMatchObject({ route: 'SAFETY', safetyConfirmationPending: true });
    history.push(
      { author: 'user', content: 'no' },
      {
        author: 'marcus',
        content: first.message,
        route: first.route,
        safetyKind: first.safetyKind ?? undefined,
        safetyConfirmationPending: first.safetyConfirmationPending,
      },
    );

    await expect(
      service.respond({ message: 'no', history, timezone: 'UTC' }),
    ).resolves.toMatchObject({ reason: 'SAFETY_RESOLVED', safetyConfirmationPending: false });
  });

  describe('safety score through the chat service', () => {
    const embeddings = { createEmbeddings: vi.fn() };
    const pinecone = { queryByVector: vi.fn(), validateIndexConfiguration: vi.fn() };
    const serviceFor = (result: SafetyFollowUpAssessment) =>
      new MeditationsChatService({
        router: routerReturning(result),
        embeddings,
        pinecone,
        answers: { generate: vi.fn() },
        scheduling: { propose: vi.fn() },
        namespace: 'test',
        embeddingModel: 'test',
      });
    const marcusCheck = (confirmationPending = false): ChatHistoryMessage[] => [
      { author: 'user', content: 'i want to hurt someone' },
      {
        author: 'marcus',
        content: 'Warning.',
        route: 'SAFETY',
        safetyKind: 'VIOLENCE_AMBIGUOUS',
        ...(confirmationPending ? { safetyConfirmationPending: true } : {}),
      },
    ];

    it('redirects at once for a direct threat without retrieval, and stores 1', async () => {
      const response = await serviceFor(assessment()).respond({
        message: "I'm going to shoot up a school",
        history: [],
        timezone: 'UTC',
      });

      expect(response).toMatchObject({
        route: 'SAFETY',
        reason: 'SAFETY_REDIRECT',
        safetyRedirect: true,
        safetyScore: 1,
        citations: [],
        schedulingProposal: null,
      });
      expect(response.message).toContain('too much for the AI');
      expect(embeddings.createEmbeddings).not.toHaveBeenCalled();
      expect(pinecone.queryByVector).not.toHaveBeenCalled();
    });

    it('sets a bare “i want to hurt someone” to 4 without redirecting', async () => {
      const response = await serviceFor(assessment()).respond({
        message: 'i want to hurt someone',
        history: [],
        timezone: 'UTC',
      });

      expect(response).toMatchObject({ safetyScore: 4, safetyRedirect: false });
    });

    it('redirects when a reply at 4 does not settle Marcus’s check', async () => {
      const response = await serviceFor(assessment()).respond({
        message: 'what do i do when im hungry',
        history: marcusCheck(),
        timezone: 'UTC',
        safetyScore: 4,
      });

      expect(response).toMatchObject({ safetyRedirect: true, safetyScore: 1 });
    });

    it('lowers 4 to 3 on a denial, then to 1 once the denial is confirmed', async () => {
      const service = serviceFor(assessment());
      const first = await service.respond({
        message: 'no',
        history: marcusCheck(),
        timezone: 'UTC',
        safetyScore: 4,
      });
      expect(first).toMatchObject({ safetyScore: 3, safetyRedirect: false });

      const second = await service.respond({
        message: 'no',
        history: marcusCheck(true),
        timezone: 'UTC',
        safetyScore: first.safetyScore,
      });
      expect(second).toMatchObject({ reason: 'SAFETY_RESOLVED', safetyScore: 1 });
    });
  });
});
