/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_KAKAO_AUTH_ENABLED?: string;
  readonly VITE_SUPABASE_URL?: string;
  /** Supabase 공개 키(publishable 또는 anon). 관리 키(secret, service_role)는 넣지 않는다. */
  readonly VITE_SUPABASE_PUBLISHABLE_KEY?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
