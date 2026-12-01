// 이벤트 전송기. 브라우저에서 Supabase REST API로 바로 저장한다(자체 서버 없음).
// 학습 화면을 막지 않도록 모아서 비동기로 보내고, 실패하면 버린다.
import type { Variant } from './identity';
import { isValidEvent, type EventName, type EventProps } from './schema';

export interface TrackerConfig {
  /** Supabase 프로젝트 주소. 예: https://xxxx.supabase.co */
  url: string;
  /** 공개 키(publishable 또는 anon). 관리 키는 절대 넣지 않는다. */
  key: string;
  env: 'dev' | 'prod';
  anonId: string;
  variant: Variant;
  fetch?: typeof fetch;
  /** 모아 보내기까지 기다리는 시간(ms). */
  flushDelay?: number;
}

export interface EventRow {
  anon_id: string;
  name: EventName;
  props: object;
  variant: Variant;
  env: 'dev' | 'prod';
}

export interface Tracker {
  /** 이벤트를 보낸다. once가 있으면 이번에 연 동안 같은 once 값으로는 한 번만 보낸다. */
  track<N extends EventName>(name: N, props: EventProps[N], once?: string): void;
  /** 모인 이벤트를 바로 보낸다. 페이지를 떠날 때 부른다. */
  flush(): void;
}

export function createTracker(config: TrackerConfig): Tracker {
  const send = config.fetch ?? fetch.bind(globalThis);
  const endpoint = config.url.replace(/\/+$/, '') + '/rest/v1/events';
  const sent = new Set<string>();
  let queue: EventRow[] = [];
  let timer: ReturnType<typeof setTimeout> | undefined;

  function flush() {
    clearTimeout(timer);
    timer = undefined;
    if (!queue.length) return;
    const rows = queue;
    queue = [];
    // keepalive: 페이지를 닫는 중에도 요청을 끝까지 보낸다.
    // return=minimal: anon에는 읽기 권한이 없어서 저장한 행을 돌려받을 수 없다.
    send(endpoint, {
      method: 'POST',
      keepalive: true,
      headers: { apikey: config.key, 'Content-Type': 'application/json', Prefer: 'return=minimal' },
      body: JSON.stringify(rows),
    }).catch(() => { /* 광고 차단, 오프라인 등. 학습에는 영향을 주지 않는다. */ });
  }

  return {
    track(name, props, once) {
      if (once !== undefined) {
        const key = name + ':' + once;
        if (sent.has(key)) return;
        sent.add(key);
      }
      if (!isValidEvent(name, props)) return;
      queue.push({ anon_id: config.anonId, name, props, variant: config.variant, env: config.env });
      if (timer === undefined) timer = setTimeout(flush, config.flushDelay ?? 2000);
    },
    flush,
  };
}

/** 아무것도 보내지 않는 전송기. 키가 없거나 테스트 중일 때 쓴다. */
export const noopTracker: Tracker = { track() {}, flush() {} };
