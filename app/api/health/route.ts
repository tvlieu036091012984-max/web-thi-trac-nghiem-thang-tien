import { NextResponse } from 'next/server'
import { createServerAdminClient } from '@/utils/supabase/server'

export const preferredRegion = 'sin1'

/**
 * Endpoint gọn nhẹ dùng cho GitHub Actions định kỳ 3 ngày/lần
 * giúp giữ dự án Supabase Free luôn hoạt động (không bị Auto-Pause sau 7 ngày).
 */
export async function GET() {
  try {
    const supabase = createServerAdminClient()
    const { error } = await supabase.from('exams').select('id').limit(1)
    if (error) {
      return NextResponse.json({ ok: false, error: error.message }, { status: 500 })
    }
    return NextResponse.json(
      { ok: true, timestamp: new Date().toISOString() },
      { headers: { 'Cache-Control': 'no-store' } }
    )
  } catch (err: any) {
    return NextResponse.json({ ok: false, error: err.message }, { status: 500 })
  }
}
