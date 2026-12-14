import { beforeEach, expect, it, vi } from 'vitest';
import { rpc, SyncError } from '../sync/api';
import { clearMemberCache, eligibility, withdraw } from './membership';
import { CONCEPT_KEY, RECORD_KEY, WALLPAPER_KEY } from '../lib/storage';

vi.mock('../sync/api', async original => ({
  ...await original<typeof import('../sync/api')>(), rpc: vi.fn(),
}));

beforeEach(() => { vi.resetAllMocks(); localStorage.clear(); });

it('checks readiness without submitting a deletion request', async () => {
  vi.mocked(rpc).mockResolvedValue('ready');
  expect(await eligibility('a')).toBe('ready');
  expect(rpc).toHaveBeenCalledWith('hancut_membership', { action: 'status' }, 'a');
});

it('does not offer withdrawal when the migration is missing or the session is old', async () => {
  vi.mocked(rpc).mockRejectedValueOnce(new SyncError('server', 404)).mockResolvedValueOnce('reauth');
  expect(await eligibility('a')).toBe('unavailable');
  expect(await eligibility('a')).toBe('reauth');
});

it('requires the exact confirmation and never supplies an account ID in the request', async () => {
  await expect(withdraw('a', '확인')).rejects.toThrow();
  expect(rpc).not.toHaveBeenCalled();
  vi.mocked(rpc).mockResolvedValueOnce('deleted');
  expect(await withdraw('a', '탈퇴')).toBe('deleted');
  expect(rpc).toHaveBeenCalledWith('hancut_membership', { action: 'withdraw', confirmation: '탈퇴' }, 'a');
});

it('does not infer success from a network failure or an unexpected reply', async () => {
  vi.mocked(rpc).mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce('ready');
  await expect(withdraw('a', '탈퇴')).rejects.toThrow();
  await expect(withdraw('a', '탈퇴')).rejects.toThrow();
});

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
