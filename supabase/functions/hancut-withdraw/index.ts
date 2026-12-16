import { createWithdrawalHandler } from './handler.ts';

Deno.serve(createWithdrawalHandler({
  url: Deno.env.get('SUPABASE_URL') ?? '',
  anonKey: Deno.env.get('SUPABASE_ANON_KEY') ?? '',
  serviceKey: Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
  mode: Deno.env.get('HANCUT_WITHDRAW_MODE'),
  testUserId: Deno.env.get('HANCUT_WITHDRAW_TEST_USER_ID'),
  kakaoAppId: Deno.env.get('KAKAO_APP_ID')?.trim() ?? '',
  origins: (Deno.env.get('HANCUT_WITHDRAW_ORIGINS') ?? 'https://scroll-seven-lovat.vercel.app')
    .split(',').map((origin) => origin.trim()).filter(Boolean),
}));
