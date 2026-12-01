// 콘텐츠 색인: 주제, 카드 id, 시대, 문항을 한 곳에서 계산한다. 화면 상태와 무관한 순수 데이터다.
import { historyCurriculum } from '../data/curriculum';
import { questions } from '../data/questions';
import { examPractice, examSourceLinks } from '../data/examPractice';
import { examOriginal } from '../data/examOriginal';
import type { Question, Topic } from '../types';

export { examOriginal, examSourceLinks };

/** 하루 목표 문제 수이자 퀴즈 한 세트의 크기. */
export const GOAL = 5;

export const topics: Topic[] = historyCurriculum;
export const topicById = new Map(topics.map((topic) => [topic.id, topic]));

// 시대 → [색 키, 두 글자 약칭]. 표시 순서는 연대순이다.
const ERAS: Record<string, [key: string, short: string]> = {
  '선사·여러 나라': ['prehistory', '선사'], '고대': ['ancient', '고대'], '남북국': ['northsouth', '남북'],
  '고려': ['goryeo', '고려'], '조선': ['joseon', '조선'], '개화기': ['opening', '개화'],
  '일제강점기': ['colonial', '일제'], '대한민국': ['modern', '현대'], '근현대': ['recent', '근현'], '시대 종합': ['etc', '종합'],
};
const ERA_ORDER = Object.keys(ERAS);
export const ALL_ERAS = '전체';
export const eraKey = (era: string) => ERAS[era]?.[0] ?? 'etc';
export const eraShort = (era: string) => ERAS[era]?.[1] ?? era.slice(0, 2);
export const byEraOrder = (a: string, b: string) => ERA_ORDER.indexOf(a) - ERA_ORDER.indexOf(b);
export const topicEras = [...new Set(topics.map((topic) => topic.era))].sort(byEraOrder);

// 카드 id: "<주제>-lesson-<n>"(설명) 과 "<주제>-quiz"(확인 퀴즈).
export const quizId = (topic: Topic) => topic.id + '-quiz';
export const cardIds = (topic: Topic) => [...topic.lessons.map((_, index) => topic.id + '-lesson-' + (index + 1)), quizId(topic)];
export const cardCount = (topic: Topic) => topic.lessons.length + 1;
export const cardOwner = new Map(topics.flatMap((topic) => cardIds(topic).map((id, index) => [id, { topic, index }] as const)));
export const quizIds = new Set(topics.map(quizId));

export function ownerOf(cardId: string) {
  const owner = cardOwner.get(cardId);
  if (!owner) throw new Error('Unknown card: ' + cardId);
  return owner;
}

const conceptQuestions: Question[] = topics.map((topic) => ({
  id: quizId(topic), era: topic.era, theme: '개념 확인', topic: topic.title, prompt: topic.quiz[0], clue: topic.summary,
  options: topic.quiz[1], correct: topic.quiz[2], explanation: topic.quiz[3], topicId: topic.id,
}));
export const allQuestions: Question[] = [...examOriginal, ...examPractice, ...questions, ...conceptQuestions];
export const questionById = new Map(allQuestions.map((item) => [item.id, item]));

export const nextTopicAfter = (topic: Topic) => topics[(topics.indexOf(topic) + 1) % topics.length];
