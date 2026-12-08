// 브라우저 저장소(localStorage). 기존 Vanilla JS 버전과 키·형식을 그대로 써서 사용자의 학습 기록이 이어진다.
import { ALL_ERAS, allQuestions, cardOwner, quizIds, topicById, topicEras, topics } from './content';

export const CONCEPT_KEY = 'history-cafe-concepts-v1';
export const RECORD_KEY = 'history-cafe-study-v1';
export const WALLPAPER_KEY = 'history-cafe-wallpaper-v1';

// 기존 기록의 소유자는 알 수 없으므로 비회원 영역에 보존한다.
// 계정별 분리는 이 브라우저 안에서만 동작하며 서버 동기화·암호화를 뜻하지 않는다.
let studyOwner: string | null = null;
const changeListeners = new Set<(success: boolean) => void>();
export const getStorageOwner = () => studyOwner;
export function onStudySave(listener: (success: boolean) => void) { changeListeners.add(listener); return () => { changeListeners.delete(listener); }; }
const studyKeys = new Set([CONCEPT_KEY, RECORD_KEY, WALLPAPER_KEY]);
export const scopedStudyKey = (key: string) => studyOwner && studyKeys.has(key) ? key + ':user:' + encodeURIComponent(studyOwner) : key;
export function setStorageOwner(owner: string | null): boolean {
  if (studyOwner === owner) return false;
  studyOwner = owner;
  return true;
}
export const isActiveStudyKey = (key: string | null) => key === null || [...studyKeys].some((base) => scopedStudyKey(base) === key);

/** 개념 카드 진도. */
export interface ConceptState {
  version: 1;
  /** 릴스 탭에서 고른 시대. */
  era: string;
  /** 마지막으로 본 주제. */
  topic: string;
  /** 주제별 마지막으로 본 카드. */
  last: Record<string, string>;
  saved: string[];
  seen: string[];
  /** 확인 퀴즈별 푼 횟수. */
  attempts: Record<string, number>;
  /** 한 번이라도 넘겨 봤으면 "위로 밀어서 다음 장" 안내를 숨긴다. */
  tip: boolean;
}

/** 문제 풀이 기록. */
export interface StudyRecord {
  /** 문항별 틀린 횟수. */
  missed: Record<string, number>;
  /** 날짜(YYYY-MM-DD, 서울 기준)별 푼 문항 id. */
  days: Record<string, string[]>;
  /** 틀린 뒤 다시 맞힌 문항. */
  reviewed: Record<string, true>;
}

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;

function readJson(key: string): unknown {
  try { return JSON.parse(localStorage.getItem(scopedStudyKey(key)) ?? 'null'); } catch { return null; }
}

/** 저장된 값을 검증해 알려진 카드와 주제만 남긴다. */
export function parseConcept(stored: unknown): ConceptState {
  const state: ConceptState = { version: 1, era: ALL_ERAS, topic: topics[0].id, last: {}, saved: [], seen: [], attempts: {}, tip: false };
  if (!isObject(stored) || stored.version !== 1) return state;
  const knownCards = (value: unknown) => (Array.isArray(value) ? value.filter((id): id is string => cardOwner.has(id)) : []);
  if (typeof stored.era === 'string' && topicEras.includes(stored.era)) state.era = stored.era;
  if (typeof stored.topic === 'string' && topicById.has(stored.topic)) state.topic = stored.topic;
  state.seen = [...new Set(knownCards(stored.seen))];
  // 이전 버전의 "표시(marked)"는 저장으로 합친다.
  state.saved = [...new Set([...knownCards(stored.saved), ...knownCards(stored.marked)])];
  const last = isObject(stored.last) ? stored.last : {};
  for (const topic of topics) {
    const id = last[topic.id];
    if (typeof id === 'string' && cardOwner.get(id)?.topic === topic) state.last[topic.id] = id;
  }
  const attempts = isObject(stored.attempts) ? stored.attempts : {};
  for (const id of quizIds) {
    const count = attempts[id];
    if (Number.isSafeInteger(count) && (count as number) >= 0) state.attempts[id] = count as number;
  }
  state.tip = stored.tip === true;
  return state;
}

export function parseRecord(stored: unknown): StudyRecord {
  const record: StudyRecord = { missed: {}, days: {}, reviewed: {} };
  if (!isObject(stored) || !isObject(stored.missed) || !isObject(stored.days)) return record;
  record.missed = stored.missed as StudyRecord['missed'];
  record.days = stored.days as StudyRecord['days'];
  const reviewed = isObject(stored.reviewed) ? stored.reviewed : {};
  for (const { id } of allQuestions) {
    if (reviewed[id] === true) record.reviewed[id] = true;
  }
  return record;
}

export const loadConcept = () => parseConcept(readJson(CONCEPT_KEY));
export const loadRecord = () => parseRecord(readJson(RECORD_KEY));

export function loadWallpaperId(): string | null {
  try { return localStorage.getItem(scopedStudyKey(WALLPAPER_KEY)); } catch { return null; }
}

/** 저장에 실패하면 false. 이번 방문의 학습은 그대로 계속된다. */
export function save(key: string, value: unknown): boolean {
  try {
    localStorage.setItem(scopedStudyKey(key), typeof value === 'string' ? value : JSON.stringify(value));
    if (studyKeys.has(key)) changeListeners.forEach((listener) => listener(true));
    return true;
  } catch {
    if (studyKeys.has(key)) changeListeners.forEach((listener) => listener(false));
    return false;
  }
}
