type State = 'ready' | 'reauth' | 'unavailable' | 'confirmed' | 'retry' | 'started' | 'deleted' | 'pending';
type Result = { state: State; providerId?: string; attempt?: string };
type Config = {
  url: string; anonKey: string; serviceKey: string; kakaoAppId: string; origins: string[];
  mode?: string; testUserId?: string;
};
type Session = { id: string; user: string };
type FetchLike = typeof fetch;

const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const kakaoId = /^[1-9][0-9]{0,18}$/;
const allowed = ['ready', 'reauth', 'unavailable', 'retry', 'deleted', 'pending'] as const;
const str = (input: unknown, re: RegExp): input is string => typeof input === 'string' && re.test(input);

// Refuse numbers that JavaScript cannot represent exactly; never round or coerce an untrusted id.
function decimalId(value: unknown) {
  if (typeof value === 'number' && Number.isSafeInteger(value) && value > 0) return String(value);
  return str(value, kakaoId) ? value : '';
}
function responseData(response: Response) {
  if (!response.ok) throw new Error('upstream');
  return response.json();
}
function tokenClaims(token: string): { sub?: string; role?: string; session_id?: string } {
  try {
    const part = token.split('.')[1];
    return JSON.parse(atob(part.replace(/-/g, '+').replace(/_/g, '/')));
  } catch { return {}; }
}

export function createWithdrawalHandler(config: Config, request: FetchLike = fetch) {
  // Neither deployment nor configuring a Kakao app id enables deletion.
  const testUser = str(config.testUserId, uuid) ? config.testUserId.toLowerCase() : '';
  const testOnly = config.mode === 'test' && testUser !== '';
  const openToAll = config.mode === 'live' && !config.testUserId;

  return async (req: Request): Promise<Response> => {
    const origin = req.headers.get('origin');
    const headers = new Headers({
      'Cache-Control': 'no-store', 'Content-Type': 'application/json; charset=utf-8',
      'Vary': 'Origin',
    });
    if (origin && config.origins.includes(origin)) headers.set('Access-Control-Allow-Origin', origin);
    const reply = (state: typeof allowed[number], status = 200) => Response.json({ state }, { status, headers });
    if (origin && !headers.has('Access-Control-Allow-Origin')) return reply('unavailable', 403);
    if (req.method === 'OPTIONS') {
      headers.set('Access-Control-Allow-Methods', 'POST, OPTIONS');
      headers.set('Access-Control-Allow-Headers', 'authorization, apikey, content-type, x-client-info');
      return new Response(null, { status: 204, headers });
    }
    if (req.method !== 'POST') return reply('unavailable', 405);
    if ((!testOnly && !openToAll) || !config.url || !config.anonKey || !config.serviceKey || !kakaoId.test(config.kakaoAppId)) {
      return reply('unavailable', 503);
    }
    const bearer = req.headers.get('authorization')?.match(/^Bearer ([\w.-]{1,8192})$/i)?.[1];
    if (!bearer) return reply('reauth', 401);
    let body: { action?: string; confirmation?: string; providerToken?: unknown };
    try {
      if (!req.headers.get('content-type')?.startsWith('application/json')) return reply('unavailable', 415);
      const raw = await req.text();
      if (raw.length > 8192) return reply('unavailable', 413);
      body = JSON.parse(raw);
      if (!body || typeof body !== 'object' || Array.isArray(body)) return reply('unavailable', 400);
    } catch { return reply('unavailable', 400); }
    if (body.action !== 'status' && (body.action !== 'withdraw' || body.confirmation !== '탈퇴')) {
      return reply('unavailable', 400);
    }

    const claims = tokenClaims(bearer);
    if (claims.role !== 'authenticated' || !str(claims.sub, uuid) || !str(claims.session_id, uuid)) {
      return reply('reauth', 401);
    }
    let session: Session;
    try {
      // The Auth service validates the token; decoded claims are not authentication.
      const auth = await request(new URL('/auth/v1/user', config.url), {
        headers: { apikey: config.anonKey, Authorization: 'Bearer ' + bearer },
        signal: AbortSignal.timeout(5000),
      });
      if (auth.status === 401 || auth.status === 403) return reply('reauth', 401);
      const user = await responseData(auth);
      if (user.id !== claims.sub) return reply('reauth', 401);
      session = { id: claims.session_id, user: user.id };
    } catch { return reply('retry', 503); }
    if (testOnly && session.user.toLowerCase() !== testUser) return reply('unavailable', 403);

    const db = async (action: string, attempt?: string, providerId?: string): Promise<Result> => {
      const res = await request(new URL('/rest/v1/rpc/hancut_withdraw_admin', config.url), {
        method: 'POST',
        headers: { apikey: config.serviceKey, Authorization: 'Bearer ' + config.serviceKey, 'Content-Type': 'application/json' },
        body: JSON.stringify({ p_action: action, p_member: session.user, p_session: session.id, p_attempt: attempt, p_provider_id: providerId }),
        signal: AbortSignal.timeout(5000),
      });
      if (res.status === 403 || res.status === 404) return { state: 'unavailable' }; // database entry is not enabled
      return responseData(res);
    };
    const finish = async (attempt: string) => {
      try { return reply((await db('finish', attempt)).state === 'deleted' ? 'deleted' : 'pending'); }
      catch { return reply('pending'); } // Kakao success was recorded; retain the ability to retry DB cleanup.
    };

    let gate: Result;
    try { gate = await db('gate'); }
    catch { return reply('retry', 503); }
    if (gate.state === 'confirmed' && str(gate.attempt, uuid)) {
      return body.action === 'status' ? reply('ready') : finish(gate.attempt);
    }
    if (gate.state === 'reauth' || gate.state === 'unavailable') return reply(gate.state);
    if (gate.state !== 'ready' || !str(gate.providerId, kakaoId)) return reply('retry', 503);
    if (body.action === 'status') return reply('ready');

    const providerToken = body.providerToken;
    if (!str(providerToken, /^[\x21-\x7e]{1,4096}$/)) return reply('reauth');
    const kakaoHeaders = { Authorization: 'Bearer ' + providerToken };
    let info;
    try {
      const res = await request('https://kapi.kakao.com/v1/user/access_token_info', {
        headers: kakaoHeaders, redirect: 'error', signal: AbortSignal.timeout(5000),
      });
      if (res.status === 401 || res.status === 403) return reply('reauth');
      info = await responseData(res);
    } catch { return reply('retry', 503); }
    if (decimalId(info?.id) !== gate.providerId || decimalId(info?.app_id) !== config.kakaoAppId) {
      return reply('reauth'); // no Kakao mutation on mismatched subjects or apps
    }

    const attempt = crypto.randomUUID();
    let start: Result;
    try { start = await db('begin', attempt, gate.providerId); }
    catch { return reply('retry', 503); }
    if (start.state === 'confirmed' && str(start.attempt, uuid)) return finish(start.attempt);
    if (start.state === 'reauth' || start.state === 'unavailable') return reply(start.state);
    if (start.state !== 'started') return reply('retry');

    try {
      const res = await request('https://kapi.kakao.com/v1/user/unlink', {
        method: 'POST', headers: kakaoHeaders, redirect: 'error', signal: AbortSignal.timeout(8000),
      });
      const result = await responseData(res);
      if (decimalId(result?.id) !== gate.providerId) return reply('pending');
      if ((await db('confirm', attempt)).state !== 'confirmed') return reply('pending');
    } catch { return reply('pending'); } // may have unlinked; never delete without a positive acknowledgment
    return finish(attempt);
  };
}
