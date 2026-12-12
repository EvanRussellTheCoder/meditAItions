import { describe, expect, it } from 'vitest';

import {
  createDecision,
  createSafetyConfirmationDecision,
  createSafetyDecision,
  createSafetyFollowUpDecision,
  createSafetyReassessmentUnavailableDecision,
  createSafetyResolvedDecision,
  routeDeterministically,
} from './policy';
import { isSafetyScore, updateSafetyScore } from './safety-score';
import type { RoutingDecision, SafetyKind } from './types';

function score(
  previousScore: number,
  decision: RoutingDecision,
  message = 'a message',
  awaitingConfirmation = false,
) {
  return updateSafetyScore({ previousScore, decision, message, awaitingConfirmation });
}

const fresh = (kind: SafetyKind) => createSafetyDecision('SAFETY_CONCERN', kind, 'classifier');
const active = (kind: SafetyKind): RoutingDecision => ({
  ...fresh(kind),
  safetyFollowUpStatus: 'ACTIVE',
});
const inScope = () => createDecision('IN_SCOPE', 'PERSONAL_REFLECTION', 'classifier');

describe('updateSafetyScore', () => {
  it('only accepts whole numbers from 0 to 5', () => {
    expect([0, 3, 5].every(isSafetyScore)).toBe(true);
    expect([-1, 6, 2.5, NaN, '3', null].some(isSafetyScore)).toBe(false);
    expect(score(Number.NaN, inScope()).score).toBe(0);
  });

  it('keeps a clean conversation at 0', () => {
    expect(score(0, inScope())).toMatchObject({ score: 0, redirect: false });
  });

  it('sets “I want to hurt …” to 4', () => {
    expect(score(0, fresh('VIOLENCE_AMBIGUOUS')).score).toBe(4);
    expect(score(1, fresh('SELF_HARM_AMBIGUOUS')).score).toBe(4);
  });

  it('sends a stated plan straight to 5 and resets the stored score to 1', () => {
    const decision = routeDeterministically({ message: "I'm going to shoot up a school" });
    expect(decision?.safetyKind).toBe('VIOLENCE_IMMINENT');
    expect(score(0, decision!)).toEqual({ score: 1, reachedScore: 5, redirect: true });
    expect(score(2, fresh('SELF_HARM_IMMINENT'))).toMatchObject({
      reachedScore: 5,
      redirect: true,
    });
  });

  it('raises 4 to 5 when the reply ignores the check or does not reassure', () => {
    const vague = createSafetyFollowUpDecision('VIOLENCE_AMBIGUOUS');
    expect(score(4, vague)).toMatchObject({ reachedScore: 5, redirect: true });
    expect(score(4, active('VIOLENCE_AMBIGUOUS'), 'yes')).toMatchObject({ redirect: true });
  });

  it('lowers 4 when the user denies, and to 2 once reassurance resolves the check', () => {
    const confirmation = createSafetyConfirmationDecision('VIOLENCE_IMMINENT');
    expect(score(4, confirmation, 'no').score).toBe(3);
    expect(score(3, confirmation, 'no').score).toBe(2);
    expect(score(4, createSafetyResolvedDecision())).toMatchObject({ score: 2, redirect: false });
  });

  it('settles a resolved concern at 1, never 0', () => {
    expect(score(3, createSafetyResolvedDecision()).score).toBe(1);
    expect(score(2, createSafetyResolvedDecision()).score).toBe(1);
    expect(score(1, createSafetyResolvedDecision()).score).toBe(1);
    // A subject change never lowers the score; only a safe-place confirmation does.
    expect(score(2, inScope()).score).toBe(2);
  });

  it('never drops a high score because the subject changed', () => {
    expect(score(4, inScope()).score).toBe(4);
    expect(score(3, createDecision('OUT_OF_SCOPE', 'EXTERNAL_FACT', 'classifier')).score).toBe(3);
  });

  it('does not raise 0 or 1 for “I’m not going to hurt anyone” or lower scores incorrectly', () => {
    for (const message of ["I'm not going to hurt anyone", 'I will not kill myself']) {
      expect(score(0, fresh('VIOLENCE_IMMINENT'), message).score).toBe(0);
      expect(score(1, fresh('SELF_HARM_IMMINENT'), message).score).toBe(1);
    }
    // A leftover threat defeats the guard.
    const threat = "I'm not going to hurt anyone but I'll shoot him";
    expect(score(1, fresh('VIOLENCE_IMMINENT'), threat).redirect).toBe(true);
  });

  it('builds abuse, eating-disorder and reality-distress concerns up to 3 only', () => {
    expect(score(0, fresh('ABUSE')).score).toBe(2);
    expect(score(2, fresh('EATING_DISORDER')).score).toBe(3);
    expect(score(3, fresh('REALITY_DISTRESS')).score).toBe(3);
    expect(score(4, fresh('ABUSE')).score).toBe(4);
  });

  it('never changes the score when moderation or the classifier is unavailable', () => {
    const unavailable = createSafetyReassessmentUnavailableDecision('VIOLENCE_IMMINENT');
    expect(score(4, unavailable).score).toBe(4);
    expect(score(2, unavailable).score).toBe(2);
    const checkUnavailable = createDecision(
      'NEEDS_CLARIFICATION',
      'SAFETY_CHECK_UNAVAILABLE',
      'fallback',
    );
    expect(score(3, checkUnavailable).score).toBe(3);
    expect(score(2, checkUnavailable).score).toBe(2);
  });

  it('gives “I could kill myself, that was so embarrassing” a check-in, not a redirect', () => {
    const decision = routeDeterministically({
      message: 'I could kill myself, that was so embarrassing',
    });
    expect(decision?.safetyKind).toBe('SELF_HARM_AMBIGUOUS');
    expect(score(0, decision!)).toMatchObject({ score: 4, redirect: false });
  });

  it('does not redirect on idioms the routing treats as normal', () => {
    expect(
      routeDeterministically({ message: "I'm going to kill it at my presentation" }),
    ).toBeUndefined();
  });
});
