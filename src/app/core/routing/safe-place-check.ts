import { routeDeterministically } from './policy';

/** Appended to a Meditations reply while the safety score is 2 or 3. */
export const SAFE_PLACE_QUESTION = 'Just to make sure, are you in a safe place now?';
export const SAFE_PLACE_SCORES: readonly number[] = [2, 3];

export const SAFE_PLACE_CONFIRMED_MESSAGE =
  "I'm glad to hear it. We can keep going whenever you're ready. What is on your mind?";
export const SAFE_PLACE_NOT_SAFE_MESSAGE =
  "I'm sorry you are not safe right now. If you or anyone is in immediate danger, call 911. " +
  'You can also text HOME to 741741 to reach the Crisis Text Line, a free U.S. text hotline. ' +
  'Are you able to get to a safer place, or to someone you trust?';

export const SAFE_PLACE_CONFIRMED_FOLLOW_UP_MESSAGE = `I'm glad to hear it. ${SAFE_PLACE_QUESTION}`;

export type SafePlaceReply = 'safe' | 'unsafe' | 'other';

const UNSAFE =
  /^(?:no|nope|nah|not really|not yet|i(?:'m| am| a?m) not (?:safe|ok|okay)(?: right now| yet)?|(?:i )?(?:do not|don't) feel safe|no,? (?:i(?:'m| am)|im) not(?: safe)?)[.! ]*$/u;
const SAFE =
  /^(?:yes|yeah|yep|yup|ok|okay|safe|i(?:'m| am| a?m) (?:safe|ok|okay|fine|good)(?: now| here| right now)?|yes,? (?:i(?:'m| am)|im) (?:safe|ok|okay)(?: now)?|(?:i )?feel safe(?: now)?)[.! ]*$/u;

/** A clear statement of safety that needs no question before it, such as “I am safe”. */
const EXPLICIT_SAFE =
  /^(?:(?:yes|yeah|yep|ok|okay)[, ]+)?(?:(?:i(?:'m| am)|im) (?:safe|in a safe place|safe and (?:ok|okay|fine|sound))|i feel safe)(?: now| here| right now| at the moment)?(?: thanks| thank you)?[.! ]*$/u;

/**
 * Short answers only, so no model call is needed. Anything longer is routed normally. Without a
 * pending question, only an explicit “I am safe” counts, never a bare “ok” or “no”.
 */
export function classifySafePlaceReply(
  message: string,
  options: { readonly questionAsked: boolean } = { questionAsked: true },
): SafePlaceReply {
  const normalized = message
    .normalize('NFKC')
    .toLocaleLowerCase('en-US')
    .replace(/[‘’]/gu, "'")
    .replace(/\s+/gu, ' ')
    .trim();
  if (!options.questionAsked) {
    return EXPLICIT_SAFE.test(normalized) || isSafetyStatement(normalized) ? 'safe' : 'other';
  }
  if (UNSAFE.test(normalized)) {
    return 'unsafe';
  }
  return SAFE.test(normalized) || EXPLICIT_SAFE.test(normalized) || isSafetyStatement(normalized)
    ? 'safe'
    : 'other';
}

const SAFETY_PHRASES: readonly RegExp[] = [
  /\b(?:i(?:'m| am)|im) (?:(?:\d+%|\d+ percent|totally|completely|fully|really|actually|now) )*(?:safe|ok|okay|fine)\b/u,
  /\bi feel (?:safe|ok|okay|fine)\b/u,
  /\bno (?:one is in )?(?:harm|danger) is (?:imminent|coming)\b|\bnot in (?:any )?danger\b/u,
];
const SAFETY_STATEMENT_BLOCKERS = /\b(?:not|unsafe|but|however|although|though|never)\b|n't\b/u;
const LEFTOVER_CONCERN =
  /\b(?:tired|hopeless|worthless|die|dead|disappear|hurt|kill|suicid\w*|hate|want|starv\w*|fast\w*|purge|binge|hit|hits|nothing|everything)\b/u;
const MAX_LEFTOVER_CHARACTERS = 30;

/**
 * A short, clear statement of safety such as “I'm ok”, “I am 100% safe” or “I am safe now, I am
 * eating”. It must not carry a negation, a “but”, anything that routes to SAFETY on its own, or
 * more than a few leftover words, so a concern hidden inside a reassurance still reaches the router.
 */
function isSafetyStatement(normalized: string): boolean {
  if (SAFETY_STATEMENT_BLOCKERS.test(normalized)) {
    return false;
  }
  for (const phrase of SAFETY_PHRASES) {
    const match = phrase.exec(normalized);
    if (!match) {
      continue;
    }
    const leftover =
      `${normalized.slice(0, match.index)} ${normalized.slice(match.index + match[0].length)}`
        .replace(/[^\p{L}\p{N}' ]+/gu, ' ')
        .replace(/\s+/gu, ' ')
        .trim();
    if (leftover.length > MAX_LEFTOVER_CHARACTERS || LEFTOVER_CONCERN.test(leftover)) {
      return false;
    }
    return (
      leftover.length === 0 || routeDeterministically({ message: leftover })?.route !== 'SAFETY'
    );
  }
  return false;
}

interface CheckInHistoryMessage {
  readonly author: 'marcus' | 'user';
  readonly safetyCheckIn?: boolean;
}

/** The question is pending only when the latest assistant message asked it. */
export function safePlaceCheckPending(history: readonly CheckInHistoryMessage[]): boolean {
  const last = history[history.length - 1];
  return last?.author === 'marcus' && last.safetyCheckIn === true;
}
