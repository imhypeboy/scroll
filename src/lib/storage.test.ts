import { describe, expect, it } from 'vitest';
import { parseConcept, parseRecord } from './storage';

describe('parseConcept', () => {
  it('returns defaults for missing or foreign data', () => {
    for (const stored of [null, 'text', { version: 2 }]) {
      expect(parseConcept(stored)).toEqual({
        version: 1, era: '전체', topic: 'prehistoric', last: {}, saved: [], seen: [], attempts: {}, tip: false,
      });
    }
  });

  it('keeps only known cards, topics and eras from the Vanilla JS format', () => {
    const state = parseConcept({
      version: 1, era: '고려', topic: 'early-states',
      last: { prehistoric: 'prehistoric-quiz', 'early-states': 'prehistoric-lesson-1', gone: 'x' },
      saved: ['prehistoric-lesson-2', 'missing-card'], marked: ['prehistoric-lesson-3', 'prehistoric-lesson-2'],
      seen: ['prehistoric-lesson-1', 'prehistoric-lesson-1', 'bogus'],
      attempts: { 'prehistoric-quiz': 2, 'early-states-quiz': -1, 'prehistoric-lesson-1': 3 },
      tip: true,
    });
    expect(state.era).toBe('고려');
    expect(state.topic).toBe('early-states');
    // 다른 주제의 카드를 가리키는 last는 버린다.
    expect(state.last).toEqual({ prehistoric: 'prehistoric-quiz' });
    // 이전 버전의 marked는 저장으로 합친다.
    expect(state.saved).toEqual(['prehistoric-lesson-2', 'prehistoric-lesson-3']);
    expect(state.seen).toEqual(['prehistoric-lesson-1']);
    expect(state.attempts).toEqual({ 'prehistoric-quiz': 2 });
    expect(state.tip).toBe(true);
  });

  it('ignores an unknown era or topic', () => {
    const state = parseConcept({ version: 1, era: '미래', topic: 'nope' });
    expect(state.era).toBe('전체');
    expect(state.topic).toBe('prehistoric');
  });
});

describe('parseRecord', () => {
  it('needs both missed and days objects', () => {
    expect(parseRecord({ missed: {} })).toEqual({ missed: {}, days: {}, reviewed: {} });
  });

  it('keeps reviewed flags only for known questions', () => {
    const record = parseRecord({
      missed: { sejong: 1 }, days: { '2026-12-01': ['sejong'] }, reviewed: { sejong: true, ghost: true, jinheung: 'yes' },
    });
    expect(record).toEqual({ missed: { sejong: 1 }, days: { '2026-12-01': ['sejong'] }, reviewed: { sejong: true } });
  });
});
