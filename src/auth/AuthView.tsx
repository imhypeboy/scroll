import { useEffect, useLayoutEffect, useRef } from 'react';
import { Icon } from '../components/Icon';
import { useAuth } from './AuthProvider';
import { retrySync, useSyncState } from '../sync/engine';

export function KakaoButton({ signup = false }: { signup?: boolean }) {
  const { signIn, busy, loading } = useAuth();
  return <button type="button" className="kakao-button" disabled={busy || loading} onClick={() => void signIn()}>
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path fill="currentColor" d="M12 3C6.48 3 2 6.58 2 11c0 2.85 1.87 5.35 4.68 6.77l-1.19 4.36a.3.3 0 0 0 .46.33l5.21-3.49c.28.02.56.03.84.03 5.52 0 10-3.58 10-8s-4.48-8-10-8Z" /></svg>
    {loading ? '로그인 확인 중…' : busy ? '카카오로 이동 중…' : signup ? '카카오로 시작하기' : '카카오로 로그인'}
  </button>;
}

export function AuthModal({ mode, onClose }: { mode: 'signup' | 'login'; onClose: () => void }) {
  const { session, error } = useAuth();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const signup = mode === 'signup';
  useLayoutEffect(() => {
    const dialog = dialogRef.current!;
    dialog.showModal();
    document.body.classList.add('auth-open');
    return () => { dialog.close(); document.body.classList.remove('auth-open'); };
  }, []);
  useLayoutEffect(() => {
    titleRef.current?.focus({ preventScroll: true });
    document.title = (signup ? '회원가입' : '로그인') + ' · 한국사 한컷';
  }, [signup]);
  useEffect(() => { if (session) location.replace('#me'); }, [session]);

  return <dialog ref={dialogRef} className="auth-modal" aria-labelledby="auth-title"
    onCancel={(event) => { event.preventDefault(); onClose(); }}
    onClick={(event) => {
      if (event.target !== event.currentTarget) return;
      const rect = event.currentTarget.getBoundingClientRect();
      if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) onClose();
    }}>
    <div className="auth-content">
      <header className="auth-modal-head"><span className="auth-brand"><Icon name="palace" />한국사 한컷</span><button type="button" className="auth-close" aria-label="닫기" onClick={onClose}><Icon name="x" /></button></header>
      <h1 id="auth-title" tabIndex={-1} ref={titleRef}>{signup ? '3초안에 로그인' : '로그인'}</h1>
      <KakaoButton signup={signup} />
      {error && <p className="auth-error" role="alert">{error}</p>}
      <p className="auth-switch">{signup ? '이미 계정이 있나요?' : '처음 오셨나요?'} <a href={signup ? '#me/login' : '#me/signup'} onClick={(event) => { event.preventDefault(); location.replace(signup ? '#me/login' : '#me/signup'); }}>{signup ? '로그인' : '회원가입'}</a></p>
    </div>
  </dialog>;
}

export function AccountCard() {
  const { session, loading, busy, error, signOut } = useAuth();
  const sync = useSyncState();
  const nickname: unknown = session?.user.user_metadata?.name ?? session?.user.user_metadata?.preferred_username;
  return <section className="account-card" aria-label="내 계정">
    <div className="account-heading"><Icon name="user" /><div><h2>{loading ? '계정 확인 중…' : session ? (typeof nickname === 'string' ? nickname + '님' : '카카오 회원') : '카카오로 간편하게 시작하세요'}</h2><p>{session ? '학습 기록을 계정에 보관해요.' : '로그인하고 다른 기기에서도 이어서 공부하세요.'}</p></div></div>
    {session ? <div className="account-member-actions"><div className="sync-status" role="status" aria-live="polite" data-status={sync.status}>
      <span>{sync.status === 'saved' ? '계정에 저장됨' : sync.status === 'syncing' ? '기록 동기화 중…' : sync.status === 'pending' ? '기기에 저장됨 · 동기화 대기' : sync.status === 'error' ? (sync.code === 'storage' ? '기기 저장 실패 · 저장 공간을 확인해 주세요' : sync.code === 'auth' ? '로그인을 다시 확인해 주세요' : '기기에 저장됨 · 동기화 실패') : '기록 확인 중…'}</span>
      {sync.updatedAt && sync.status === 'saved' && <small>최근 동기화 {new Date(sync.updatedAt).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' })}</small>}
      {sync.status === 'error' && <button type="button" className="sync-retry" onClick={() => void retrySync()}>다시 시도<Icon name="retry" className="icon-sm" /></button>}
    </div><button type="button" className="btn account-logout" disabled={busy} onClick={() => void signOut()}><Icon name="logout" className="icon-sm" />{busy ? '로그아웃 중…' : '로그아웃'}</button></div> : <div className="account-actions"><a className="btn btn-primary" href="#me/signup">회원가입</a><a className="account-login" href="#me/login">로그인<Icon name="right" className="icon-sm" /></a></div>}
    {error && <p className="auth-error" role="alert">{error}</p>}
  </section>;
}
