import type { Session } from '@supabase/auth-js';

export const WITHDRAW_RETURN_HASH = '#me/withdraw';
const KEY = 'hancut-withdraw-return-v1';
const MAX_AGE = 10 * 60_000;

// This is only a UI hint for resuming a screen. It confers no server authority.
type Attempt = { owner: string; previousSession: string; started: number };
function sessionId(session: Session | null): string {
  try {
    const payload = session?.access_token?.split('.')[1];
    if (!payload) return '';
    const id: unknown = JSON.parse(atob(payload.replace(/-/g, '+').replace(/_/g, '/'))).session_id;
    return typeof id === 'string' && id ? id : '';
  } catch { return ''; }
}

export function forgetWithdrawalReturn() {
  try { sessionStorage.removeItem(KEY); } catch { /* storage can be disabled */ }
}

export function prepareWithdrawalReturn(session: Session): boolean {
  forgetWithdrawalReturn();
  const previousSession = sessionId(session);
  if (!previousSession) return false;
  try {
    sessionStorage.setItem(KEY, JSON.stringify({ owner: session.user.id, previousSession, started: Date.now() } satisfies Attempt));
    return true;
  } catch { return false; }
}

export function takeWithdrawalReturn(session: Session | null): string | null {
  try {
    const raw = sessionStorage.getItem(KEY);
    // Remove even invalid or stale attempts. Reloading cannot repeat the return.
    sessionStorage.removeItem(KEY);
    const attempt = raw ? JSON.parse(raw) as Partial<Attempt> : null;
    const fresh = sessionId(session);
    if (!session || !attempt || attempt.owner !== session.user.id || typeof attempt.previousSession !== 'string' ||
        !fresh || fresh === attempt.previousSession || !session.provider_token || typeof attempt.started !== 'number') return null;
    const age = Date.now() - attempt.started;
    return age >= 0 && age <= MAX_AGE ? session.user.id : null;
  } catch { return null; }
}
