// 진도 계산. 저장된 상태를 받아 값을 돌려주는 순수 함수만 둔다.
import { allQuestions, cardCount, cardIds, quizIds } from './content';
import type { ConceptState, StudyRecord } from './storage';
import type { Topic } from '../types';

const dayFormat = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' });
const DAY = 864e5;
/** 서울 기준 날짜 키(YYYY-MM-DD). */
export const dayKey = (time: number | Date = Date.now()) => dayFormat.format(time);

// ───────── 문제 풀이 ─────────
export const solvedOn = (record: StudyRecord, day: string) => (Array.isArray(record.days[day]) ? record.days[day] : []);
export const todayCount = (record: StudyRecord) => solvedOn(record, dayKey()).length;
export const solvedIds = (record: StudyRecord) => new Set(Object.keys(record.days).flatMap((day) => solvedOn(record, day)));
export const missCount = (record: StudyRecord, id: string) => (Number.isFinite(record.missed[id]) ? record.missed[id] : 0);
export const missedQuestions = (record: StudyRecord) =>
  allQuestions.filter((item) => missCount(record, item.id) >= 1).sort((a, b) => missCount(record, b.id) - missCount(record, a.id));
export const pendingReview = (record: StudyRecord) => missedQuestions(record).filter((item) => !record.reviewed[item.id]);

/** 오늘(아직 안 풀었으면 어제)까지 하루도 빠짐없이 문제를 푼 날 수. */
export function streakDays(record: StudyRecord, now = Date.now()) {
  let time = now;
  if (!solvedOn(record, dayKey(time)).length) time -= DAY;
  let days = 0;
  while (solvedOn(record, dayKey(time)).length) { days += 1; time -= DAY; }
  return days;
}

// ───────── 개념 카드 ─────────
// 설명 카드는 본 것, 퀴즈 카드는 푼 것을 진도로 센다.
export const cardDone = (concept: ConceptState, id: string) =>
  (quizIds.has(id) ? (concept.attempts[id] ?? 0) > 0 : concept.seen.includes(id));
export const topicProgress = (concept: ConceptState, topic: Topic) => cardIds(topic).filter((id) => cardDone(concept, id)).length;
export const topicDone = (concept: ConceptState, topic: Topic) => topicProgress(concept, topic) === cardCount(topic);
/** 이어 볼 카드 위치(0부터). 끝낸 주제는 처음부터 다시 본다. */
export const resumeIndex = (concept: ConceptState, topic: Topic) =>
  (topicDone(concept, topic) ? 0 : Math.max(0, cardIds(topic).indexOf(concept.last[topic.id])));
/** 릴스 뷰어 주소. 장 번호는 1부터 센다. */
export const topicHref = (concept: ConceptState, topic: Topic, index?: number) =>
  '#topic/' + topic.id + '/' + ((index ?? resumeIndex(concept, topic)) + 1);
export const progressLabel = (concept: ConceptState, topic: Topic) =>
  (topicDone(concept, topic) ? '완료' : topicProgress(concept, topic) + '/' + cardCount(topic) + '장');
