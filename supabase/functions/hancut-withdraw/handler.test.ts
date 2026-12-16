import { expect, it, vi } from 'vitest';
import { createWithdrawalHandler } from './handler';

const user = '00000000-0000-4000-8000-000000000001';
const session = '00000000-0000-4000-8000-000000000002';
const receipt = '00000000-0000-4000-8000-000000000003';
const config = { url: 'https://isolated-test.invalid', anonKey: 'fake-anon', serviceKey: 'fake-service', kakaoAppId: '12345', origins: ['https://local-test.invalid'], mode: 'live' };
const jwt = 'x.' + btoa(JSON.stringify({ sub: user, role: 'authenticated', session_id: session })).replace(/=+$/, '') + '.signature';
const okay = (state: string, extra = {}) => Response.json({ state, ...extra });
const withdraw = { action: 'withdraw', confirmation: '탈퇴', providerToken: 'fake-provider' };
const status = { action: 'status' };

function fixture(
  change: Partial<Record<string, () => Response>> = {},
  overrides: { mode?: string; testUserId?: string; origins?: string[] } = {},
) {
  const order: string[] = [];
  const request = vi.fn<typeof fetch>(async (input, init) => {
    const url = new URL(String(input));
    if (url.pathname === '/auth/v1/user') {
      order.push('auth');
      expect(new Headers(init?.headers).get('Authorization')).toBe('Bearer ' + jwt);
      return change.auth?.() ?? Response.json({ id: user });
    }
    if (url.pathname === '/rest/v1/rpc/hancut_withdraw_admin') {
      const body = JSON.parse(String(init?.body));
      order.push(body.p_action);
      expect(body.p_member).toBe(user);
      expect(body.p_session).toBe(session);
      expect(new Headers(init?.headers).get('apikey')).toBe('fake-service');
      return change[body.p_action]?.() ?? ({
        gate: okay('ready', { providerId: '545454' }), begin: okay('started'),
        confirm: okay('confirmed'), finish: okay('deleted'),
      }[String(body.p_action)] ?? Response.json({}, { status: 500 }));
    }
    expect(url.origin).toBe('https://kapi.kakao.com');
    expect(new Headers(init?.headers).get('Authorization')).toBe('Bearer fake-provider');
    if (url.pathname.endsWith('/access_token_info')) {
      order.push('token-info');
      return change.tokenInfo?.() ?? Response.json({ id: 545454, app_id: 12345 });
    }
    expect(url.pathname).toBe('/v1/user/unlink');
    expect(init?.method).toBe('POST');
    order.push('unlink');
    return change.unlink?.() ?? Response.json({ id: 545454 });
  });
  const handler = createWithdrawalHandler({ ...config, ...overrides }, request);
  const send = async (body: unknown, origin = config.origins[0]) => (await handler(new Request(config.url, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + jwt, Origin: origin },
    body: JSON.stringify(body),
  }))).json();
  return { send, order, request };
}

it('status is read-only and sends no OAuth calls', async () => {
  const test = fixture();
  expect(await test.send(status)).toEqual({ state: 'ready' });
  expect(test.order).toEqual(['auth', 'gate']);
});

it('requires exact explicit confirmation, valid Supabase user, recent session and provider token', async () => {
  const unauthenticated = fixture({ auth: () => Response.json({}, { status: 401 }) });
  expect(await unauthenticated.send(withdraw)).toEqual({ state: 'reauth' });
  expect(unauthenticated.order).toEqual(['auth']);
  const expired = fixture({ gate: () => okay('reauth') });
  expect(await expired.send(withdraw)).toEqual({ state: 'reauth' });
  expect(expired.order).toEqual(['auth', 'gate']);
  const other = fixture();
  expect(await other.send({ ...withdraw, confirmation: '탈퇴 ' })).toEqual({ state: 'unavailable' });
  expect(other.order).toEqual([]);
  expect(await other.send({ ...withdraw, providerToken: undefined })).toEqual({ state: 'reauth' });
  expect(other.order).toEqual(['auth', 'gate']);
});

it('refuses tokens for a different Kakao user or app, or ids with precision loss', async () => {
  for (const payload of [{ id: 444, app_id: 12345 }, { id: 545454, app_id: 76543 }, { id: Number.MAX_SAFE_INTEGER + 1, app_id: 12345 }]) {
    const test = fixture({ tokenInfo: () => Response.json(payload) });
    expect(await test.send(withdraw)).toEqual({ state: 'reauth' });
    expect(test.order).toEqual(['auth', 'gate', 'token-info']);
  }
});

it('unlinks before recording success and deleting the same Supabase user', async () => {
  const test = fixture();
  expect(await test.send(withdraw)).toEqual({ state: 'deleted' });
  expect(test.order).toEqual(['auth', 'gate', 'token-info', 'begin', 'unlink', 'confirm', 'finish']);
});

it('does not delete when Kakao does not confirm or SQL cannot record the receipt', async () => {
  for (const fake of [
    { unlink: () => Response.json({ code: -101 }, { status: 400 }) },
    { unlink: () => Response.json({ id: 444 }) },
    { confirm: () => Response.json({}, { status: 503 }) },
  ]) {
    const test = fixture(fake);
    expect(await test.send(withdraw)).toEqual({ state: 'pending' });
    expect(test.order).not.toContain('finish');
  }
});

it('resumes recorded success in the live session without calling Kakao twice', async () => {
  const recorded = () => okay('confirmed', { attempt: receipt });
  const test = fixture({ gate: recorded });
  expect(await test.send({ ...withdraw, providerToken: undefined })).toEqual({ state: 'deleted' });
  expect(test.order).toEqual(['auth', 'gate', 'finish']);
  const dbFailed = fixture({ gate: recorded, finish: () => Response.json({}, { status: 503 }) });
  expect(await dbFailed.send(withdraw)).toEqual({ state: 'pending' });
});

it('fails closed with a configured Kakao app id but no exact supported release mode', async () => {
  for (const setup of [
    { mode: undefined }, { mode: 'disabled' }, { mode: 'LIVE' }, { mode: 'live ' },
    { mode: 'test' }, { mode: 'test', testUserId: 'not-a-uuid' },
    { mode: 'live', testUserId: user },
  ]) {
    const test = fixture({}, setup);
    expect(await test.send(status)).toEqual({ state: 'unavailable' });
    expect(await test.send(withdraw)).toEqual({ state: 'unavailable' });
    expect(test.request).not.toHaveBeenCalled();
  }
});

it('allows only the verified disposable user in test mode and never uses the request body for scope', async () => {
  const allowed = fixture({}, { mode: 'test', testUserId: user });
  expect(await allowed.send(status)).toEqual({ state: 'ready' });
  expect(allowed.order).toEqual(['auth', 'gate']);
  const denied = fixture({}, { mode: 'test', testUserId: receipt });
  expect(await denied.send({ ...withdraw, userId: receipt })).toEqual({ state: 'unavailable' });
  expect(denied.order).toEqual(['auth']);
  const unverified = fixture({ auth: () => Response.json({ id: receipt }) }, { mode: 'test', testUserId: receipt });
  expect(await unverified.send(withdraw)).toEqual({ state: 'reauth' });
  expect(unverified.order).toEqual(['auth']);
});

it('does not call Kakao when the independent DB release gate is off', async () => {
  const denied = fixture({ gate: () => okay('unavailable') }, { mode: 'test', testUserId: user });
  expect(await denied.send(withdraw)).toEqual({ state: 'unavailable' });
  expect(denied.order).toEqual(['auth', 'gate']);
});

it('rejects similarly-named preview origins without contacting any backend', async () => {
  const test = fixture({}, { mode: 'test', testUserId: user, origins: [config.origins[0]] });
  expect(await test.send(status, config.origins[0] + '.untrusted.invalid')).toEqual({ state: 'unavailable' });
  expect(test.request).not.toHaveBeenCalled();
});
