// 앱 상태 저장소. useSyncExternalStore로 구독하는 작은 외부 스토어다.
// 상태는 매번 새 객체로 바꾸고(불변 갱신), 개념 진도·풀이 기록·배경은 바뀔 때마다 브라우저에 저장한다.
import { useSyncExternalStore } from 'react';
import { track, type QuizSource } from './analytics';
import { ALL_ERAS, GOAL, examOriginal, ownerOf, quizIds } from './lib/content';
import { dayKey, missCount, pendingReview, solvedIds } from './lib/progress';
import { CONCEPT_KEY, RECORD_KEY, WALLPAPER_KEY, isActiveStudyKey, loadConcept, loadRecord, loadWallpaperId, save, setStorageOwner, type ConceptState, type StudyRecord } from './lib/storage';
import { defaultWallpaper, isUnlocked, wallpaperById, wallpaperProgress, wallpapersByEra } from './lib/wallpapers';
import type { MeTab } from './lib/router';
import type { Question, Wallpaper } from './types';

export type QuizMode = 'all' | 'review';

export interface QuizState {
  mode: QuizMode;
  era: string;
  /** 지금 세트에서 보고 있는 문제 위치. deck.length와 같으면 세트 결과 화면이다. */
  index: number;
  /** 전체 기출에서 지금 세트의 시작 위치. */
  offset: number;
  /** null이면 다음에 퀴즈 탭을 그릴 때 새로 만든다. */
  deck: Question[] | null;
  pool: Question[];
  /** 이번 세트에서 새로 연 홈 배경. */
  earned: Wallpaper[];
  /** 배경 획득 알림의 등장 효과는 세트마다 한 번만 보여 준다. */
  rewardShown: boolean;
  /** 세트를 열 때마다 바뀌는 번호. 세트 단위 이벤트(quiz_start, quiz_complete)를 한 번씩만 보내는 데 쓴다. */
  setId: number;
}

export interface AppState {
  concept: ConceptState;
  record: StudyRecord;
  /** 이번 방문에서 고른 답. 다시 방문하면 가려진다. */
  answers: ReadonlyMap<string, number>;
  wallpaper: Wallpaper;
  quiz: QuizState;
  meTab: MeTab;
  /** 화면 낭독기에 읽어 줄 상태 메시지. */
  status: string;
}

function initialWallpaper(record: StudyRecord) {
  const stored = wallpaperById.get(loadWallpaperId() ?? '');
  return stored && isUnlocked(stored, wallpaperProgress(record)) ? stored : defaultWallpaper;
}

function createState(): AppState {
  const record = loadRecord();
  return {
    concept: loadConcept(),
    record,
    answers: new Map(),
    wallpaper: initialWallpaper(record),
    quiz: { mode: 'all', era: ALL_ERAS, index: 0, offset: 0, deck: null, pool: [], earned: [], rewardShown: false, setId: 0 },
    meTab: 'saved',
    status: '',
  };
}

let state = createState();
const listeners = new Set<() => void>();

export const getState = () => state;

function setState(update: (current: AppState) => Partial<AppState>) {
  const previous = state;
  state = { ...previous, ...update(previous) };
  if (state.concept !== previous.concept && !save(CONCEPT_KEY, state.concept)) {
    state = { ...state, status: '이번 방문 중에만 기록이 유지돼요. 브라우저 저장 공간을 확인해 주세요.' };
  }
  if (state.record !== previous.record) save(RECORD_KEY, state.record);
  if (state.wallpaper !== previous.wallpaper) save(WALLPAPER_KEY, state.wallpaper.id);
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function useAppState<T = AppState>(select: (current: AppState) => T = (current) => current as T): T {
  return useSyncExternalStore(subscribe, () => select(state));
}

/** 테스트에서 저장소를 다시 읽어 처음 상태로 돌린다. */
export function resetState() {
  state = createState();
  listeners.forEach((listener) => listener());
}

/** 인증 전환 시 다른 소유자의 기록·답안·퀴즈·선택 배경을 함께 교체한다. 삭제하지 않는다. */
export function switchStudyOwner(owner: string | null) {
  if (setStorageOwner(owner)) resetState();
}

/** 동기화 갱신은 현재 퀴즈 위치와 이번 방문 답안을 유지한다. */
export function refreshStudyRecords() {
  const record = loadRecord();
  state = { ...state, concept: loadConcept(), record, wallpaper: initialWallpaper(record) };
  listeners.forEach((listener) => listener());
}

// 다른 탭에서 변경한 현재 소유자 기록만 반영한다.
if (typeof window !== 'undefined') window.addEventListener('storage', (event) => {
  if (event.storageArea === localStorage && isActiveStudyKey(event.key)) resetState();
});

// ───────── 액션 ─────────
export const announce = (status: string) => setState(() => ({ status }));

/** 답을 기록한다. 이번 방문에서 이미 답한 문항이면 false. */
export function answer(item: Question, choice: number, source: QuizSource): boolean {
  if (state.answers.has(item.id)) return false;
  const correct = choice === item.correct;
  track('quiz_answer', { source, question_id: item.id, era: item.era, correct });
  setState(({ answers, record, concept }) => {
    const day = dayKey();
    const today = Array.isArray(record.days[day]) ? record.days[day] : [];
    const next: StudyRecord = {
      missed: { ...record.missed },
      days: { ...record.days, [day]: today.includes(item.id) ? today : [...today, item.id] },
      reviewed: { ...record.reviewed },
    };
    if (!correct) {
      next.missed[item.id] = missCount(record, item.id) + 1;
      delete next.reviewed[item.id];
    } else if (missCount(record, item.id)) {
      next.reviewed[item.id] = true;
    }
    return {
      answers: new Map(answers).set(item.id, choice),
      record: next,
      concept: quizIds.has(item.id) ? { ...concept, attempts: { ...concept.attempts, [item.id]: (concept.attempts[item.id] ?? 0) + 1 } } : concept,
      status: (correct ? '정답이에요. ' : '정답은 ' + item.options[item.correct] + '. ') + item.explanation,
    };
  });
  return true;
}

export function forgetAnswers(ids: Iterable<string>) {
  setState(({ answers }) => {
    const next = new Map(answers);
    for (const id of ids) next.delete(id);
    return { answers: next };
  });
}

// ───────── 개념 카드 ─────────
export const setExploreEra = (era: string) => setState(({ concept }) => ({ concept: { ...concept, era } }));

/** 릴스에서 카드가 화면에 들어왔을 때. moved면 사용자가 직접 넘긴 것이라 안내를 숨긴다. */
export function viewCard(topicId: string, cardId: string, moved: boolean) {
  setState(({ concept }) => ({
    concept: {
      ...concept,
      topic: topicId,
      last: { ...concept.last, [topicId]: cardId },
      seen: concept.seen.includes(cardId) ? concept.seen : [...concept.seen, cardId],
      tip: concept.tip || moved,
    },
  }));
  const { topic, index } = ownerOf(cardId);
  track('card_view', {
    card_id: cardId, topic_id: topicId, era: topic.era, position: index + 1, kind: quizIds.has(cardId) ? 'quiz' : 'lesson',
  }, cardId);
}

/** 릴스 확인 퀴즈에 답한다. 확인 퀴즈마다 첫 답에서 퀴즈 시작으로 센다. */
export function answerReel(item: Question, choice: number) {
  if (state.answers.has(item.id)) return false;
  track('quiz_start', { source: 'reels', era: item.era }, 'reels:' + item.id);
  return answer(item, choice, 'reels');
}

/** 저장 상태를 뒤집고 새 상태(저장됨이면 true)를 돌려준다. */
export function toggleSaved(cardId: string) {
  const selected = state.concept.saved.includes(cardId);
  setState(({ concept }) => ({
    concept: { ...concept, saved: selected ? concept.saved.filter((id) => id !== cardId) : [...concept.saved, cardId] },
    status: selected ? '저장을 해제했어요.' : '저장했어요.',
  }));
  return !selected;
}

// ───────── 퀴즈 ─────────
function setQuiz(update: (quiz: QuizState) => Partial<QuizState>) {
  setState(({ quiz }) => ({ quiz: { ...quiz, ...update(quiz) } }));
}

const quizBase = (quiz: QuizState) => (quiz.mode === 'review' ? pendingReview(state.record) : examOriginal);
const setOf = (quiz: QuizState, offset: number) => ({
  deck: quiz.mode === 'review' ? quiz.pool : quiz.pool.slice(offset, offset + GOAL),
  offset, index: 0, earned: [], rewardShown: false, setId: quiz.setId + 1,
});
const quizSource = (quiz: QuizState): Exclude<QuizSource, 'reels'> => (quiz.mode === 'review' ? 'review' : 'quiz');

/** 지금 모드와 시대로 문제 목록을 다시 만든다. 틀린 문제 목록은 푸는 동안 순서가 바뀌지 않도록 이때 한 번 정한다. */
export function buildDeck() {
  setQuiz((quiz) => {
    const pool = quizBase(quiz).filter((item) => quiz.era === ALL_ERAS || item.era === quiz.era);
    if (quiz.mode === 'all') {
      const solved = solvedIds(state.record);
      pool.sort((a, b) => Number(solved.has(a.id)) - Number(solved.has(b.id)));
    }
    return { pool, ...setOf({ ...quiz, pool }, 0) };
  });
  // 복습은 답을 가린 채로 다시 푼다.
  if (state.quiz.mode === 'review') forgetAnswers(state.quiz.pool.map((item) => item.id));
}

export function setQuizMode(mode: QuizMode) {
  if (state.quiz.mode === mode && state.quiz.deck) return;
  setQuiz(() => ({ mode, era: ALL_ERAS }));
  buildDeck();
  if (mode === 'review') track('review_open', { wrong_count: state.quiz.pool.length });
}

export function setQuizEra(era: string) {
  setQuiz(() => ({ era }));
  buildDeck();
}

export const resetQuizDeck = () => setQuiz(() => ({ deck: null }));

export function moveQuiz(delta: number) {
  setQuiz((quiz) => ({ index: Math.max(0, Math.min(quiz.deck?.length ?? 0, quiz.index + delta)) }));
  const { quiz, answers } = state;
  if (!quiz.deck?.length || quiz.index < quiz.deck.length) return;
  // 결과 화면에 도착. 한 문제도 답하지 않은 세트는 시작하지 않은 것으로 본다.
  const answered = quiz.deck.filter((item) => answers.has(item.id));
  if (!answered.length) return;
  track('quiz_complete', {
    source: quizSource(quiz), era: quiz.era, count: quiz.deck.length, answered: answered.length,
    score: answered.filter((item) => answers.get(item.id) === item.correct).length,
  }, String(quiz.setId));
}

export function restartQuiz() {
  forgetAnswers(state.quiz.pool.map((item) => item.id));
  if (state.quiz.mode === 'review') setQuiz(() => ({ era: ALL_ERAS }));
  buildDeck();
}

export const nextQuizSet = () => setQuiz((quiz) => setOf(quiz, quiz.offset + GOAL));
export const markRewardShown = () => setQuiz(() => ({ rewardShown: true }));

/** 퀴즈 탭에서 답을 고른다. 기출을 풀다 새 배경이 열리면 기록해 둔다. */
export function answerQuiz(item: Question, choice: number) {
  const rewards = state.quiz.mode === 'all' ? wallpapersByEra.get(item.era) : undefined;
  const before = rewards ? wallpaperProgress(state.record) : null;
  if (state.answers.has(item.id)) return false;
  track('quiz_start', { source: quizSource(state.quiz), era: state.quiz.era }, String(state.quiz.setId));
  if (!answer(item, choice, quizSource(state.quiz))) return false;
  if (rewards && before) {
    const after = wallpaperProgress(state.record);
    const opened = rewards.filter((wallpaper) => !isUnlocked(wallpaper, before) && isUnlocked(wallpaper, after));
    if (opened.length) setQuiz((quiz) => ({ earned: [...quiz.earned, ...opened.filter((wallpaper) => !quiz.earned.includes(wallpaper))] }));
  }
  return true;
}

// ───────── 내 기록 ─────────
export const setMeTab = (meTab: MeTab) => setState(() => ({ meTab }));

export function selectWallpaper(id: string) {
  const wallpaper = wallpaperById.get(id);
  if (!wallpaper || !isUnlocked(wallpaper, wallpaperProgress(state.record)) || wallpaper === state.wallpaper) return;
  setState(() => ({ wallpaper, status: wallpaper.title + ' 배경을 홈에 적용했어요.' }));
}
