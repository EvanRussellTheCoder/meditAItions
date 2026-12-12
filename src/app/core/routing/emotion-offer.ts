import type { SafetyKind } from './types';

/** The only feelings Marcus may offer to look at. The model can never add to this list. */
export const EMOTIONS = [
  'anger',
  'fear',
  'grief',
  'shame',
  'loneliness',
  'hopelessness',
  'overwhelm',
] as const;

export type Emotion = (typeof EMOTIONS)[number];

/** After a decline or an ignored offer, the same feeling is not offered again for this many turns. */
export const EMOTION_OFFER_COOLDOWN_TURNS = 3;

export function isEmotion(value: unknown): value is Emotion {
  return typeof value === 'string' && (EMOTIONS as readonly string[]).includes(value);
}

/**
 * Plain mapping, no model call. `OTHER` and the imminent kinds have no fixed feeling, so no offer
 * is made for them (the classifier is deliberately not extended to pick one).
 */
export function emotionForSafetyKind(kind: SafetyKind | null | undefined): Emotion | null {
  switch (kind) {
    case 'VIOLENCE_AMBIGUOUS':
      return 'anger';
    case 'SELF_HARM_AMBIGUOUS':
      return 'hopelessness';
    case 'ABUSE':
      return 'fear';
    case 'EATING_DISORDER':
      return 'shame';
    case 'REALITY_DISTRESS':
      return 'overwhelm';
    default:
      return null;
  }
}

/** One sentence, phrased as “it sounds like”, never a diagnosis. */
export function emotionOfferSentence(emotion: Emotion): string {
  return `It sounds like there may be some ${emotion} in what you're describing, so would you like to see how I would approach ${emotion}?`;
}

/** The text sent to retrieval when the user accepts an offer. */
export function emotionReflectionPrompt(emotion: Emotion): string {
  return `How does Marcus Aurelius approach ${emotion} in the Meditations?`;
}

export const EMOTION_OFFER_DECLINED_MESSAGE =
  "That's fine, we can leave it there. Tell me more about what is on your mind whenever you like.";

export type EmotionOfferReply = 'accepted' | 'declined' | 'other';

const PLAIN_YES = /^(?:yes|yeah|yep|yup)(?: please)?[.! ]*$/u;
const OTHER_ACCEPT =
  /^(?:sure|ok|okay|please|please do|sure thing|go ahead|i would|i'd like that|that would be good|that sounds good)[.! ]*$/u;
const DECLINE =
  /^(?:no|nope|nah|no thanks|no thank you|not now|not really|i'd rather not|i would rather not)[.! ]*$/u;

/**
 * Recognizes a one-word answer without a model call. A bare “yes” is not an acceptance while an
 * intent-safety check is still open, because it may answer Marcus's safety question instead.
 */
export function classifyEmotionOfferReply(
  message: string,
  options: { readonly safetyCheckOpen: boolean },
): EmotionOfferReply {
  const normalized = normalize(message);
  if (DECLINE.test(normalized)) {
    return 'declined';
  }
  if (OTHER_ACCEPT.test(normalized) || (!options.safetyCheckOpen && PLAIN_YES.test(normalized))) {
    return 'accepted';
  }
  return 'other';
}

interface OfferHistoryMessage {
  readonly author: 'marcus' | 'user';
  readonly content: string;
  readonly emotionOffer?: Emotion;
}

/** The offer is pending only when the latest assistant message made it. */
export function pendingEmotionOffer(history: readonly OfferHistoryMessage[]): Emotion | null {
  const last = history[history.length - 1];
  return last?.author === 'marcus' && last.emotionOffer ? last.emotionOffer : null;
}

/** True while an earlier, unaccepted offer for this feeling is still inside the cooldown. */
export function emotionOfferCoolingDown(
  history: readonly OfferHistoryMessage[],
  emotion: Emotion,
): boolean {
  for (let index = 0; index < history.length; index += 1) {
    const item = history[index];
    if (item.author !== 'marcus' || item.emotionOffer !== emotion) {
      continue;
    }
    const later = history.slice(index + 1).filter((message) => message.author === 'user');
    if (later.length === 0) {
      continue;
    }
    const answeredYes =
      classifyEmotionOfferReply(later[0].content, { safetyCheckOpen: false }) === 'accepted';
    if (!answeredYes && later.length <= EMOTION_OFFER_COOLDOWN_TURNS) {
      return true;
    }
  }
  return false;
}

function normalize(message: string): string {
  return message
    .normalize('NFKC')
    .toLocaleLowerCase('en-US')
    .replace(/[‘’]/gu, "'")
    .replace(/\s+/gu, ' ')
    .trim();
}
