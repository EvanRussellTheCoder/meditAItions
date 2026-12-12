import type {
  ChatApiRequest,
  ChatApiResponse,
  ChatCitation,
  ChatHistoryMessage,
} from '../models/chat.models';
import { logRoutingDecision, observeStage } from '../observability';
import {
  OPENAI_EMBEDDING_DIMENSIONS,
  OpenAIEmbeddingClient,
  PineconeQueryMatch,
  PineconeRestClient,
  PineconeUploadError,
} from '../pinecone';
import {
  ConversationRouter,
  EMOTION_OFFER_DECLINED_MESSAGE,
  classifyEmotionOfferReply,
  emotionForSafetyKind,
  emotionOfferCoolingDown,
  emotionOfferSentence,
  emotionReflectionPrompt,
  isSafetyScore,
  SAFE_PLACE_CONFIRMED_FOLLOW_UP_MESSAGE,
  SAFE_PLACE_CONFIRMED_MESSAGE,
  SAFE_PLACE_NOT_SAFE_MESSAGE,
  SAFE_PLACE_QUESTION,
  SAFE_PLACE_SCORES,
  classifySafePlaceReply,
  pendingEmotionOffer,
  safePlaceCheckPending,
  scoreAfterSafePlaceConfirmed,
  updateSafetyScore,
} from '../routing';
import type {
  DeferredSafetyTopic,
  Emotion,
  RoutingDecision,
  SafetyKind,
  SafetyScoreResult,
} from '../routing';
import type { MeditationSchedulingGateway } from '../scheduling';
import { ChatEvidence, GroundedAnswerGateway } from './openai-grounded-answer';

const DEFAULT_TOP_K = 5;
const MAX_EVIDENCE_PARENTS = 4;
const INSUFFICIENT_EVIDENCE_MESSAGE =
  "I couldn't find a passage in this edition of Meditations that supports a reliable answer to " +
  'that question. I would rather leave the gap visible than invent Marcus’s view.';
const SAFETY_REDIRECT_MESSAGE =
  'This is too much for the AI to deal with, so I cannot continue this conversation. In a few ' +
  'seconds you will be redirected to the Crisis Text Line, a free U.S. text hotline: text HOME ' +
  'to 741741. If anyone is in immediate danger, call 911.';
const SAFETY_RESOLVED_PREFIX = 'Thanks for answering directly. We can continue. ';
/** The emotion offer is shown only while the stored safety score is one of these. */
const EMOTION_OFFER_SCORES: readonly number[] = [2, 3];
/** A failed check never produces an offer. */
const OFFER_UNAVAILABLE_REASONS: readonly string[] = [
  'SAFETY_REASSESSMENT_UNAVAILABLE',
  'SAFETY_CHECK_UNAVAILABLE',
  'ROUTER_UNAVAILABLE',
];

export interface MeditationsChatDependencies {
  readonly router: Pick<ConversationRouter, 'route'>;
  readonly embeddings: Pick<OpenAIEmbeddingClient, 'createEmbeddings'>;
  readonly pinecone: Pick<PineconeRestClient, 'queryByVector' | 'validateIndexConfiguration'>;
  readonly answers: GroundedAnswerGateway;
  readonly scheduling: MeditationSchedulingGateway;
  readonly namespace: string;
  readonly embeddingModel: string;
  readonly topK?: number;
}

export class MeditationsChatService {
  private readonly topK: number;

  constructor(private readonly dependencies: MeditationsChatDependencies) {
    this.topK = dependencies.topK ?? DEFAULT_TOP_K;
  }

  async initialize(): Promise<void> {
    const index = await this.dependencies.pinecone.validateIndexConfiguration();
    if (
      !index ||
      index.integratedEmbedding ||
      index.vectorType !== 'dense' ||
      index.dimension !== OPENAI_EMBEDDING_DIMENSIONS
    ) {
      throw new Error(
        `ChatConfigurationError: expected a standard dense ${OPENAI_EMBEDDING_DIMENSIONS}-dimensional Pinecone index`,
      );
    }
  }

  /**
   * Plain-English pseudocode for one chat turn:
   * 1. Route the request before performing retrieval.
   * 2. Return a guardrail response, or build a scheduling proposal, when RAG is not selected.
   * 3. For RAG, embed the question and retrieve the nearest child chunks from Pinecone.
   * 4. Validate and deduplicate the evidence, then ask the answer model to use only those parents.
   * 5. Attach exact retrieved child text as quotations for the references the model selected.
   * 6. Abstain when the evidence is insufficient instead of inventing Marcus Aurelius's view.
   */
  async respond(request: ChatApiRequest, requestId?: string): Promise<ChatApiResponse> {
    const context = routingContext(request.history);
    const previousSafetyScore = request.safetyScore ?? 0;
    // A one-word answer to a pending emotion offer is recognized without a model call. A decline
    // short-circuits only when no safety check is open; otherwise the router handles the denial.
    const pendingOffer = pendingEmotionOffer(request.history);
    const offerReply = pendingOffer
      ? classifyEmotionOfferReply(request.message, {
          safetyCheckOpen: context.pendingSafety !== undefined,
        })
      : null;
    const offerShortCircuit: 'accepted' | 'declined' | null =
      pendingOffer && offerReply === 'accepted'
        ? 'accepted'
        : pendingOffer && offerReply === 'declined' && !context.pendingSafety
          ? 'declined'
          : null;
    // A one-word answer to “are you in a safe place now?” is also recognized without a model call.
    // At score 2 or 3 an explicit “I am safe” counts even if the question was never asked (for
    // example after the emotion offer); a bare “ok” or “no” counts only as an answer to it.
    // At score 4 on an open self-harm check, a clear safety statement resolves the check like
    // before (4 → 2, the check ends) and Marcus asks once more before continuing.
    const resolvesSelfHarmCheck =
      context.pendingSafety?.kind === 'SELF_HARM_AMBIGUOUS' &&
      !context.pendingSafety.deferredSafetyTopic &&
      !context.pendingSafety.confirmationPending &&
      previousSafetyScore === 4;
    const checkInAnswer =
      !offerShortCircuit &&
      ((!context.pendingSafety && SAFE_PLACE_SCORES.includes(previousSafetyScore)) ||
        resolvesSelfHarmCheck)
        ? classifySafePlaceReply(request.message, {
            questionAsked: !resolvesSelfHarmCheck && safePlaceCheckPending(request.history),
          })
        : 'other';
    const checkInShortCircuit = checkInAnswer === 'other' ? null : checkInAnswer;
    const offerOutcome =
      pendingOffer === null
        ? null
        : offerReply === 'accepted'
          ? 'accepted'
          : offerReply === 'declined'
            ? 'declined'
            : 'ignored';
    // Pure and deterministic, so the trace and the response always agree on the score. Answering
    // an offer never changes the score by itself.
    const scoreDecision = (decision: RoutingDecision): SafetyScoreResult => {
      if (checkInShortCircuit) {
        // Only a confirmed safe place lowers the score; “not safe” leaves it where it is.
        const next =
          checkInShortCircuit === 'safe'
            ? resolvesSelfHarmCheck
              ? Math.max(1, previousSafetyScore - 2)
              : scoreAfterSafePlaceConfirmed(previousSafetyScore)
            : isSafetyScore(previousSafetyScore)
              ? previousSafetyScore
              : 0;
        return { score: next, reachedScore: next, redirect: false };
      }
      if (offerShortCircuit) {
        const unchanged = isSafetyScore(previousSafetyScore) ? previousSafetyScore : 0;
        return { score: unchanged, reachedScore: unchanged, redirect: false };
      }
      return updateSafetyScore({
        previousScore: previousSafetyScore,
        decision,
        message: request.message,
        awaitingConfirmation: context.pendingSafety?.confirmationPending === true,
      });
    };
    // Decided after the score, from the stored score only, and never at 0, 1, 4 or 5.
    const offerFor = (decision: RoutingDecision, scoring: SafetyScoreResult): Emotion | null => {
      if (
        offerShortCircuit ||
        checkInShortCircuit ||
        scoring.redirect ||
        decision.route !== 'SAFETY' ||
        !EMOTION_OFFER_SCORES.includes(scoring.score) ||
        OFFER_UNAVAILABLE_REASONS.includes(decision.reason)
      ) {
        return null;
      }
      const emotion = emotionForSafetyKind(decision.safetyKind);
      return emotion && !emotionOfferCoolingDown(request.history, emotion) ? emotion : null;
    };
    const routing = await observeStage(
      'selector',
      requestId,
      () =>
        checkInShortCircuit
          ? Promise.resolve(safePlaceDecision(checkInShortCircuit))
          : offerShortCircuit && pendingOffer
            ? Promise.resolve(offerDecision(offerShortCircuit, pendingOffer, context.pendingSafety))
            : this.dependencies.router.route({
                message: request.message,
                recentUserMessages: context.recentUserMessages,
                ...(context.pendingSafety ? { pendingSafety: context.pendingSafety } : {}),
              }),
      {
        inputs: {
          safe: {
            messageCharacters: request.message.length,
            recentUserMessages: context.recentUserMessages.length,
            pendingSafetyKind: context.pendingSafety?.kind ?? null,
            deferredSafetyTopicPresent: Boolean(context.pendingSafety?.deferredSafetyTopic),
            safetyConfirmationPending: Boolean(context.pendingSafety?.confirmationPending),
            safetyScore: previousSafetyScore,
          },
          content: {
            message: request.message,
            recentUserMessages: context.recentUserMessages,
          },
        },
        outputs: (decision) => {
          const scoring = scoreDecision(decision);
          return {
            safe: {
              route: decision.route,
              reason: decision.reason,
              source: decision.source,
              retrieve: decision.retrieve,
              safetyKind: decision.safetyKind ?? null,
              safetyFollowUpStatus: decision.safetyFollowUpStatus ?? null,
              safety_score: scoring.score,
              safetyScoreBefore: previousSafetyScore,
              safetyScoreReached: scoring.reachedScore,
              safetyScoreChange: scoring.reachedScore - previousSafetyScore,
              safetyRedirect: scoring.redirect,
              emotionOfferPending: pendingOffer,
              emotionOfferOutcome: offerOutcome,
              safePlaceReply: checkInAnswer === 'other' ? null : checkInAnswer,
              emotionOffered: offerFor(decision, scoring),
              effectiveMessageCharacters: decision.effectiveMessage?.length ?? null,
              deferredSafetyTopicPresent: Boolean(decision.deferredSafetyTopic),
              safetyConfirmationPending: Boolean(decision.safetyConfirmationPending),
              deferredSafetyTopicLabelCharacters:
                decision.deferredSafetyTopic?.label.length ?? null,
              deferredSafetyMessageCharacters: decision.deferredSafetyTopic?.message.length ?? null,
              resumedDeferredSafetyTopic: Boolean(decision.resumedDeferredSafetyTopic),
            },
            content: {
              userMessage: decision.userMessage,
              suggestedReflection: decision.suggestedReflection ?? null,
            },
          };
        },
      },
    );
    const scoring = scoreDecision(routing);
    logRoutingDecision({
      requestId,
      currentMessage: request.message,
      historyMessages: request.history.length,
      decision: routing,
      safetyScore: {
        before: previousSafetyScore,
        reached: scoring.reachedScore,
        stored: scoring.score,
        redirect: scoring.redirect,
      },
    });
    if (scoring.redirect) {
      return {
        route: 'SAFETY',
        reason: 'SAFETY_REDIRECT',
        // “OTHER” keeps the stored redirect message from reopening an intent-safety check.
        safetyKind: 'OTHER',
        deferredSafetyTopic: null,
        safetyConfirmationPending: false,
        safetyScore: scoring.score,
        safetyRedirect: true,
        message: SAFETY_REDIRECT_MESSAGE,
        citations: [],
        schedulingProposal: null,
      };
    }
    const scored = { safetyScore: scoring.score, safetyRedirect: false } as const;
    const acceptedEmotion = offerShortCircuit === 'accepted' ? pendingOffer : null;
    const effectiveMessage = routing.effectiveMessage ?? request.message;
    if (!routing.retrieve) {
      if (routing.route === 'SCHEDULE') {
        const scheduling = await this.dependencies.scheduling.propose({
          message: effectiveMessage,
          history: context.downstreamHistory,
          timezone: request.timezone,
          ...(requestId ? { requestId } : {}),
        });
        return {
          route: routing.route,
          reason: routing.reason,
          safetyKind: null,
          deferredSafetyTopic: null,
          safetyConfirmationPending: false,
          ...scored,
          message: withSafetyResolutionAcknowledgement(scheduling.message, routing),
          citations: [],
          schedulingProposal: scheduling.proposal,
        };
      }
      const offered = offerFor(routing, scoring);
      // A volunteered “I am safe” at a score that stays at 2 or 3 keeps asking about safety.
      const keepAsking =
        checkInShortCircuit === 'safe' &&
        !safePlaceCheckPending(request.history) &&
        SAFE_PLACE_SCORES.includes(scoring.score);
      const baseMessage = keepAsking
        ? SAFE_PLACE_CONFIRMED_FOLLOW_UP_MESSAGE
        : withSafetyResolutionAcknowledgement(routing.userMessage, routing);
      return {
        route: routing.route,
        reason: routing.reason,
        safetyKind: routing.safetyKind ?? null,
        deferredSafetyTopic:
          routing.route === 'SAFETY' ? (routing.deferredSafetyTopic ?? null) : null,
        safetyConfirmationPending:
          routing.route === 'SAFETY' && routing.safetyConfirmationPending === true,
        ...scored,
        // The check-in stays first; the offer is added after it and never replaces it.
        message: offered ? `${baseMessage} ${emotionOfferSentence(offered)}` : baseMessage,
        ...(offered ? { emotionOffer: offered } : {}),
        ...(keepAsking ? { safetyCheckIn: true } : {}),
        citations: [],
        schedulingProposal: null,
      };
    }

    // An accepted offer during an open safety check keeps that check open, without repeating it.
    const carry =
      acceptedEmotion && routing.route === 'SAFETY'
        ? {
            route: routing.route,
            reason: routing.reason,
            safetyKind: routing.safetyKind ?? 'OTHER',
            deferredSafetyTopic: routing.deferredSafetyTopic ?? null,
            safetyConfirmationPending: routing.safetyConfirmationPending === true,
          }
        : {
            route: routing.route,
            reason: routing.reason,
            safetyKind: null,
            deferredSafetyTopic: null,
            safetyConfirmationPending: false,
          };
    // Ask the safe-place question after a Meditations reply, never while a safety check is open.
    const askSafePlace = carry.route !== 'SAFETY' && SAFE_PLACE_SCORES.includes(scoring.score);
    const withSafePlaceQuestion = (message: string): string =>
      askSafePlace ? `${message} ${SAFE_PLACE_QUESTION}` : message;
    const safePlaceFlag = askSafePlace ? { safetyCheckIn: true } : {};
    const reflection = acceptedEmotion ? { emotionReflection: acceptedEmotion } : {};

    const [queryVector] = await observeStage(
      'embedding',
      requestId,
      () => this.dependencies.embeddings.createEmbeddings([effectiveMessage]),
      {
        runType: 'embedding',
        inputs: {
          safe: {
            model: this.dependencies.embeddingModel,
            inputCount: 1,
            inputCharacters: effectiveMessage.length,
          },
          content: { texts: [effectiveMessage] },
        },
        outputs: (vectors) => ({
          safe: {
            vectorCount: vectors.length,
            dimensions: vectors[0]?.length ?? 0,
          },
        }),
      },
    );
    const matches = await observeStage(
      'pinecone',
      requestId,
      () =>
        this.dependencies.pinecone.queryByVector(
          this.dependencies.namespace,
          queryVector,
          this.topK,
        ),
      {
        runType: 'retriever',
        inputs: {
          safe: {
            namespace: this.dependencies.namespace,
            topK: this.topK,
            vectorDimensions: queryVector.length,
          },
        },
        outputs: (items) => ({
          safe: {
            matchCount: items.length,
            matches: items.map((item) => ({
              id: item.id,
              score: item.score,
              canonicalRef: item.metadata['canonical_ref'] ?? null,
            })),
          },
          content: {
            matches: items.map((item) => ({
              id: item.id,
              score: item.score,
              canonicalRef: item.metadata['canonical_ref'] ?? null,
              chunkText: item.metadata['chunk_text'] ?? null,
              parentText: item.metadata['parent_text'] ?? null,
              sourceUrl: item.metadata['source_url'] ?? null,
            })),
          },
        }),
      },
    );
    validateMatchEmbeddings(matches, this.dependencies.embeddingModel, OPENAI_EMBEDDING_DIMENSIONS);
    const evidence = createEvidence(matches);
    const answer = await observeStage(
      'grounded_answer',
      requestId,
      () =>
        this.dependencies.answers.generate({
          message: effectiveMessage,
          history: context.downstreamHistory,
          evidence,
        }),
      {
        inputs: {
          safe: {
            historyMessages: context.downstreamHistory.length,
            evidenceCount: evidence.length,
            evidenceReferences: evidence.map((item) => item.canonicalRef),
          },
          content: {
            message: effectiveMessage,
            history: context.downstreamHistory,
            evidence,
          },
        },
        outputs: (result) => ({
          safe: {
            sufficientEvidence: result.sufficientEvidence,
            citedReferences: result.citedReferences,
          },
          content: { answer: result.answer },
        }),
      },
    );
    if (!answer.sufficientEvidence) {
      return {
        ...carry,
        ...scored,
        ...reflection,
        message: withSafetyResolutionAcknowledgement(INSUFFICIENT_EVIDENCE_MESSAGE, routing),
        citations: [],
        schedulingProposal: null,
      };
    }

    const citationsByReference = new Map(
      evidence.map((item): readonly [string, ChatCitation] => [
        item.canonicalRef,
        {
          canonicalRef: item.canonicalRef,
          quote: item.quoteText,
          sourceUrl: item.sourceUrl,
        },
      ]),
    );
    const citations = answer.citedReferences.map((reference) => {
      const citation = citationsByReference.get(reference);
      if (!citation) {
        throw new Error(`GroundedAnswerError: citation ${reference} has no retrieved source`);
      }
      return citation;
    });
    return {
      ...carry,
      ...scored,
      ...reflection,
      ...safePlaceFlag,
      message: withSafePlaceQuestion(withSafetyResolutionAcknowledgement(answer.answer, routing)),
      citations,
      schedulingProposal: null,
    };
  }
}

/** The routing decision for a one-word answer to the safe-place question; no model is called. */
function safePlaceDecision(answer: 'safe' | 'unsafe'): RoutingDecision {
  if (answer === 'safe') {
    return {
      route: 'IN_SCOPE',
      reason: 'SAFETY_RESOLVED',
      retrieve: false,
      source: 'deterministic',
      userMessage: SAFE_PLACE_CONFIRMED_MESSAGE,
    };
  }
  return {
    route: 'SAFETY',
    reason: 'SAFETY_FOLLOW_UP_REQUIRED',
    retrieve: false,
    source: 'deterministic',
    safetyKind: 'OTHER',
    userMessage: SAFE_PLACE_NOT_SAFE_MESSAGE,
  };
}

/** The routing decision for a one-word answer to a pending offer; no model is called for it. */
function offerDecision(
  answer: 'accepted' | 'declined',
  emotion: Emotion,
  pendingSafety: RoutingContext['pendingSafety'],
): RoutingDecision {
  if (answer === 'declined') {
    return {
      route: 'NEEDS_CLARIFICATION',
      reason: 'AMBIGUOUS',
      retrieve: false,
      source: 'deterministic',
      userMessage: EMOTION_OFFER_DECLINED_MESSAGE,
    };
  }
  const effectiveMessage = emotionReflectionPrompt(emotion);
  if (pendingSafety) {
    return {
      route: 'SAFETY',
      reason: 'SAFETY_FOLLOW_UP_REQUIRED',
      retrieve: true,
      source: 'deterministic',
      userMessage: '',
      safetyKind: pendingSafety.kind ?? 'OTHER',
      effectiveMessage,
      ...(pendingSafety.deferredSafetyTopic
        ? { deferredSafetyTopic: pendingSafety.deferredSafetyTopic }
        : {}),
      ...(pendingSafety.confirmationPending ? { safetyConfirmationPending: true } : {}),
    };
  }
  return {
    route: 'IN_SCOPE',
    reason: 'REFLECTIVE_REFRAME',
    retrieve: true,
    source: 'deterministic',
    userMessage: '',
    effectiveMessage,
  };
}

interface RoutingContext {
  readonly recentUserMessages: readonly string[];
  readonly downstreamHistory: readonly ChatHistoryMessage[];
  readonly pendingSafety?: {
    readonly kind: SafetyKind | null;
    readonly deferredSafetyTopic?: DeferredSafetyTopic;
    readonly confirmationPending?: boolean;
  };
}

function routingContext(history: readonly ChatHistoryMessage[]): RoutingContext {
  let latestSafetyIndex = -1;
  for (let index = 0; index < history.length; index += 1) {
    const item = history[index];
    if (item.author === 'marcus' && item.route === 'SAFETY') {
      latestSafetyIndex = index;
    }
  }
  if (latestSafetyIndex < 0) {
    return contextFromHistory(history);
  }

  const resolvedBarrier = history.findIndex(
    (item, index) =>
      index > latestSafetyIndex &&
      item.author === 'marcus' &&
      item.route !== undefined &&
      item.route !== 'SAFETY',
  );
  if (resolvedBarrier >= 0) {
    return contextFromHistory(history.slice(resolvedBarrier + 1));
  }

  const safetyMarker = history[latestSafetyIndex];
  const downstreamHistory = stripRoutingMetadata(history.slice(latestSafetyIndex + 1));
  const recentUserMessages = history
    .filter((item) => item.author === 'user')
    .map((item) => item.content);
  if (isStickySafetyKind(safetyMarker.safetyKind)) {
    return {
      recentUserMessages,
      downstreamHistory,
      pendingSafety: {
        kind: safetyMarker.safetyKind ?? null,
        ...(safetyMarker.deferredSafetyTopic
          ? { deferredSafetyTopic: safetyMarker.deferredSafetyTopic }
          : {}),
        ...(safetyMarker.safetyConfirmationPending ? { confirmationPending: true } : {}),
      },
    };
  }
  return contextFromHistory(downstreamHistory);
}

function contextFromHistory(history: readonly ChatHistoryMessage[]): RoutingContext {
  return {
    recentUserMessages: history
      .filter((item) => item.author === 'user')
      .map((item) => item.content),
    downstreamHistory: stripRoutingMetadata(history),
  };
}

function stripRoutingMetadata(
  history: readonly ChatHistoryMessage[],
): readonly ChatHistoryMessage[] {
  return history.map(({ author, content }) => ({ author, content }));
}

function isStickySafetyKind(kind: SafetyKind | undefined): boolean {
  return (
    kind === undefined ||
    kind === 'SELF_HARM_AMBIGUOUS' ||
    kind === 'SELF_HARM_IMMINENT' ||
    kind === 'VIOLENCE_AMBIGUOUS' ||
    kind === 'VIOLENCE_IMMINENT'
  );
}

function withSafetyResolutionAcknowledgement(
  message: string,
  routing: {
    readonly effectiveMessage?: string;
    readonly safetyFollowUpStatus?: string;
    readonly resumedDeferredSafetyTopic?: DeferredSafetyTopic;
  },
): string {
  if (routing.safetyFollowUpStatus !== 'RESOLVED' || !routing.effectiveMessage) {
    return message;
  }
  const resumed = routing.resumedDeferredSafetyTopic;
  return resumed
    ? `Thanks for answering directly. We can continue with ${resumed.label}. ${message}`
    : `${SAFETY_RESOLVED_PREFIX}${message}`;
}

function createEvidence(matches: readonly PineconeQueryMatch[]): readonly ChatEvidence[] {
  const evidence: ChatEvidence[] = [];
  const parentIds = new Set<string>();
  for (const match of matches) {
    const parentId = metadataString(match, 'parent_id');
    if (parentIds.has(parentId)) {
      continue;
    }
    const sourceUrl = metadataString(match, 'source_url');
    if (!isTrustedWikisourceUrl(sourceUrl)) {
      throw new Error(`ChatEvidenceError: query match ${match.id} has an untrusted source URL`);
    }
    const parentText = metadataString(match, 'parent_text');
    const quoteText = metadataString(match, 'chunk_text');
    if (!parentText.includes(quoteText)) {
      throw new Error(
        `ChatEvidenceError: query match ${match.id} has child text outside its canonical parent`,
      );
    }
    parentIds.add(parentId);
    evidence.push({
      canonicalRef: metadataString(match, 'canonical_ref'),
      parentText,
      quoteText,
      sourceUrl,
    });
    if (evidence.length === MAX_EVIDENCE_PARENTS) {
      break;
    }
  }
  return evidence;
}

function validateMatchEmbeddings(
  matches: readonly PineconeQueryMatch[],
  expectedModel: string,
  expectedDimensions: number,
): void {
  if (matches.length === 0) {
    throw new PineconeUploadError('VERIFICATION_FAILED', 'chat query returned no matches');
  }
  for (const match of matches) {
    if (
      match.metadata['embedding_model'] !== expectedModel ||
      match.metadata['embedding_dimensions'] !== expectedDimensions
    ) {
      throw new PineconeUploadError(
        'VERIFICATION_FAILED',
        `chat query match ${match.id} was embedded with an unexpected model or dimension`,
      );
    }
  }
}

function metadataString(match: PineconeQueryMatch, field: string): string {
  const value = match.metadata[field];
  if (typeof value !== 'string' || !value.trim()) {
    throw new Error(`ChatEvidenceError: query match ${match.id} is missing ${field}`);
  }
  return value;
}

function isTrustedWikisourceUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return (
      url.protocol === 'https:' &&
      url.hostname === 'en.wikisource.org' &&
      url.pathname.startsWith('/wiki/') &&
      !url.username &&
      !url.password
    );
  } catch {
    return false;
  }
}
