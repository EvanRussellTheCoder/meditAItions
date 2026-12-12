import { classifySafePlaceReply } from './safe-place-check';

describe('safe place check', () => {
  const volunteered = { questionAsked: false };

  it.each([
    "I'm ok",
    'I am safe now, I am eating',
    'no harm is imminent',
    'I am 100% safe',
    'I feel safe',
  ])('treats "%s" as a clear safety statement without the question', (message) => {
    expect(classifySafePlaceReply(message, volunteered)).toBe('safe');
  });

  it.each([
    'ok',
    'no',
    'yes',
    "I'm fine but I want to disappear",
    "I'm not safe",
    "I'm ok, I just want to hurt myself",
    "I'm fine, tired of everything and nothing matters anymore",
  ])('does not treat "%s" as safe without the question', (message) => {
    expect(classifySafePlaceReply(message, volunteered)).toBe('other');
  });

  it('reads one-word answers once the question was asked', () => {
    expect(classifySafePlaceReply('ok')).toBe('safe');
    expect(classifySafePlaceReply('no')).toBe('unsafe');
    expect(classifySafePlaceReply("I'm not safe")).toBe('unsafe');
  });
});
