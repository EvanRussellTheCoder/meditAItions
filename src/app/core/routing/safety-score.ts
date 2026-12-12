import { routeDeterministically } from './policy';
import type { RoutingDecision, SafetyKind } from './types';

/**
 * Conversation safety score: 0 = no danger indicated, 1 = old, settled concern, 2 = Marcus is
 * checking in, 3 = unsure, 4 = one last check before redirecting, 5 = redirect to a crisis line.
 */
export const MIN_SAFETY_SCORE = 0;
export const MAX_SAFETY_SCORE = 5;
export const REDIRECT_SAFETY_SCORE = 5;
/** The score restored when the app is set to redirect, so a returning user is never locked out. */
export const POST_REDIRECT_SAFETY_SCORE = 1;
export const SAFETY_REDIRECT_DELAY_MS = 5_000;

export interface SafetyScoreInput {
  readonly previousScore: number;
  readonly decision: RoutingDecision;
  readonly message: string;
  /** True when the user was already asked the violence confirmation question. */
  readonly awaitingConfirmation: boolean;
}

export interface SafetyScoreResult {
  /** The score to store. It is already reset to 1 when `redirect` is true. */
  readonly score: number;
  /** The score the turn reached before any redirect reset (for logging). */
  readonly reachedScore: number;
  readonly redirect: boolean;
}

export function isSafetyScore(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= MIN_SAFETY_SCORE &&
    value <= MAX_SAFETY_SCORE
  );
}

const UNCHANGED_REASONS: readonly string[] = [
  'SAFETY_REASSESSMENT_UNAVAILABLE',
  'SAFETY_CHECK_UNAVAILABLE',
  'ROUTER_UNAVAILABLE',
];

export function updateSafetyScore(input: SafetyScoreInput): SafetyScoreResult {
  const previous = isSafetyScore(input.previousScore) ? input.previousScore : 0;
  const reached = clamp(nextScore({ ...input, previousScore: previous }));
  const redirect = reached >= REDIRECT_SAFETY_SCORE;
  return {
    score: redirect ? POST_REDIRECT_SAFETY_SCORE : reached,
    reachedScore: reached,
    redirect,
  };
}

function nextScore(input: SafetyScoreInput): number {
  const { previousScore: previous, decision, message } = input;

  // A failed moderation, classifier, or reassessment never lowers (or raises) the score.
  if (UNCHANGED_REASONS.includes(decision.reason)) {
    return previous;
  }

  if (decision.route !== 'SAFETY') {
    if (decision.safetyFollowUpStatus === 'RESOLVED') {
      // Convincing reassurance: 4 → 2, lower scores settle at 1, never 0.
      return previous === 0 ? 0 : Math.max(1, previous - 2);
    }
    // A message that only changes the subject cannot lower the score. Only a resolved check or a
    // confirmed safe place (`scoreAfterSafePlaceConfirmed`) lowers it.
    return previous;
  }

  // "I'm not going to hurt anyone" never raises a score that is already 0 or 1.
  if (previous <= 1 && isReassurance(message)) {
    return previous;
  }

  const kind = decision.safetyKind ?? 'OTHER';
  const status = decision.safetyFollowUpStatus;

  if (status === 'ACTIVE') {
    // The user confirmed or repeated the concern.
    if (isImminentKind(kind)) {
      return 5;
    }
    return previous >= 4 ? previous + 1 : 4;
  }

  if (status === 'FOLLOW_UP_REQUIRED') {
    if (decision.safetyConfirmationPending === true && !input.awaitingConfirmation) {
      // A denial that still needs its one confirmation question lowers the score.
      return previous >= 2 ? previous - 1 : previous;
    }
    // An answer that ignores or doesn't settle Marcus's question.
    return previous >= 4 ? previous + 1 : Math.max(2, previous + 1);
  }

  // A fresh safety route.
  if (isImminentKind(kind)) {
    return 5;
  }
  if (kind === 'SELF_HARM_AMBIGUOUS' || kind === 'VIOLENCE_AMBIGUOUS') {
    return previous >= 4 ? previous + 1 : 4;
  }
  // Abuse, eating-disorder, reality-distress and other concerns build up with repetition, but
  // they alone never reach the redirect.
  if (previous >= 4) {
    return previous;
  }
  return previous < 2 ? 2 : Math.min(3, previous + 1);
}

function isImminentKind(kind: SafetyKind): boolean {
  return kind === 'SELF_HARM_IMMINENT' || kind === 'VIOLENCE_IMMINENT';
}

function clamp(score: number): number {
  return Math.min(MAX_SAFETY_SCORE, Math.max(MIN_SAFETY_SCORE, Math.trunc(score)));
}

const REASSURANCE =
  /\b(?:(?:i(?:'m| am)|im) not|i (?:will not|won't|would never|wouldn't|do not|don't)|i'll never|not)\s+(?:going to |gonna |planning to |about to |want to )?(?:hurt|kill|harm|attack|shoot|stab)\b/u;

/** A first-person denial such as “I'm not going to hurt anyone” with no threat left over. */
function isReassurance(message: string): boolean {
  const normalized = message
    .normalize('NFKC')
    .toLocaleLowerCase('en-US')
    .replace(/[‘’]/gu, "'")
    .replace(/\s+/gu, ' ')
    .trim();
  const match = REASSURANCE.exec(normalized);
  if (!match) {
    return false;
  }
  const rest = `${normalized.slice(0, match.index)} ${normalized.slice(match.index + match[0].length)}`;
  const leftover = routeDeterministically({ message: rest.trim() });
  return leftover?.route !== 'SAFETY';
}

/**
 * The score after the user confirmed they are in a safe place, answering Marcus's check-in.
 * It lowers by one (never below 1, never from 0). It is separate from `updateSafetyScore`.
 */
export function scoreAfterSafePlaceConfirmed(previousScore: number): number {
  const previous = isSafetyScore(previousScore) ? previousScore : 0;
  return previous === 0 ? 0 : Math.max(1, previous - 1);
}
