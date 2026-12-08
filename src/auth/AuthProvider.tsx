import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import type { Session } from '@supabase/auth-js';
import { authCallbackUrl, authClient, authErrorMessage } from './client';
import { switchStudyOwner } from '../store';
import { flushStudySync, startSync } from '../sync/engine';
import { logOperation } from '../sync/api';

type AuthState = {
  session: Session | null;
  loading: boolean;
  busy: boolean;
  error: string;
  signIn: () => Promise<void>;
  signOut: () => Promise<void>;
};
const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(Boolean(authClient));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => startSync(session?.user.id ?? null), [session?.user.id]);
  useEffect(() => {
    if (!session) return;
    const report = () => logOperation(session.user.id, 'client_error', 'runtime');
    window.addEventListener('error', report); window.addEventListener('unhandledrejection', report);
    return () => { window.removeEventListener('error', report); window.removeEventListener('unhandledrejection', report); };
  }, [session?.user.id]);

  useEffect(() => {
    if (!authClient) return;
    const client = authClient;
    const params = new URLSearchParams(location.search);
    let active = true;
    const { data: { subscription } } = authClient.auth.onAuthStateChange((_event, next) => {
      if (active) { switchStudyOwner(next?.user.id ?? null); setSession(next); }
    });
    // 초기화의 코드 교환 오류는 getSession에 전달되지 않으므로 따로 확인한다.
    void client.auth.initialize().then(async ({ error: initializationError }) => {
      const { data, error: failure } = await client.auth.getSession();
      if (!active) return;
      const callbackError = params.get('error');
      if (initializationError || failure || callbackError || (params.has('code') && !data.session)) setError(authErrorMessage(callbackError ?? undefined));
      switchStudyOwner(data.session?.user.id ?? null);
      setSession(data.session);
      setLoading(false);
      if (params.has('code') || callbackError) {
        ['code', 'error', 'error_code', 'error_description'].forEach((key) => params.delete(key));
        const query = params.toString();
        history.replaceState(null, '', location.pathname + (query ? '?' + query : '') + location.hash);
      }
    }).catch(() => {
      if (active) { switchStudyOwner(null); setLoading(false); setError(authErrorMessage()); }
    });
    return () => { active = false; subscription.unsubscribe(); };
  }, []);

  const signIn = async () => {
    if (busy || loading) return;
    setError('');
    if (!authClient) { setError('카카오 로그인 연결을 준비하고 있어요. 지금은 로그인 없이 이용할 수 있어요.'); return; }
    setBusy(true);
    try {
      const { error: failure } = await authClient.auth.signInWithOAuth({
        provider: 'kakao',
        // scopes는 공급자 기본값에 추가되므로 Kakao의 scope를 직접 지정한다.
        options: { redirectTo: authCallbackUrl(location.origin), queryParams: { scope: 'profile_nickname' } },
      });
      if (failure) throw failure;
    } catch { setError(authErrorMessage()); setBusy(false); }
  };

  const signOut = async () => {
    if (!authClient || busy) return;
    setBusy(true); setError('');
    try {
      // Pending changes remain in the account's local cache even if the network fails.
      await flushStudySync();
      if (session) logOperation(session.user.id, 'logout_requested');
      const { error: failure } = await authClient.auth.signOut({ scope: 'local' });
      if (failure) throw failure;
      switchStudyOwner(null);
      setSession(null);
    } catch { if (session) logOperation(session.user.id, 'auth_failed', 'auth'); setError('로그아웃하지 못했어요. 다시 시도해 주세요.'); }
    finally { setBusy(false); }
  };

  return <AuthContext.Provider value={{ session, loading, busy, error, signIn, signOut }}>{loading ? <div className="auth-loading" role="status">기록 불러오는 중…</div> : children}</AuthContext.Provider>;
}

export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) throw new Error('AuthProvider is required');
  return value;
}
