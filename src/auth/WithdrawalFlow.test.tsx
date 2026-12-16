import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { Session } from '@supabase/auth-js';
import { AuthProvider } from './AuthProvider';
import { AccountCard } from './AuthView';
import { prepareWithdrawalReturn } from './withdrawReturn';

const fake = vi.hoisted(() => ({
  getSession: vi.fn(), initialize: vi.fn(), signInWithOAuth: vi.fn(), signOut: vi.fn(),
  eligibility: vi.fn(), withdraw: vi.fn(), clearMemberCache: vi.fn(),
}));
vi.mock('./client', async original => ({
  ...await original<typeof import('./client')>(),
  authClient: { auth: {
    getSession: fake.getSession, initialize: fake.initialize, signInWithOAuth: fake.signInWithOAuth, signOut: fake.signOut,
    onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
  } },
}));
vi.mock('./membership', () => ({
  eligibility: fake.eligibility, withdraw: fake.withdraw, clearMemberCache: fake.clearMemberCache,
}));
vi.mock('../sync/engine', () => ({
  flushStudySync: async () => true, startSync: () => () => {}, retrySync: vi.fn(),
  useSyncState: () => ({ status: 'saved' }),
}));

function session(id = 'member-a', sessionId = 'session-1', provider = 'provider-token'): Session {
  return { user: { id, user_metadata: { name: '학습자' }, app_metadata: { provider: 'kakao' }, aud: 'authenticated', created_at: '2026-12-16T00:00:00Z' },
    access_token: 'pretend.' + btoa(JSON.stringify({ session_id: sessionId })).replace(/=+$/, '') + '.sig',
    provider_token: provider, refresh_token: 'not-a-real-token', expires_in: 3600, token_type: 'bearer' };
}

const show = () => render(<AuthProvider><AccountCard /></AuthProvider>);
const button = (name: string) => screen.getByRole('button', { name });
async function openWithdraw() {
  fireEvent.click(await screen.findByRole('button', { name: '계정 관리' }));
  fireEvent.click(await screen.findByRole('button', { name: '회원탈퇴' }));
}

beforeEach(() => {
  vi.resetAllMocks();
  localStorage.clear(); sessionStorage.clear();
  history.replaceState(null, '', '/#me');
  fake.initialize.mockResolvedValue({ error: null });
  fake.getSession.mockResolvedValue({ data: { session: session() }, error: null });
  fake.signInWithOAuth.mockResolvedValue({ error: null });
  fake.signOut.mockResolvedValue({ error: null });
  fake.eligibility.mockResolvedValue('ready');
  fake.withdraw.mockResolvedValue('deleted');
  fake.clearMemberCache.mockReturnValue(true);
  Object.defineProperty(HTMLDialogElement.prototype, 'showModal', {
    configurable: true, value(this: HTMLDialogElement) { this.setAttribute('open', ''); },
  });
  Object.defineProperty(HTMLDialogElement.prototype, 'close', {
    configurable: true, value(this: HTMLDialogElement) { this.removeAttribute('open'); },
  });
});
afterEach(cleanup);

it('focuses Cancel on one destructive confirmation, with no keyboard or request until deliberate activation', async () => {
  show();
  await openWithdraw();
  const dialog = screen.getByRole('dialog', { name: '계정을 삭제할까요?' });
  expect(dialog.getAttribute('aria-describedby')).toBe('withdraw-summary');
  expect(screen.getByText('학습 기록이 삭제되며 복구할 수 없어요.')).toBeTruthy();
  expect(screen.queryByRole('textbox')).toBeNull();
  expect(document.activeElement).toBe(button('취소'));
  expect(fake.withdraw).not.toHaveBeenCalled();
  fireEvent.click(button('취소'));
  expect(screen.getByRole('dialog', { name: '계정 관리' })).toBeTruthy();
  expect(screen.queryByRole('button', { name: '계정 영구 삭제' })).toBeNull();
  expect(fake.withdraw).not.toHaveBeenCalled();
});

it('never offers a destructive button while disabled', async () => {
  fake.eligibility.mockResolvedValue('unavailable');
  show();
  fireEvent.click(await screen.findByRole('button', { name: '계정 관리' }));
  expect(await screen.findByText('아직 앱에서 탈퇴할 수 없어요. 로그아웃해도 계정은 유지돼요.')).toBeTruthy();
  expect(screen.queryByRole('button', { name: '회원탈퇴' })).toBeNull();
  expect(fake.withdraw).not.toHaveBeenCalled();
});

it('does not retry automatically or claim success for pending work; a confirmed result leads the guest screen', async () => {
  fake.withdraw.mockResolvedValueOnce('pending').mockResolvedValueOnce('deleted');
  show();
  await openWithdraw();
  fireEvent.click(button('계정 영구 삭제'));
  expect(await screen.findByRole('alert')).toHaveProperty('textContent', '탈퇴가 끝났는지 확인하지 못했어요. 잠시 후 다시 시도할 수 있어요.');
  expect(fake.withdraw).toHaveBeenCalledTimes(1);
  expect(fake.clearMemberCache).not.toHaveBeenCalled();
  fireEvent.click(button('탈퇴 다시 시도'));
  const notice = await screen.findByText('계정을 삭제했어요. 비회원 기록은 그대로예요.');
  expect(fake.withdraw.mock.calls).toEqual([['member-a', '탈퇴'], ['member-a', '탈퇴']]);
  expect(fake.clearMemberCache).toHaveBeenCalledExactlyOnceWith('member-a');
  expect(fake.signOut).toHaveBeenCalledWith({ scope: 'local' });
  expect(notice.parentElement?.firstElementChild).toBe(notice);
  expect(screen.queryByRole('dialog')).toBeNull();
});

it('leaves the member and its device records intact when the server outcome is unknown', async () => {
  fake.withdraw.mockRejectedValue(new Error('no response'));
  show();
  await openWithdraw();
  fireEvent.click(button('계정 영구 삭제'));
  await screen.findByRole('alert');
  expect(fake.clearMemberCache).not.toHaveBeenCalled();
  expect(fake.signOut).not.toHaveBeenCalled();
  expect(screen.getByRole('dialog', { name: '계정을 삭제할까요?' })).toBeTruthy();
});

it('leads to one Kakao verification and returns the same owner to a new explicit confirmation', async () => {
  fake.withdraw.mockResolvedValueOnce('reauth');
  const view = show();
  await openWithdraw();
  fireEvent.click(button('계정 영구 삭제'));
  const reauth = await screen.findByRole('button', { name: '카카오로 본인 확인' });
  expect(document.activeElement).toBe(button('취소'));
  expect(screen.queryByRole('button', { name: '계정 영구 삭제' })).toBeNull();
  fireEvent.click(reauth);
  expect(fake.signInWithOAuth).toHaveBeenCalledWith({
    provider: 'kakao', options: { redirectTo: new URL('/#me/withdraw', location.origin).href, queryParams: { scope: 'profile_nickname' } },
  });
  expect(fake.signOut).not.toHaveBeenCalled();
  expect(fake.withdraw).toHaveBeenCalledTimes(1);

  view.unmount();
  history.replaceState(null, '', '/?code=example#me/withdraw');
  fake.getSession.mockResolvedValue({ data: { session: session('member-a', 'session-2') }, error: null });
  show();
  expect(await screen.findByRole('dialog', { name: '계정을 삭제할까요?' })).toBeTruthy();
  expect(fake.withdraw).toHaveBeenCalledTimes(1);
  expect(document.activeElement).toBe(button('취소'));
  expect(location.hash).toBe('#me');
  fireEvent.click(button('취소'));
  expect(fake.withdraw).toHaveBeenCalledTimes(1);
});

it('does not show a destructive button before fresh authentication when eligibility is already expired', async () => {
  fake.eligibility.mockResolvedValue('reauth');
  show();
  await openWithdraw();
  expect(screen.getByRole('dialog', { name: '카카오로 본인 확인' })).toBeTruthy();
  expect(screen.queryByRole('button', { name: '계정 영구 삭제' })).toBeNull();
  expect(fake.withdraw).not.toHaveBeenCalled();
});

it.each([
  ['a different account', session('member-b', 'session-2'), '/?code=example#me/withdraw'],
  ['the old session', session(), '/?code=example#me/withdraw'],
  ['no Kakao token', session('member-a', 'session-2', ''), '/?code=example#me/withdraw'],
  ['a cancelled callback', session('member-a', 'session-2'), '/?error=access_denied#me/withdraw'],
])('does not resume for %s', async (_reason, returned, target) => {
  expect(prepareWithdrawalReturn(session())).toBe(true);
  fake.getSession.mockResolvedValue({ data: { session: returned }, error: null });
  history.replaceState(null, '', target);
  show();
  expect(await screen.findByText(/본인 확인을 마치지 못했어요/)).toBeTruthy();
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(fake.withdraw).not.toHaveBeenCalled();
  expect(location.hash).toBe('#me');
});

it('a normal sign-in callback clears a previous hint and never reopens a deletion confirmation', async () => {
  expect(prepareWithdrawalReturn(session())).toBe(true);
  fake.getSession.mockResolvedValue({ data: { session: session('member-a', 'session-2') }, error: null });
  history.replaceState(null, '', '/?code=normal#me/login');
  show();
  expect(await screen.findByRole('button', { name: '계정 관리' })).toBeTruthy();
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(fake.withdraw).not.toHaveBeenCalled();
  expect(sessionStorage.length).toBe(0);
});
