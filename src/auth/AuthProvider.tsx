import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import type { Session } from '@supabase/auth-js';
import { authCallbackUrl, authClient, authErrorMessage } from './client';
import { switchStudyOwner } from '../store';
import { flushStudySync, startSync } from '../sync/engine';
import { clearMemberCache, withdraw } from './membership';
import { getStorageOwner } from '../lib/storage';
import { logOperation } from '../sync/api';

type AuthState = {
  session: Session | null;
  loading: boolean;
  busy: boolean;
  error: string;
  signIn: () => Promise<void>;
  signOut: () => Promise<void>;
  deleteAccount: (confirmation: string) => Promise<void>;
  notice: string;
};
const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(Boolean(authClient));
  const [notice, setNotice] = useState('');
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
    const restore = (event: PageTransitionEvent) => {
      if (event.persisted) setBusy(false);
    };
    window.addEventListener('pageshow', restore);
    const params = new URLSearchParams(location.search);
    let active = true;
    const { data: { subscription } } = authClient.auth.onAuthStateChange((_event, next) => {
      if (active) {
        if (next && getStorageOwner() !== next.user.id) { setNotice(''); setError(''); }
        switchStudyOwner(next?.user.id ?? null);
        setSession(next);
      }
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
    return () => { active = false; subscription.unsubscribe(); window.removeEventListener('pageshow', restore); };
  }, []);

  const signIn = async () => {
    if (busy || loading) return;
    setError('');
    setNotice('');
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
      if (!session || getStorageOwner() !== session.user.id) return;
      logOperation(session.user.id, 'logout_requested');
      const { error: failure } = await authClient.auth.signOut({ scope: 'local' });
      if (failure) throw failure;
      switchStudyOwner(null);
      setSession(null);
      setNotice('로그아웃했어요. 비회원 기록을 보여드려요.');
    } catch { if (session) logOperation(session.user.id, 'auth_failed', 'auth'); setError('로그아웃하지 못했어요. 다시 시도해 주세요.'); }
    finally { setBusy(false); }
  };

  const deleteAccount = async (confirmation: string) => {
    if (!authClient || !session || busy || confirmation !== '탈퇴') return;
    const owner = session.user.id;
    setBusy(true);
    setError('');
    try {
      const result = await withdraw(owner, confirmation);
      if (result === 'reauth') {
        setError('본인 확인을 위해 로그아웃 후 다시 로그인해 주세요.');
        return;
      }
      if (result === 'pending') {
        setError('탈퇴가 아직 끝나지 않았어요. 잠시 후 다시 시도해 주세요. 본인 확인이 필요하면 카카오로 다시 로그인해 주세요.');
        return;
      }
      // 서버의 삭제 응답을 받은 뒤에만 이 계정의 캐시와 세션을 정리합니다.
      const active = getStorageOwner() === owner;
      if (active) startSync(null);
      const cleared = clearMemberCache(owner);
      if (!active) return;
      let signedOut = false;
      try {
        const current = await authClient.auth.getSession();
        if (current.data.session && current.data.session.user.id !== owner) return;
        signedOut = !(await authClient.auth.signOut({ scope: 'local' })).error;
      } catch { /* 서버 탈퇴 결과와 이 기기의 정리 결과를 구분합니다. */ }
      if (getStorageOwner() && getStorageOwner() !== owner) return;
      switchStudyOwner(null);
      setSession(null);
      setNotice(cleared && signedOut ? '회원탈퇴가 완료됐어요. 비회원 기록은 그대로예요.' :
        '탈퇴는 완료됐지만 기기 정리가 필요해요. 이 사이트의 저장 데이터를 확인해 주세요.');
    } catch {
      setError('탈퇴 완료를 확인하지 못했어요. 연결과 로그인 상태를 확인해 주세요.');
    } finally { setBusy(false); }
  };

  return <AuthContext.Provider value={{ session, loading, busy, error, signIn, signOut, deleteAccount, notice }}>{loading ? <div className="auth-loading" role="status">기록 불러오는 중…</div> : children}</AuthContext.Provider>;
}

export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) throw new Error('AuthProvider is required');
  return value;
}
