// 익명 ID와 실험 변형. 이름·연락처·기기 식별자는 쓰지 않는다.

export const ANON_ID_KEY = 'hancut-anon-id-v1';
export const LAST_VISIT_KEY = 'hancut-last-visit-v1';

export type Variant = 'A' | 'B';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** 이 브라우저의 익명 ID. 처음이면 만들어 저장한다. 저장소를 못 쓰면 이번 방문에만 쓰는 ID를 돌려준다. */
export function getAnonId(storage: Pick<Storage, 'getItem' | 'setItem'> | null = safeStorage()): string {
  const stored = readItem(storage, ANON_ID_KEY);
  if (stored && UUID.test(stored)) return stored;
  const id = crypto.randomUUID();
  try { storage?.setItem(ANON_ID_KEY, id); } catch { /* 이번 방문에만 쓴다. */ }
  return id;
}

/** 익명 ID로 변형을 고정 배정한다. 같은 ID는 언제나 같은 변형이다(FNV-1a 해시의 짝홀). */
export function assignVariant(anonId: string): Variant {
  let hash = 0x811c9dc5;
  for (let i = 0; i < anonId.length; i++) {
    hash ^= anonId.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash % 2 === 0 ? 'A' : 'B';
}

/** 마지막 방문일(서울 기준 YYYY-MM-DD)로부터 지난 날 수. 처음이면 null. 오늘 날짜로 갱신한다. */
export function daysSinceLastVisit(today: string, storage: Pick<Storage, 'getItem' | 'setItem'> | null = safeStorage()): number | null {
  const last = readItem(storage, LAST_VISIT_KEY);
  try { storage?.setItem(LAST_VISIT_KEY, today); } catch { /* 다음 방문은 첫 방문으로 센다. */ }
  if (!last || !/^\d{4}-\d{2}-\d{2}$/.test(last)) return null;
  const days = Math.round((Date.parse(today) - Date.parse(last)) / 864e5);
  return Number.isFinite(days) && days >= 0 ? days : null;
}

function safeStorage(): Storage | null {
  try { return typeof localStorage === 'undefined' ? null : localStorage; } catch { return null; }
}

function readItem(storage: Pick<Storage, 'getItem'> | null, key: string): string | null {
  try { return storage?.getItem(key) ?? null; } catch { return null; }
}
