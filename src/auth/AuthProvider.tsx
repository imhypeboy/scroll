import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import type { Session } from '@supabase/auth-js';
import { authCallbackUrl, authClient, authErrorMessage } from './client';
import { switchStudyOwner } from '../store';
import { flushStudySync, startSync } from '../sync/engine';
import { clearMemberCache, withdraw } from './membership';
import { getStorageOwner } from '../lib/storage';
import { logOperation } from '../sync/api';
import { forgetWithdrawalReturn, prepareWithdrawalReturn, takeWithdrawalReturn, WITHDRAW_RETURN_HASH } from './withdrawReturn';

export type WithdrawalOutcome = 'deleted' | 'reauth' | 'pending' | 'unconfirmed' | 'busy';
type Notice = { text: string; tone: 'neutral' | 'success' | 'warning' };

type AuthState = {
  session: Session | null;
  loading: boolean;
  busy: boolean;
  error: string;
  signIn: () => Promise<void>;
  signOut: () => Promise<void>;
  deleteAccount: () => Promise<WithdrawalOutcome>;
  reauthenticateWithdrawal: (owner: string) => Promise<void>;
  withdrawalReturnOwner: string | null;
  clearWithdrawalReturn: () => void;
  notice: Notice | null;
};
const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(Boolean(authClient));
  const [notice, setNotice] = useState<Notice | null>(null);
  const [withdrawalReturnOwner, setWithdrawalReturnOwner] = useState<string | null>(null);
  const deleting = useRef(false);
  const clearWithdrawalReturn = useCallback(() => setWithdrawalReturnOwner(null), []);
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
    const isWithdrawalCallback = location.hash === WITHDRAW_RETURN_HASH;
    let active = true;
    const { data: { subscription } } = authClient.auth.onAuthStateChange((_event, next) => {
      if (active) {
        if (next && getStorageOwner() !== next.user.id) { setNotice(null); setError(''); setWithdrawalReturnOwner(null); }
        switchStudyOwner(next?.user.id ?? null);
        setSession(next);
      }
    });
    // 초기화의 코드 교환 오류는 getSession에 전달되지 않으므로 따로 확인한다.
    void client.auth.initialize().then(async ({ error: initializationError }) => {
      const { data, error: failure } = await client.auth.getSession();
      if (!active) return;
      const callbackError = params.get('error');
      const didFail = Boolean(initializationError || failure || callbackError || (params.has('code') && !data.session));
      if (isWithdrawalCallback) {
        const owner = takeWithdrawalReturn(didFail ? null : data.session);
        if (owner) setWithdrawalReturnOwner(owner);
        else setNotice({ tone: 'warning', text: '본인 확인을 마치지 못했어요. 탈퇴 확인은 열리지 않았어요. 같은 계정으로 계정 관리에서 다시 시도해 주세요.' });
      } else {
        forgetWithdrawalReturn();
        if (didFail) setError(authErrorMessage(callbackError ?? undefined));
      }
      switchStudyOwner(data.session?.user.id ?? null);
      setSession(data.session);
      setLoading(false);
      if (params.has('code') || callbackError || isWithdrawalCallback) {
        ['code', 'error', 'error_code', 'error_description'].forEach((key) => params.delete(key));
        const query = params.toString();
        history.replaceState(null, '', location.pathname + (query ? '?' + query : '') + (isWithdrawalCallback ? '#me' : location.hash));
      }
    }).catch(() => {
      if (active) {
        switchStudyOwner(null); setLoading(false); setError(authErrorMessage());
        if (isWithdrawalCallback) {
          forgetWithdrawalReturn();
          ['code', 'error', 'error_code', 'error_description'].forEach((key) => params.delete(key));
          const query = params.toString();
          history.replaceState(null, '', location.pathname + (query ? '?' + query : '') + '#me');
        }
      }
    });
    return () => { active = false; subscription.unsubscribe(); window.removeEventListener('pageshow', restore); };
  }, []);

  const signInToKakao = async (owner?: string) => {
    if (busy || loading) return;
    setError('');
    setNotice(null);
    setWithdrawalReturnOwner(null);
    if (!authClient) { setError('카카오 로그인 연결을 준비하고 있어요. 지금은 로그인 없이 이용할 수 있어요.'); return; }
    if (owner && session?.user.id !== owner) {
      setError('탈퇴하려는 계정으로 다시 로그인해 주세요.');
      return;
    }
    const screen = owner && session && prepareWithdrawalReturn(session) ? 'withdraw' : 'login';
    if (screen === 'login') forgetWithdrawalReturn();
    setBusy(true);
    try {
      const { error: failure } = await authClient.auth.signInWithOAuth({
        provider: 'kakao',
        // scopes는 공급자 기본값에 추가되므로 Kakao의 scope를 직접 지정한다.
        options: { redirectTo: authCallbackUrl(location.origin, screen), queryParams: { scope: 'profile_nickname' } },
      });
      if (failure) throw failure;
    } catch { forgetWithdrawalReturn(); setError(authErrorMessage()); setBusy(false); }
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
      setNotice({ tone: 'neutral', text: '로그아웃했어요. 비회원 기록을 보여드려요.' });
    } catch { if (session) logOperation(session.user.id, 'auth_failed', 'auth'); setError('로그아웃하지 못했어요. 다시 시도해 주세요.'); }
    finally { setBusy(false); }
  };

  // The screen exposes this action only on the one final, explicit destructive button.
  const deleteAccount = async (): Promise<WithdrawalOutcome> => {
    if (busy || deleting.current) return 'busy';
    if (!authClient || !session) return 'reauth';
    const owner = session.user.id;
    deleting.current = true;
    setBusy(true);
    setError('');
    try {
      const result = await withdraw(owner, '탈퇴');
      if (result !== 'deleted') return result;
      // Confirmed server deletion only: never clear a new owner or any guest records.
      const active = getStorageOwner() === owner;
      if (active) startSync(null);
      const cleared = clearMemberCache(owner);
      if (!active) return 'deleted';
      let signedOut = false;
      try {
        const current = await authClient.auth.getSession();
        if (current.data.session && current.data.session.user.id !== owner) return 'deleted';
        signedOut = !(await authClient.auth.signOut({ scope: 'local' })).error;
      } catch { /* Server deletion and cleanup on this device are separate outcomes. */ }
      if (getStorageOwner() && getStorageOwner() !== owner) return 'deleted';
      switchStudyOwner(null);
      setSession(null);
      setNotice(cleared && signedOut
        ? { tone: 'success', text: '계정을 삭제했어요. 비회원 기록은 그대로예요.' }
        : { tone: 'warning', text: '계정은 삭제됐지만 이 기기의 정리가 끝나지 않았어요. 이 사이트의 저장 데이터를 확인해 주세요.' });
      return 'deleted';
    } catch { return 'unconfirmed'; }
    finally { deleting.current = false; setBusy(false); }
  };

  return <AuthContext.Provider value={{ session, loading, busy, error, signIn: () => signInToKakao(), signOut, deleteAccount, reauthenticateWithdrawal: signInToKakao, withdrawalReturnOwner, clearWithdrawalReturn, notice }}>{loading ? <div className="auth-loading" role="status">기록 불러오는 중…</div> : children}</AuthContext.Provider>;
}

export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) throw new Error('AuthProvider is required');
  return value;
}
