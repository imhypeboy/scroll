import { authClient } from './client';
import { CONCEPT_KEY, RECORD_KEY, WALLPAPER_KEY } from '../lib/storage';

export type Eligibility = 'ready' | 'reauth' | 'unavailable' | 'offline';
export type WithdrawalResult = 'deleted' | 'reauth' | 'pending';
type Reply = 'ready' | 'reauth' | 'unavailable' | 'retry' | 'pending' | 'deleted';

async function membershipRequest(owner: string, action: 'status' | 'withdraw', confirmation?: string): Promise<Reply> {
  const url = import.meta.env.VITE_SUPABASE_URL;
  const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
  const session = (await authClient?.auth.getSession())?.data.session;
  if (!session || session.user.id !== owner) return 'reauth';
  if (!url || !key) return 'unavailable';
  const r = await fetch(url.replace(/\/+$/, '') + '/functions/v1/hancut-withdraw', {
    method: 'POST',
    headers: { apikey: key, Authorization: 'Bearer ' + session.access_token, 'Content-Type': 'application/json' },
    body: JSON.stringify(action === 'status' ? { action } : { action, confirmation, providerToken: session.provider_token ?? undefined }),
    // Never keep the Kakao token in a new store; send it only for the final, explicit action.
    cache: 'no-store', signal: AbortSignal.timeout(45_000),
  });
  if (r.status === 404) return 'unavailable';
  if (r.status === 401) return 'reauth';
  const data = await r.json();
  if (!r.ok && data?.state !== 'unavailable' && data?.state !== 'retry') throw new Error('withdrawal_request_failed');
  if (['ready', 'reauth', 'unavailable', 'retry', 'pending', 'deleted'].includes(data?.state)) return data.state;
  throw new Error('unexpected_response');
}

export async function eligibility(owner: string): Promise<Eligibility> {
  try {
    const state = await membershipRequest(owner, 'status');
    return state === 'ready' || state === 'reauth' || state === 'unavailable' ? state : 'offline';
  } catch { return 'offline'; }
}

export async function withdraw(owner: string, confirmation: string): Promise<WithdrawalResult> {
  if (confirmation !== '탈퇴') throw new Error('confirmation_required');
  const result = await membershipRequest(owner, 'withdraw', confirmation);
  if (result !== 'deleted' && result !== 'reauth' && result !== 'pending') throw new Error('withdrawal_not_confirmed');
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
