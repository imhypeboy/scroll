import { afterEach, describe, expect, it, vi } from 'vitest';
import { assignVariant, daysSinceLastVisit, getAnonId } from './identity';
import { resolveEnv } from './index';
import { EVENT_NAMES, isValidEvent } from './schema';
import { createTracker } from './tracker';

function memoryStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => { data.set(key, value); },
    removeItem: (key: string) => { data.delete(key); },
    data,
  };
}

describe('schema', () => {
  it('accepts known events with small props', () => {
    for (const name of EVENT_NAMES) expect(isValidEvent(name, {})).toBe(true);
  });

  it('rejects unknown names, non-object props and props over 1000 bytes', () => {
    expect(isValidEvent('page_view', {})).toBe(false);
    expect(isValidEvent('card_view', null)).toBe(false);
    expect(isValidEvent('card_view', [])).toBe(false);
    // 한글은 3바이트라서 글자 수가 아니라 바이트로 잰다.
    expect(isValidEvent('card_view', { text: '가'.repeat(330) })).toBe(false);
    expect(isValidEvent('card_view', { text: '가'.repeat(320) })).toBe(true);
  });
});

describe('identity', () => {
  it('keeps the same anonymous id once created', () => {
    const storage = memoryStorage();
    const id = getAnonId(storage);
    expect(id).toMatch(/^[0-9a-f-]{36}$/);
    expect(getAnonId(storage)).toBe(id);
  });

  it('replaces a malformed stored id', () => {
    const storage = memoryStorage({ 'hancut-anon-id-v1': 'not-a-uuid' });
    expect(getAnonId(storage)).not.toBe('not-a-uuid');
  });

  it('assigns the same variant to the same id and splits ids roughly in half', () => {
    const id = '0f8fad5b-d9cb-469f-a165-70867728950e';
    expect(assignVariant(id)).toBe(assignVariant(id));
    const ids = Array.from({ length: 2000 }, () => crypto.randomUUID());
    const a = ids.filter((value) => assignVariant(value) === 'A').length;
    expect(a).toBeGreaterThan(850);
    expect(a).toBeLessThan(1150);
  });

  it('counts days since the last visit', () => {
    const storage = memoryStorage();
    expect(daysSinceLastVisit('2026-12-01', storage)).toBeNull();
    expect(daysSinceLastVisit('2026-12-01', storage)).toBe(0);
    expect(daysSinceLastVisit('2026-12-03', storage)).toBe(2);
  });
});

describe('resolveEnv', () => {
  it('counts only the production host as prod', () => {
    expect(resolveEnv('scroll-seven-lovat.vercel.app', '', memoryStorage())).toBe('prod');
    expect(resolveEnv('localhost', '', memoryStorage())).toBe('dev');
    expect(resolveEnv('scroll-git-x.vercel.app', '', memoryStorage())).toBe('dev');
  });

  it('remembers ?events=dev until ?events=prod', () => {
    const storage = memoryStorage();
    expect(resolveEnv('scroll-seven-lovat.vercel.app', '?events=dev', storage)).toBe('dev');
    expect(resolveEnv('scroll-seven-lovat.vercel.app', '', storage)).toBe('dev');
    expect(resolveEnv('scroll-seven-lovat.vercel.app', '?events=prod', storage)).toBe('prod');
  });
});

describe('tracker', () => {
  afterEach(() => { vi.useRealTimers(); });

  const setup = () => {
    vi.useFakeTimers();
    const fetch = vi.fn((_url: string, _init: RequestInit) => Promise.resolve(new Response(null, { status: 201 })));
    const tracker = createTracker({
      url: 'https://example.supabase.co/', key: 'sb_publishable_test', env: 'dev',
      anonId: '0f8fad5b-d9cb-469f-a165-70867728950e', variant: 'B', fetch: fetch as unknown as typeof globalThis.fetch,
    });
    return { fetch, tracker };
  };

  it('batches events into one insert with only the apikey header', () => {
    const { fetch, tracker } = setup();
    tracker.track('session_start', { days_since_last: null });
    tracker.track('review_open', { wrong_count: 3 });
    expect(fetch).not.toHaveBeenCalled();
    vi.advanceTimersByTime(2000);
    expect(fetch).toHaveBeenCalledTimes(1);
    const [url, init] = fetch.mock.calls[0];
    expect(url).toBe('https://example.supabase.co/rest/v1/events');
    expect(init.headers).toEqual({ apikey: 'sb_publishable_test', 'Content-Type': 'application/json', Prefer: 'return=minimal' });
    expect(init.keepalive).toBe(true);
    expect(JSON.parse(init.body as string)).toEqual([
      { anon_id: '0f8fad5b-d9cb-469f-a165-70867728950e', name: 'session_start', props: { days_since_last: null }, variant: 'B', env: 'dev' },
      { anon_id: '0f8fad5b-d9cb-469f-a165-70867728950e', name: 'review_open', props: { wrong_count: 3 }, variant: 'B', env: 'dev' },
    ]);
  });

  it('sends an event with the same once key only once', () => {
    const { fetch, tracker } = setup();
    const props = { card_id: 'a-lesson-1', topic_id: 'a', era: '고려', position: 1, kind: 'lesson' as const };
    tracker.track('card_view', props, 'a-lesson-1');
    tracker.track('card_view', props, 'a-lesson-1');
    tracker.flush();
    expect(JSON.parse(fetch.mock.calls[0][1].body as string)).toHaveLength(1);
  });

  it('drops invalid events and ignores network failures', async () => {
    const { fetch, tracker } = setup();
    fetch.mockImplementationOnce(() => Promise.reject(new TypeError('blocked')));
    tracker.track('nope' as 'review_open', { wrong_count: 1 });
    tracker.flush();
    expect(fetch).not.toHaveBeenCalled();
    tracker.track('review_open', { wrong_count: 1 });
    tracker.flush();
    await Promise.resolve();
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});
