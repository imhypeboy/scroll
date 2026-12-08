// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
const api = vi.hoisted(() => ({ fetchRecord: vi.fn(), writeRecord: vi.fn(), logOperation: vi.fn() }));
vi.mock('./api', async (original) => ({ ...await original<typeof import('./api')>(), ...api }));
vi.mock('../analytics', () => ({ track: vi.fn() }));
import { Engine } from './engine';
import { emptySnapshot, mergeSnapshots, readSnapshot, type Snapshot } from './snapshot';
import { getState, switchStudyOwner, toggleSaved, viewCard } from '../store';

let engine: Engine;
let cloud: { revision: number; snapshot: Snapshot; updated_at: string } | null;
beforeEach(() => {
  vi.useFakeTimers(); vi.clearAllMocks(); localStorage.clear(); switchStudyOwner(null); switchStudyOwner('a'); cloud = null;
  api.fetchRecord.mockImplementation(async () => structuredClone(cloud));
  api.writeRecord.mockImplementation(async (_owner, revision, snapshot) => {
    if (revision !== (cloud?.revision ?? 0)) return null;
    cloud = { revision: revision + 1, snapshot: structuredClone(snapshot), updated_at: '2026-12-09T00:00:00Z' }; return structuredClone(cloud);
  });
  engine = new Engine('a');
});
afterEach(() => { engine.stop(); vi.useRealTimers(); switchStudyOwner(null); });

describe('study cloud synchronization', () => {
  it('uploads a bookmark, then restores server data into a fresh account cache without repeated writes', async () => {
    toggleSaved('prehistoric-lesson-1'); expect(await engine.flush()).toBe(true);
    expect(cloud?.snapshot.concept.saved).toEqual(['prehistoric-lesson-1']);
    engine.stop(); localStorage.clear(); switchStudyOwner(null); switchStudyOwner('a'); engine = new Engine('a');
    expect(await engine.flush()).toBe(true);
    expect(getState().concept.saved).toEqual(['prehistoric-lesson-1']);
    expect(api.writeRecord).toHaveBeenCalledTimes(1);
    await engine.flush(); expect(api.writeRecord).toHaveBeenCalledTimes(1);
  });
  it('retains failed pending changes over reload and uploads them on retry', async () => {
    await engine.flush(); toggleSaved('prehistoric-lesson-2');
    api.fetchRecord.mockRejectedValueOnce(new Error('offline'));
    expect(await engine.flush()).toBe(false);
    engine.stop(); switchStudyOwner(null); switchStudyOwner('a'); engine = new Engine('a');
    expect(await engine.flush()).toBe(true); expect(cloud?.snapshot.concept.saved).toContain('prehistoric-lesson-2');
  });
  it('merges a racing device update and retries with the new revision', async () => {
    await engine.flush(); toggleSaved('prehistoric-lesson-1');
    api.writeRecord.mockImplementationOnce(async () => { cloud!.revision++; cloud!.snapshot.concept.saved.push('prehistoric-lesson-2'); return null; });
    expect(await engine.flush()).toBe(true);
    expect(new Set(cloud!.snapshot.concept.saved)).toEqual(new Set(['prehistoric-lesson-1','prehistoric-lesson-2']));
    expect(api.logOperation).toHaveBeenCalledWith('a', 'sync_conflict');
  });
  it('does not apply an old account response after logout/account change', async () => {
    let resolve!: (value: unknown) => void;
    api.fetchRecord.mockImplementationOnce(() => new Promise((r) => { resolve = r; }));
    const pending = engine.flush(); engine.stop(); switchStudyOwner('b');
    const snapshot = emptySnapshot(); snapshot.concept.saved = ['prehistoric-lesson-1'];
    resolve({ revision: 3, snapshot, updated_at: '' }); await pending;
    expect(getState().concept.saved).toEqual([]); expect(api.writeRecord).not.toHaveBeenCalled();
  });
  it('preserves edits made during an upload, queues a second write and then settles', async () => {
    await engine.flush(); toggleSaved('prehistoric-lesson-1');
    api.writeRecord.mockImplementationOnce(async (_owner, revision, snapshot) => {
      toggleSaved('prehistoric-lesson-2'); cloud = { revision: revision + 1, snapshot: structuredClone(snapshot), updated_at: '' }; return structuredClone(cloud);
    });
    expect(await engine.flush()).toBe(false);
    expect(readSnapshot().concept.saved).toContain('prehistoric-lesson-2');
    expect(await engine.flush()).toBe(true); expect(cloud?.snapshot.concept.saved).toContain('prehistoric-lesson-2');
  });
  it('propagates bookmark removal and retains independent progress', () => {
    const base = emptySnapshot(); base.concept.saved = ['prehistoric-lesson-1'];
    const local = structuredClone(base); local.concept.saved = []; local.concept.seen = ['prehistoric-lesson-1'];
    const remote = structuredClone(base); remote.concept.saved.push('prehistoric-lesson-2'); remote.concept.seen = ['prehistoric-lesson-3'];
    const merged = mergeSnapshots(base, local, remote);
    expect(merged.concept.saved).toEqual(['prehistoric-lesson-2']); expect(merged.concept.seen).toHaveLength(2);
  });
  it('batches rapid card views into one write', async () => {
    await engine.flush();
    viewCard('prehistoric','prehistoric-lesson-1',true); viewCard('prehistoric','prehistoric-lesson-2',true);
    await vi.advanceTimersByTimeAsync(1200);
    expect(api.writeRecord).toHaveBeenCalledTimes(2);
  });
  it('reopens review after a new offline wrong answer despite a correct answer on another device', () => {
    const base = emptySnapshot(); base.record.missed.q = 1;
    const local = structuredClone(base); local.record.missed.q = 2;
    const remote = structuredClone(base); remote.record.reviewed.q = true;
    expect(mergeSnapshots(base, local, remote).record.reviewed.q).toBeUndefined();
  });
  it('does not turn failed local restoration into a remote bookmark deletion on retry', async () => {
    const snapshot = emptySnapshot(); snapshot.concept.saved = ['prehistoric-lesson-1'];
    cloud = { revision: 5, snapshot, updated_at: '' };
    const storage = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('quota'); });
    expect(await engine.flush()).toBe(false);
    storage.mockRestore();
    expect(await engine.flush()).toBe(true);
    expect(cloud.snapshot.concept.saved).toEqual(['prehistoric-lesson-1']);
    expect(api.writeRecord).not.toHaveBeenCalled();
  });
  it('backs up a live edit even when the local cache write fails', async () => {
    await engine.flush();
    const storage = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('quota'); });
    toggleSaved('prehistoric-lesson-2');
    expect(await engine.flush()).toBe(false); // server saved, local cache still failed
    expect(cloud?.snapshot.concept.saved).toContain('prehistoric-lesson-2');
    storage.mockRestore();
    expect(await engine.flush()).toBe(true);
    expect(getState().concept.saved).toContain('prehistoric-lesson-2');
  });
});
