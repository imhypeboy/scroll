// 화면 동작(스토어 액션)이 정의대로 이벤트를 보내는지 확인한다.
import { beforeEach, describe, expect, it, vi } from 'vitest';

const sent: { name: string; props: Record<string, unknown>; once?: string }[] = [];
const onceKeys = new Set<string>();
// 실제 전송기처럼 같은 once 값은 한 번만 보낸다.
vi.mock('./analytics', () => ({
  track: (name: string, props: Record<string, unknown>, once?: string) => {
    if (once !== undefined) {
      if (onceKeys.has(name + ':' + once)) return;
      onceKeys.add(name + ':' + once);
    }
    sent.push({ name, props, once });
  },
}));

const store = await import('./store');
const { examOriginal, questionById } = await import('./lib/content');

beforeEach(() => {
  localStorage.clear();
  store.resetState();
  sent.length = 0;
  onceKeys.clear();
});

const names = () => sent.map((event) => event.name);

describe('store events', () => {
  it('sends card_view with topic, era and position', () => {
    store.viewCard('prehistoric', 'prehistoric-lesson-2', false);
    expect(sent).toEqual([{
      name: 'card_view', once: 'prehistoric-lesson-2',
      props: { card_id: 'prehistoric-lesson-2', topic_id: 'prehistoric', era: '선사·여러 나라', position: 2, kind: 'lesson' },
    }]);
  });

  it('starts a reels quiz once per question on the first answer', () => {
    const item = questionById.get('prehistoric-quiz')!;
    expect(store.answerReel(item, item.correct)).toBe(true);
    expect(store.answerReel(item, item.correct)).toBe(false);
    expect(names()).toEqual(['quiz_start', 'quiz_answer']);
    expect(sent[1].props).toMatchObject({ source: 'reels', question_id: 'prehistoric-quiz', correct: true });
  });

  it('sends quiz_start once per set and quiz_complete at the result screen', () => {
    store.setQuizMode('all');
    const { deck, setId } = store.getState().quiz;
    store.answerQuiz(deck![0], deck![0].correct);
    store.answerQuiz(deck![1], (deck![1].correct + 1) % 5);
    for (let i = 0; i < deck!.length; i++) store.moveQuiz(1);
    store.moveQuiz(1);
    expect(names()).toEqual(['quiz_start', 'quiz_answer', 'quiz_answer', 'quiz_complete']);
    expect(sent[0]).toMatchObject({ once: String(setId), props: { source: 'quiz', era: '전체' } });
    expect(sent[3].props).toEqual({ source: 'quiz', era: '전체', count: 5, answered: 2, score: 1 });
    expect(sent[3].once).toBe(String(setId));
  });

  it('does not complete a set with no answers', () => {
    store.setQuizMode('all');
    for (let i = 0; i < 5; i++) store.moveQuiz(1);
    expect(names()).toEqual([]);
  });

  it('opens review with the number of pending questions and tags answers as review', () => {
    const item = examOriginal[0];
    store.answer(item, (item.correct + 1) % 5, 'quiz');
    store.resetState();
    sent.length = 0;
    store.setQuizMode('review');
    expect(sent).toEqual([{ name: 'review_open', props: { wrong_count: 1 }, once: undefined }]);
    store.answerQuiz(item, item.correct);
    expect(sent.slice(1).map((event) => [event.name, event.props.source])).toEqual([['quiz_start', 'review'], ['quiz_answer', 'review']]);
  });
});
