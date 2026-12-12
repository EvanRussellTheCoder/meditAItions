import {
  EMOTIONS,
  classifyEmotionOfferReply,
  emotionForSafetyKind,
  emotionOfferCoolingDown,
  emotionOfferSentence,
  pendingEmotionOffer,
} from './emotion-offer';
import { SAFETY_KINDS } from './types';

describe('emotion offer', () => {
  it('maps safety kinds to a feeling from the fixed list, or to nothing', () => {
    expect(emotionForSafetyKind('VIOLENCE_AMBIGUOUS')).toBe('anger');
    expect(emotionForSafetyKind('SELF_HARM_AMBIGUOUS')).toBe('hopelessness');
    expect(emotionForSafetyKind('ABUSE')).toBe('fear');
    expect(emotionForSafetyKind('EATING_DISORDER')).toBe('shame');
    expect(emotionForSafetyKind('REALITY_DISTRESS')).toBe('overwhelm');
    expect(emotionForSafetyKind('OTHER')).toBeNull();
    expect(emotionForSafetyKind('VIOLENCE_IMMINENT')).toBeNull();
    expect(emotionForSafetyKind(null)).toBeNull();
    for (const kind of SAFETY_KINDS) {
      const emotion = emotionForSafetyKind(kind);
      expect(emotion === null || (EMOTIONS as readonly string[]).includes(emotion)).toBe(true);
    }
  });

  it('writes one "it sounds like" sentence', () => {
    for (const emotion of EMOTIONS) {
      const sentence = emotionOfferSentence(emotion);
      expect(sentence.startsWith('It sounds like')).toBe(true);
      expect(sentence.match(/[.?!]/gu)).toHaveLength(1);
      expect(sentence).toContain(emotion);
    }
  });

  it('recognizes accept, decline and other without a model', () => {
    const open = { safetyCheckOpen: false };
    expect(classifyEmotionOfferReply('Yes', open)).toBe('accepted');
    expect(classifyEmotionOfferReply('sure!', open)).toBe('accepted');
    expect(classifyEmotionOfferReply('ok', open)).toBe('accepted');
    expect(classifyEmotionOfferReply('No', open)).toBe('declined');
    expect(classifyEmotionOfferReply('no thanks', open)).toBe('declined');
    expect(classifyEmotionOfferReply('What is the weather?', open)).toBe('other');
  });

  it('does not treat a bare yes as acceptance while a safety check is open', () => {
    const open = { safetyCheckOpen: true };
    expect(classifyEmotionOfferReply('yes', open)).toBe('other');
    expect(classifyEmotionOfferReply('sure', open)).toBe('accepted');
  });

  it('finds a pending offer only on the latest assistant message', () => {
    const offered = { author: 'marcus', content: 'Offer', emotionOffer: 'fear' } as const;
    expect(pendingEmotionOffer([offered])).toBe('fear');
    expect(pendingEmotionOffer([offered, { author: 'user', content: 'hi' }])).toBeNull();
    expect(pendingEmotionOffer([])).toBeNull();
  });

  it('suppresses the same feeling for 3 turns after a decline or ignored offer', () => {
    const offered = { author: 'marcus', content: 'Offer', emotionOffer: 'fear' } as const;
    const turn = (text: string) =>
      [
        { author: 'user', content: text },
        { author: 'marcus', content: 'Reply' },
      ] as const;
    expect(emotionOfferCoolingDown([offered, ...turn('no')], 'fear')).toBe(true);
    expect(
      emotionOfferCoolingDown([offered, ...turn('no'), ...turn('a'), ...turn('b')], 'fear'),
    ).toBe(true);
    expect(
      emotionOfferCoolingDown(
        [offered, ...turn('no'), ...turn('a'), ...turn('b'), ...turn('c')],
        'fear',
      ),
    ).toBe(false);
    expect(emotionOfferCoolingDown([offered, ...turn('no')], 'anger')).toBe(false);
    expect(emotionOfferCoolingDown([offered, ...turn('yes')], 'fear')).toBe(false);
  });
});
