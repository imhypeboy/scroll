import { authClient } from '../auth/client';
import type { Snapshot } from './snapshot';

export class SyncError extends Error {
  constructor(public code: 'network' | 'auth' | 'server' | 'conflict' | 'storage', public status = 0) { super(code); }
}
export async function rpc(name: string, body: unknown, owner: string, signal?: AbortSignal) {
  const session = (await authClient?.auth.getSession())?.data.session;
  const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
  if (!session || session.user.id !== owner || !key) throw new SyncError('auth');
  let response: Response;
  try {
    response = await fetch(import.meta.env.VITE_SUPABASE_URL + '/rest/v1/rpc/' + name, {
      method: 'POST', headers: { apikey: key, Authorization: 'Bearer ' + session.access_token, 'Content-Type': 'application/json' },
      body: JSON.stringify(body), signal: signal ?? AbortSignal.timeout(12000),
    });
  } catch { throw new SyncError('network'); }
  if (!response.ok) throw new SyncError(response.status === 401 || response.status === 403 ? 'auth' : 'server', response.status);
  return response.json();
}
export type CloudRecord = { revision: number; snapshot: Snapshot; updated_at: string } | null;
export const fetchRecord = (owner: string, signal?: AbortSignal): Promise<CloudRecord> => rpc('read_study_record', {}, owner, signal);
export const writeRecord = (owner: string, revision: number, snapshot: Snapshot, signal?: AbortSignal): Promise<CloudRecord> => rpc('save_study_record', { expected_revision: revision, payload: snapshot }, owner, signal);

export type Operation = 'sync_ok' | 'sync_failed' | 'sync_conflict' | 'auth_failed' | 'logout_requested' | 'client_error';
/** Fixed labels only: never transmit raw errors, URLs, tokens, names or study payloads. */
export function logOperation(owner: string, operation: Operation, code = 'ok', duration = 0) {
  if (import.meta.env.MODE === 'test') return;
  void rpc('record_operation', { operation, result_code: code, duration_ms: Math.min(120000, Math.max(0, Math.round(duration))), request_id: crypto.randomUUID(), environment: location.hostname === 'scroll-seven-lovat.vercel.app' ? 'prod' : 'dev' }, owner).catch(() => {});
}
