import { createClient } from '@supabase/supabase-js';

const url = (import.meta.env.VITE_SUPABASE_URL || '').trim();
const anonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY || '').trim();

/** 未設定環境變數 → 自動進入本地預覽模式（localStorage 模擬資料庫與登入） */
export const isPreviewMode = !url || !anonKey;

export const supabase = isPreviewMode
  ? null
  : createClient(url, anonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: false,
        storageKey: 's6hist-auth',
      },
    });
