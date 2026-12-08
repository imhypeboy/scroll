import { loadConcept, loadRecord, loadWallpaperId, parseConcept, parseRecord, type ConceptState, type StudyRecord } from '../lib/storage';
import { defaultWallpaper } from '../lib/wallpapers';

export type Snapshot = { concept: ConceptState; record: StudyRecord; wallpaper: string | null };
const normalizeWallpaper = (id: unknown) => typeof id === 'string' && id && id !== defaultWallpaper.id ? id : null;
export const readSnapshot = (): Snapshot => ({ concept: loadConcept(), record: loadRecord(), wallpaper: normalizeWallpaper(loadWallpaperId()) });
export const emptySnapshot = (): Snapshot => ({ concept: parseConcept(null), record: parseRecord(null), wallpaper: null });
export function parseSnapshot(value: unknown): Snapshot {
  const raw = value && typeof value === 'object' ? value as Record<string, unknown> : {};
  return { concept: parseConcept(raw.concept), record: parseRecord(raw.record), wallpaper: normalizeWallpaper(raw.wallpaper) };
}
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const union = (a: string[], b: string[]) => [...new Set([...a, ...b])];
function changedMap<T>(base: Record<string, T>, local: Record<string, T>, remote: Record<string, T>) {
  const result = { ...remote };
  for (const key of new Set([...Object.keys(base), ...Object.keys(local)])) {
    if (!same(base[key], local[key])) {
      if (key in local) result[key] = local[key]; else delete result[key];
    }
  }
  return result;
}
function maxMap(a: Record<string, number>, b: Record<string, number>) {
  const result = { ...a };
  for (const [key, value] of Object.entries(b)) if (Number.isSafeInteger(value) && value >= 0) result[key] = Math.max(result[key] ?? 0, value);
  return result;
}
/** Three-way merge: local changes win for settings/bookmarks; cumulative progress is retained. */
export function mergeSnapshots(base: Snapshot, local: Snapshot, remote: Snapshot): Snapshot {
  const saved = new Set(remote.concept.saved);
  for (const id of base.concept.saved) if (!local.concept.saved.includes(id)) saved.delete(id);
  for (const id of local.concept.saved) if (!base.concept.saved.includes(id)) saved.add(id);
  const days = { ...remote.record.days };
  for (const [day, ids] of Object.entries(local.record.days)) if (Array.isArray(ids)) days[day] = union(Array.isArray(days[day]) ? days[day] : [], ids);
  const reviewed = changedMap(base.record.reviewed, local.record.reviewed, remote.record.reviewed);
  // An additional wrong answer must reopen review, even when the absent flag
  // is identical to the base and another device marked the question reviewed.
  for (const [id, count] of Object.entries(local.record.missed)) {
    if (count > (base.record.missed[id] ?? 0) && !local.record.reviewed[id]) delete reviewed[id];
  }
  return {
    concept: { ...remote.concept,
      era: local.concept.era !== base.concept.era ? local.concept.era : remote.concept.era,
      topic: local.concept.topic !== base.concept.topic ? local.concept.topic : remote.concept.topic,
      saved: [...saved], seen: union(remote.concept.seen, local.concept.seen),
      last: changedMap(base.concept.last, local.concept.last, remote.concept.last),
      attempts: maxMap(remote.concept.attempts, local.concept.attempts), tip: remote.concept.tip || local.concept.tip,
    },
    record: { days, missed: maxMap(remote.record.missed, local.record.missed), reviewed },
    wallpaper: local.wallpaper !== base.wallpaper ? local.wallpaper : remote.wallpaper,
  };
}
