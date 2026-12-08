import { useSyncExternalStore } from 'react';
import { CONCEPT_KEY, RECORD_KEY, WALLPAPER_KEY, getStorageOwner, onStudySave, save } from '../lib/storage';
import { getState, refreshStudyRecords } from '../store';
import { fetchRecord, writeRecord, logOperation, SyncError } from './api';
import { emptySnapshot, mergeSnapshots, parseSnapshot, type Snapshot } from './snapshot';
import { defaultWallpaper } from '../lib/wallpapers';

type SyncState = { status: 'guest' | 'syncing' | 'saved' | 'pending' | 'error'; updatedAt: string | null; code: string };
let state: SyncState = { status: 'guest', updatedAt: null, code: '' };
const listeners = new Set<() => void>();
function publish(update: Partial<SyncState>) { state = { ...state, ...update }; listeners.forEach((fn) => fn()); }
export const useSyncState = () => useSyncExternalStore((fn) => { listeners.add(fn); return () => { listeners.delete(fn); }; }, () => state);
let current: Engine | null = null;
// JSON object key order may differ between Postgres and the browser.
function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([key, child]) => [key, canonical(child)]));
  return value;
}
const equal = (a: unknown, b: unknown) => JSON.stringify(canonical(a)) === JSON.stringify(canonical(b));
function liveSnapshot(): Snapshot {
  const { concept, record, wallpaper } = getState();
  return { concept, record, wallpaper: wallpaper.id === defaultWallpaper.id ? null : wallpaper.id };
}

export class Engine {
  private base = emptySnapshot();
  private revision = 0;
  private stopped = false;
  private applying = false;
  private timer?: ReturnType<typeof setTimeout>;
  private interval?: ReturnType<typeof setInterval>;
  private running: Promise<boolean> | null = null;
  private controller: AbortController | null = null;
  private retries = 0;
  private unsubscribe: () => void;
  private key: string;
  constructor(private owner: string) {
    this.key = 'hancut-sync-v1:user:' + encodeURIComponent(owner);
    try {
      const meta = JSON.parse(localStorage.getItem(this.key) ?? 'null');
      if (meta && Number.isSafeInteger(meta.revision) && meta.revision >= 0) { this.base = parseSnapshot(meta.base); this.revision = meta.revision; }
    } catch { /* Local records remain the recoverable source. */ }
    this.unsubscribe = onStudySave((success) => {
      if (this.applying || !this.active()) return;
      publish({ status: success ? 'pending' : 'error', code: success ? '' : 'storage' }); this.persist(); this.schedule(1200);
    });
    window.addEventListener('online', this.wake);
    window.addEventListener('focus', this.wake);
    window.addEventListener('storage', this.storage);
    document.addEventListener('visibilitychange', this.visibility);
    this.interval = setInterval(() => { if (document.visibilityState !== 'hidden') this.wake(); }, 60000);
    publish({ status: 'syncing', updatedAt: null, code: '' });
    this.schedule(0);
  }
  private active = () => !this.stopped && getStorageOwner() === this.owner;
  private persist() {
    try { localStorage.setItem(this.key, JSON.stringify({ revision: this.revision, base: this.base })); }
    catch { publish({ code: 'storage' }); }
  }
  private storage = (event: StorageEvent) => {
    if (event.key?.endsWith(':user:' + encodeURIComponent(this.owner))) this.wake();
  };
  private visibility = () => { if (document.visibilityState === 'visible') this.wake(); };
  private wake = () => { if (this.active()) { this.retries = 0; this.schedule(0); } };
  private schedule(delay: number) { clearTimeout(this.timer); this.timer = setTimeout(() => void this.flush(), delay); }
  stop() {
    this.stopped = true; clearTimeout(this.timer); clearInterval(this.interval); this.controller?.abort(); this.unsubscribe();
    window.removeEventListener('online', this.wake); window.removeEventListener('focus', this.wake); window.removeEventListener('storage', this.storage); document.removeEventListener('visibilitychange', this.visibility);
  }
  flush(): Promise<boolean> {
    if (this.running) return this.running;
    if (!this.active()) return Promise.resolve(false);
    clearTimeout(this.timer);
    this.running = this.run().finally(() => { this.running = null; });
    return this.running;
  }
  private apply(snapshot: Snapshot) {
    this.applying = true;
    const ok = save(CONCEPT_KEY, snapshot.concept) && save(RECORD_KEY, snapshot.record) && save(WALLPAPER_KEY, snapshot.wallpaper ?? '');
    this.applying = false;
    if (!ok) throw new SyncError('storage');
    refreshStudyRecords();
  }
  private async run() {
    const start = performance.now();
    publish({ status: 'syncing', code: '' });
    this.controller = new AbortController();
    const deadline = setTimeout(() => this.controller?.abort(), 15000);
    try {
      for (let attempt = 0; attempt < 3; attempt++) {
        const cloud = await fetchRecord(this.owner, this.controller.signal);
        if (!this.active()) return false;
        const remote = cloud ? parseSnapshot(cloud.snapshot) : emptySnapshot();
        const local = liveSnapshot();
        const merged = mergeSnapshots(this.base, local, remote);
        const revision = cloud?.revision ?? 0;
        if (cloud && equal(merged, remote)) {
          this.apply(remote); this.base = remote; this.revision = revision; this.persist();
          publish({ status: 'saved', updatedAt: cloud.updated_at }); this.retries = 0; return true;
        }
        const saved = await writeRecord(this.owner, revision, merged, this.controller.signal);
        if (!this.active()) return false;
        if (!saved) { logOperation(this.owner, 'sync_conflict'); continue; }
        // Edits made while the request was in flight are not overwritten.
        const latest = mergeSnapshots(local, liveSnapshot(), parseSnapshot(saved.snapshot));
        this.apply(latest);
        this.base = parseSnapshot(saved.snapshot); this.revision = saved.revision;
        this.persist(); this.retries = 0;
        const pending = !equal(latest, this.base);
        publish({ status: pending ? 'pending' : 'saved', updatedAt: saved.updated_at });
        if (pending) this.schedule(1200);
        logOperation(this.owner, 'sync_ok', 'ok', performance.now() - start);
        return !pending;
      }
      throw new SyncError('conflict');
    } catch (error) {
      if (!this.active()) return false;
      const code = error instanceof SyncError ? error.code : 'server';
      publish({ status: 'error', code }); this.persist();
      logOperation(this.owner, 'sync_failed', code, performance.now() - start);
      if (this.retries < 3 && code !== 'auth') this.schedule([3000, 10000, 30000][this.retries++]);
      return false;
    } finally { clearTimeout(deadline); this.controller = null; }
  }
}
export function startSync(owner: string | null) {
  current?.stop(); current = null;
  if (owner) current = new Engine(owner);
  else publish({ status: 'guest', updatedAt: null, code: '' });
  return () => { current?.stop(); current = null; };
}
export const retrySync = () => current?.flush() ?? Promise.resolve(false);
export const flushStudySync = retrySync;
