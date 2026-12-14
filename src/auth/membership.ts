import { rpc, SyncError } from '../sync/api';
import { CONCEPT_KEY, RECORD_KEY, WALLPAPER_KEY } from '../lib/storage';

export type Eligibility = 'ready' | 'reauth' | 'unavailable' | 'offline';

export async function eligibility(owner: string): Promise<Eligibility> {
  try {
    const result = await rpc('hancut_membership', { action: 'status' }, owner);
    return result === 'ready' || result === 'reauth' ? result : 'unavailable';
  } catch (error) {
    if (error instanceof SyncError && error.status === 404) return 'unavailable';
    return 'offline';
  }
}

export async function withdraw(owner: string, confirmation: string) {
  if (confirmation !== '탈퇴') throw new Error('confirmation_required');
  const result = await rpc('hancut_membership', { action: 'withdraw', confirmation }, owner);
  if (result !== 'deleted' && result !== 'reauth') throw new Error('unexpected_response');
  return result;
}

export function clearMemberCache(owner: string) {
  let cleared = true;
  for (const key of [CONCEPT_KEY, RECORD_KEY, WALLPAPER_KEY, 'hancut-sync-v1']) {
    try { localStorage.removeItem(key + ':user:' + encodeURIComponent(owner)); }
    catch { cleared = false; }
  }
  return cleared;
}
