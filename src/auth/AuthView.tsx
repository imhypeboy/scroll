import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { eligibility, type Eligibility } from './membership';
import { Icon } from '../components/Icon';
import { useAuth } from './AuthProvider';
import { retrySync, useSyncState } from '../sync/engine';

export function KakaoButton() {
  const { signIn, busy, loading } = useAuth();
  return <button type="button" className="kakao-button" disabled={busy || loading} onClick={() => void signIn()}>
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path fill="currentColor" d="M12 3C6.48 3 2 6.58 2 11c0 2.85 1.87 5.35 4.68 6.77l-1.19 4.36a.3.3 0 0 0 .46.33l5.21-3.49c.28.02.56.03.84.03 5.52 0 10-3.58 10-8s-4.48-8-10-8Z" /></svg>
    {loading ? '로그인 확인 중…' : busy ? '카카오로 이동 중…' : '카카오로 계속하기'}
  </button>;
}

function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const { busy } = useAuth();
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => {
    const el = dialog.current!;
    el.showModal();
    document.body.classList.add('auth-open');
    return () => { el.close(); document.body.classList.remove('auth-open'); };
  }, []);
  useLayoutEffect(() => { heading.current?.focus({ preventScroll: true }); }, [title]);
  return <dialog ref={dialog} className="auth-modal" aria-labelledby="auth-title"
    onCancel={e => { e.preventDefault(); if (!busy) onClose(); }}
    onClick={e => { if (!busy && e.target === e.currentTarget) onClose(); }}>
    <div className="auth-content">
      <header className="auth-modal-head">
        <h2 id="auth-title" ref={heading} tabIndex={-1}>{title}</h2>
        <button type="button" disabled={busy} className="auth-close" aria-label="닫기" onClick={onClose}><Icon name="x" /></button>
      </header>
      {children}
    </div>
  </dialog>;
}

const guestHint = '처음 로그인하면 가입돼요. 비회원 기록은 이 기기에 따로 남아요.';

// 이전에 공유된 가입·로그인 주소와 인증 콜백도 같은 흐름으로 처리합니다.
export function AuthModal({ onClose }: { onClose: () => void }) {
  const { session, error } = useAuth();
  useEffect(() => { if (session) location.replace('#me'); }, [session]);
  if (session) return null;
  return <Sheet title="카카오 로그인" onClose={onClose}>
    <p>{guestHint}</p>
    {error && <p className="auth-error" role="alert">{error}</p>}
    <KakaoButton />
  </Sheet>;
}

function Manage({ owner, name, onClose }: { owner: string; name: string; onClose: () => void }) {
  const { busy, signOut, deleteAccount, error } = useAuth();
  const sync = useSyncState();
  const [step, setStep] = useState<'menu' | 'logout' | 'withdraw'>('menu');
  const [status, setStatus] = useState<Eligibility | 'checking'>('checking');
  const [confirmation, setConfirmation] = useState('');
  useEffect(() => {
    if (status !== 'checking') return;
    let active = true;
    void eligibility(owner).then(value => { if (active) setStatus(value); });
    return () => { active = false; };
  }, [owner, status]);
  const leave = step === 'withdraw';
  const back = () => { setConfirmation(''); setStep('menu'); };
  return <Sheet title={step === 'menu' ? '계정 관리' : leave ? '회원탈퇴' : '로그아웃'} onClose={onClose}>
    {step === 'menu' ? <>
      <p className="member-name">{name} · 카카오 계정</p>
      <button className="account-row" type="button" onClick={() => setStep('logout')}>
        <Icon name="logout" className="icon-sm" />이 기기에서 로그아웃
      </button>
      <div className="withdraw-zone">
        {status === 'ready' ?
          <button type="button" className="account-row" onClick={() => setStep('withdraw')}>회원탈퇴</button>
          : <><strong>회원탈퇴</strong><p role="status">{status === 'checking' ? '계정 상태 확인 중…' :
            status === 'reauth' ? '본인 확인을 위해 로그아웃하고 다시 로그인한 뒤 10분 안에 진행해 주세요.' :
            status === 'unavailable' ? '아직 앱에서 탈퇴할 수 없어요. 로그아웃해도 계정은 유지돼요.' :
            '계정 상태를 확인하지 못했어요.'}</p>
            {status === 'offline' && <button type="button" className="sync-retry" onClick={() => setStatus('checking')}>다시 확인</button>}</>}
      </div>
    </> : <>
      {leave ? <>
        <p><b>{name}</b>의 한국사 한컷 계정과 저장 카드, 학습 진도, 풀이 기록, 배경 설정이 삭제돼요. 복구할 수 없어요.</p>
        <p>한국사 한컷과 카카오의 연결도 해제돼요. 카카오 계정 자체와 이 기기의 비회원 기록은 유지돼요.</p>
        <label className="confirm-label">확인하려면 ‘탈퇴’를 입력해 주세요
          <input value={confirmation} disabled={busy} autoComplete="off" onChange={e => setConfirmation(e.target.value)} />
        </label>
      </> : <>
        <p>이 기기에서 로그아웃할까요? 계정에 저장한 기록은 다시 로그인하면 볼 수 있어요.</p>
        {sync.status !== 'saved' && <p className="auth-error">아직 동기화되지 않은 기록이 있을 수 있어요. 계정에 저장된 뒤 로그아웃하는 걸 권장해요.</p>}
      </>}
      {error && <p className="auth-error" role="alert">{error}</p>}
      <div className="account-confirm">
        <button type="button" className="btn btn-ghost" disabled={busy} onClick={back}>취소</button>
        <button type="button" className={leave ? 'btn withdraw-btn' : 'btn btn-primary'}
          disabled={busy || (leave && confirmation !== '탈퇴')}
          onClick={() => void (leave ? deleteAccount(confirmation) : signOut())}>
          {busy ? '처리 중…' : leave ? '계정 영구 삭제' : '로그아웃'}
        </button>
      </div>
    </>}
  </Sheet>;
}

function SyncStatus() {
  const sync = useSyncState();
  const message = {
    saved: '계정에 저장됨', syncing: '동기화 중…', pending: '기기에 저장됨 · 동기화 대기', guest: '기록 확인 중…',
    error: sync.code === 'storage' ? '기기 저장 공간을 확인해 주세요' : sync.code === 'auth' ? '다시 로그인해 주세요' : '동기화 실패',
  };
  return <div className="sync-status" role="status" data-status={sync.status}>
    <span>{message[sync.status]}</span>
    {sync.updatedAt && sync.status === 'saved' && <time dateTime={sync.updatedAt}>{new Date(sync.updatedAt).toLocaleTimeString('ko-KR', {hour:'2-digit', minute:'2-digit'})}</time>}
    {sync.status === 'error' && <button type="button" className="sync-retry" onClick={() => void retrySync()}>다시 시도</button>}
  </div>;
}

export function AccountCard() {
  const { session, error, notice } = useAuth();
  const [managing, setManaging] = useState<string | null>(null);
  const user = session?.user;
  const nickname: unknown = user?.user_metadata?.name ?? user?.user_metadata?.preferred_username;
  const name = typeof nickname === 'string' && nickname.trim() ? nickname.trim() + '님' : '카카오 회원';
  useEffect(() => { setManaging(null); }, [user?.id]);
  return <section className="account-card" aria-label="내 계정">
    {user ? <>
      <div className="account-heading">
        <span className="profile-mark"><Icon name="user" /></span>
        <div><h2>{name}</h2><SyncStatus /></div>
        <button type="button" className="manage-btn" aria-haspopup="dialog" onClick={() => setManaging(user.id)}>계정 관리</button>
      </div>
      {managing === user.id && <Manage owner={user.id} name={name} onClose={() => setManaging(null)} />}
    </> : <>
      <h2>학습 기록을 계정에 보관하세요</h2>
      <KakaoButton />
      <p className="guest-hint">{guestHint}</p>
      {notice && <p role="status">{notice}</p>}
      {error && !['#me/login', '#me/signup'].includes(location.hash) && <p className="auth-error" role="alert">{error}</p>}
    </>}
  </section>;
}
