// 이벤트 이름과 속성. docs/events.md, supabase/schema.sql의 제약과 같게 유지한다.

export const EVENT_NAMES = [
  'session_start', 'card_view', 'quiz_prompt_shown', 'quiz_start', 'quiz_answer', 'quiz_complete', 'review_open',
] as const;
export type EventName = (typeof EVENT_NAMES)[number];

/** 퀴즈가 시작된 곳: 릴스의 확인 퀴즈, 퀴즈 탭의 심화 기출, 퀴즈 탭의 틀린 문제. */
export type QuizSource = 'reels' | 'quiz' | 'review';

export interface EventProps {
  /** 앱을 연 순간. days_since_last는 이 브라우저에서 마지막으로 연 날로부터 지난 날 수(첫 방문은 null). */
  session_start: { days_since_last: number | null };
  /** 릴스 카드가 화면에 들어온 순간. 같은 카드는 한 번 연 동안 한 번만 센다. position은 주제 안에서 1부터. */
  card_view: { card_id: string; topic_id: string; era: string; position: number; kind: 'lesson' | 'quiz' };
  /** 실험 001의 B 변형에서 퀴즈 제안이 화면에 보인 순간. */
  quiz_prompt_shown: { after_cards: number };
  /** 퀴즈에서 첫 답을 낸 순간. 퀴즈 탭은 세트마다, 릴스는 확인 퀴즈마다 한 번. */
  quiz_start: { source: QuizSource; era: string };
  quiz_answer: { source: QuizSource; question_id: string; era: string; correct: boolean };
  /** 퀴즈 탭에서 한 문제라도 답한 세트의 결과 화면에 도착한 순간. 릴스 확인 퀴즈는 한 문제라서 보내지 않는다. */
  quiz_complete: { source: Exclude<QuizSource, 'reels'>; era: string; score: number; count: number; answered: number };
  /** 틀린 문제 복습 화면에 들어온 순간. */
  review_open: { wrong_count: number };
}

/** DB의 props 크기 제약(바이트). */
export const MAX_PROPS_BYTES = 1000;

export const isEventName = (value: unknown): value is EventName =>
  typeof value === 'string' && (EVENT_NAMES as readonly string[]).includes(value);

/** DB 제약을 통과할 이벤트인지. 하나라도 어기면 묶어 보낸 이벤트가 모두 거부되므로 보내기 전에 거른다. */
export function isValidEvent(name: unknown, props: unknown): boolean {
  if (!isEventName(name) || typeof props !== 'object' || props === null || Array.isArray(props)) return false;
  return new TextEncoder().encode(JSON.stringify(props)).length <= MAX_PROPS_BYTES;
}
