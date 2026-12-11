import { createClient as createSupabaseClient } from '@supabase/supabase-js'

/**
 * Tạo Supabase client dùng trên Server (Next.js Route Handlers).
 * - Ưu tiên dùng SUPABASE_SERVICE_ROLE_KEY (vượt qua RLS khi đã bật khóa bảng).
 * - Tự động fallback về NEXT_PUBLIC_SUPABASE_ANON_KEY nếu chưa cấu hình Service Role Key.
 */
export function createServerAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY

  if (!url || !key) {
    throw new Error('Thiếu cấu hình NEXT_PUBLIC_SUPABASE_URL hoặc khóa API Supabase trên máy chủ.')
  }

  return createSupabaseClient(url, key, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  })
}

export function hasServiceRoleKey(): boolean {
  return Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY)
}
