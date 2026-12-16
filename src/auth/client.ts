import { GoTrueClient } from '@supabase/auth-js';

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

// 공개 키만 사용한다. 카카오 Client Secret은 Supabase 대시보드에만 등록한다.
export const authClient = url && key && import.meta.env.VITE_KAKAO_AUTH_ENABLED === 'true' ? { auth: new GoTrueClient({
  url: url.replace(/\/+$/, '') + '/auth/v1', headers: { apikey: key },
  storageKey: 'hancut-auth',
  flowType: 'pkce', persistSession: true, autoRefreshToken: true, detectSessionInUrl: true,
}) } : null;

export function authCallbackUrl(origin: string, screen: 'login' | 'withdraw' = 'login') {
  return new URL('/#me/' + screen, origin).href;
}

export function authErrorMessage(code?: string) {
  if (code === 'access_denied') return '카카오 로그인이 취소됐어요. 원할 때 다시 시작해 주세요.';
  return '로그인을 완료하지 못했어요. 잠시 후 다시 시도해 주세요.';
}
