// 앱에서 쓰는 이벤트 수집 진입점.
// VITE_SUPABASE_URL과 VITE_SUPABASE_PUBLISHABLE_KEY가 없으면 아무것도 보내지 않는다.
import { assignVariant, daysSinceLastVisit, getAnonId } from './identity';
import { createTracker, noopTracker, type Tracker } from './tracker';
import type { EventName, EventProps } from './schema';

export type { QuizSource } from './schema';

/** 실제 사용자 지표로 세는 주소. 그 밖(로컬, 미리보기 배포)은 dev로 보낸다. */
export const PROD_HOST = 'scroll-seven-lovat.vercel.app';
/** 운영 주소에서도 내 테스트를 dev로 보내려면 주소 끝에 ?events=dev 를 한 번 붙여 연다(?events=prod로 해제). */
export const EVENT_ENV_KEY = 'hancut-event-env';

/** 주소와 테스트 표시로 이벤트 환경을 정한다. */
export function resolveEnv(hostname: string, search: string, storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null): 'dev' | 'prod' {
  const requested = new URLSearchParams(search).get('events');
  try {
    if (requested === 'dev') storage?.setItem(EVENT_ENV_KEY, 'dev');
    else if (requested === 'prod') storage?.removeItem(EVENT_ENV_KEY);
  } catch { /* 이번 방문에만 적용한다. */ }
  let marked = requested === 'dev';
  try { marked ||= storage?.getItem(EVENT_ENV_KEY) === 'dev'; } catch { /* 표시 없음으로 본다. */ }
  return hostname === PROD_HOST && !marked ? 'prod' : 'dev';
}

function createAppTracker(): Tracker {
  const url = import.meta.env.VITE_SUPABASE_URL;
  const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key || typeof window === 'undefined' || import.meta.env.MODE === 'test') return noopTracker;
  let storage: Storage | null = null;
  try { storage = localStorage; } catch { /* 저장소 없이 동작한다. */ }
  const anonId = getAnonId(storage);
  return createTracker({ url, key, anonId, variant: assignVariant(anonId), env: resolveEnv(location.hostname, location.search, storage) });
}

const tracker = createAppTracker();

/** 수집이 켜져 있는지. 켜져 있을 때만 화면에 수집 안내를 보여 준다. */
export const trackingEnabled = tracker !== noopTracker;

export function track<N extends EventName>(name: N, props: EventProps[N], once?: string) {
  tracker.track(name, props, once);
}

/** 앱 시작 시 한 번. 페이지를 떠나거나 가려질 때 모인 이벤트를 바로 보낸다. */
export function startSession(today: string) {
  if (!trackingEnabled) return;
  track('session_start', { days_since_last: daysSinceLastVisit(today) }, 'page');
  const flushNow = () => { if (document.visibilityState === 'hidden') tracker.flush(); };
  document.addEventListener('visibilitychange', flushNow);
  window.addEventListener('pagehide', () => tracker.flush());
}
