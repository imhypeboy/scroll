import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { clearMemberCache, eligibility, withdraw } from './membership';
import { CONCEPT_KEY, RECORD_KEY, WALLPAPER_KEY } from '../lib/storage';

const auth = vi.hoisted(() => ({ getSession: vi.fn() }));
vi.mock('./client', () => ({ authClient: { auth } }));

const send = vi.fn();
const url = 'https://isolated-test.invalid/functions/v1/hancut-withdraw';
const res = (state: string, status = 200) => Response.json({ state }, { status });

beforeEach(() => {
  vi.resetAllMocks();
  localStorage.clear();
  vi.stubGlobal('fetch', send);
  vi.stubEnv('VITE_SUPABASE_URL', 'https://isolated-test.invalid/');
  vi.stubEnv('VITE_SUPABASE_PUBLISHABLE_KEY', 'fake-key');
  auth.getSession.mockResolvedValue({ data: { session: { user: { id: 'a' }, access_token: 'fake-jwt', provider_token: 'fake-provider' } } });
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

it('checks readiness without sending deletion data or a Kakao token', async () => {
  send.mockResolvedValue(res('ready'));
  expect(await eligibility('a')).toBe('ready');
  expect(send).toHaveBeenCalledWith(url, expect.objectContaining({
    method: 'POST', body: JSON.stringify({ action: 'status' }),
    headers: expect.objectContaining({ Authorization: 'Bearer fake-jwt', apikey: 'fake-key' }),
  }));
});

it('does not offer withdrawal when missing or session is old', async () => {
  send.mockResolvedValueOnce(res('unavailable', 404)).mockResolvedValueOnce(res('reauth'));
  expect(await eligibility('a')).toBe('unavailable');
  expect(await eligibility('a')).toBe('reauth');
});

it('requires the exact confirmation and never supplies an account ID in the request', async () => {
  await expect(withdraw('a', '확인')).rejects.toThrow();
  expect(send).not.toHaveBeenCalled();
  send.mockResolvedValueOnce(res('deleted'));
  expect(await withdraw('a', '탈퇴')).toBe('deleted');
  expect(send).toHaveBeenCalledWith(url, expect.objectContaining({
    body: JSON.stringify({ action: 'withdraw', confirmation: '탈퇴', providerToken: 'fake-provider' }),
  }));
});

it('does not infer success from a pending operation or network response', async () => {
  send.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(res('ready')).mockResolvedValueOnce(res('pending'));
  await expect(withdraw('a', '탈퇴')).rejects.toThrow();
  await expect(withdraw('a', '탈퇴')).rejects.toThrow();
  expect(await withdraw('a', '탈퇴')).toBe('pending');
});

it('does not make a request when the current logged-in owner has changed', async () => {
  expect(await withdrawalForOtherOwner()).toBe('reauth');
  expect(send).not.toHaveBeenCalled();
});
const withdrawalForOtherOwner = () => withdraw('b', '탈퇴');

it('removes only the withdrawn member’s records and sync metadata', () => {
  const keys = [CONCEPT_KEY, RECORD_KEY, WALLPAPER_KEY, 'hancut-sync-v1'];
  for (const key of keys) for (const suffix of ['', ':user:a', ':user:b']) localStorage.setItem(key + suffix, 'record');
  expect(clearMemberCache('a')).toBe(true);
  for (const key of keys) {
    expect(localStorage.getItem(key)).toBe('record');
    expect(localStorage.getItem(key + ':user:b')).toBe('record');
    expect(localStorage.getItem(key + ':user:a')).toBeNull();
  }
});
