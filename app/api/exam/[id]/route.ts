import { NextRequest, NextResponse } from 'next/server'
import { createServerAdminClient } from '@/utils/supabase/server'

export const preferredRegion = 'sin1'

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id: examId } = await context.params
    const supabase = createServerAdminClient()

    const { data: exam, error: examError } = await supabase
      .from('exams')
      .select('id, title, config, exam_password, created_at')
      .eq('id', examId)
      .single()

    if (examError || !exam) {
      return NextResponse.json({ error: 'Không tìm thấy đề thi hoặc mã đề sai!' }, { status: 404 })
    }

    const { count, error: countError } = await supabase
      .from('questions')
      .select('id', { count: 'exact', head: true })
      .eq('exam_id', examId)

    if (countError) {
      return NextResponse.json({ error: 'Lỗi khi kiểm tra câu hỏi!' }, { status: 500 })
    }

    const now = Date.now()
    const openTime = exam.config?.openTime ? new Date(exam.config.openTime).getTime() : null
    const closeTime = exam.config?.closeTime ? new Date(exam.config.closeTime).getTime() : null

    let windowStatus: { isOpen: boolean; status: 'normal' | 'not_opened' | 'closed'; timeIso?: string } = {
      isOpen: true,
      status: 'normal',
    }

    if (openTime && now < openTime) {
      windowStatus = { isOpen: false, status: 'not_opened', timeIso: new Date(openTime).toISOString() }
    } else if (closeTime && now > closeTime) {
      windowStatus = { isOpen: false, status: 'closed', timeIso: new Date(closeTime).toISOString() }
    }

    // Tuyệt đối KHÔNG trả về exam_password hay đáp án
    return NextResponse.json(
      {
        exam: {
          id: exam.id,
          title: exam.title,
          config: exam.config,
          created_at: exam.created_at,
        },
        hasPassword: Boolean(exam.exam_password && String(exam.exam_password).trim().length > 0),
        questionCount: count || 0,
        serverNow: now,
        windowStatus,
      },
      { headers: { 'Cache-Control': 'public, s-maxage=10, stale-while-revalidate=15' } }
    )
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Lỗi máy chủ' }, { status: 500 })
  }
}
