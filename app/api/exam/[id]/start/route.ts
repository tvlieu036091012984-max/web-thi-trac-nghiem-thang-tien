import { NextRequest, NextResponse } from 'next/server'
import { createServerAdminClient } from '@/utils/supabase/server'

export const preferredRegion = 'sin1'

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id: examId } = await context.params
    const body = await request.json().catch(() => ({}))
    const inputPassword = typeof body.password === 'string' ? body.password.trim() : ''

    const supabase = createServerAdminClient()

    const { data: exam, error: examError } = await supabase
      .from('exams')
      .select('id, title, config, exam_password, created_at')
      .eq('id', examId)
      .single()

    if (examError || !exam) {
      return NextResponse.json({ error: 'Không tìm thấy đề thi hoặc mã đề sai!' }, { status: 404 })
    }

    // Kiểm tra giờ mở/đóng theo GIỜ MÁY CHỦ (chống gian lận đổi đồng hồ máy tính)
    const now = Date.now()
    const openTime = exam.config?.openTime ? new Date(exam.config.openTime).getTime() : null
    const closeTime = exam.config?.closeTime ? new Date(exam.config.closeTime).getTime() : null

    if (openTime && now < openTime) {
      return NextResponse.json({ error: 'Đề thi chưa đến giờ mở!' }, { status: 403 })
    }
    if (closeTime && now > closeTime) {
      return NextResponse.json({ error: 'Đề thi đã hết giờ mở!' }, { status: 403 })
    }

    // Kiểm tra mật khẩu trên SERVER
    const requiredPassword = exam.exam_password ? String(exam.exam_password).trim() : ''
    if (requiredPassword && inputPassword !== requiredPassword) {
      return NextResponse.json(
        { error: '❌ Mật khẩu đề thi không chính xác! Vui lòng kiểm tra lại.' },
        { status: 403 }
      )
    }

    const { data: qs, error: qsError } = await supabase
      .from('questions')
      .select('id, exam_id, part, type, content, options, dropzones')
      .eq('exam_id', examId)
      .order('part', { ascending: true })

    if (qsError || !qs) {
      return NextResponse.json({ error: 'Lỗi khi tải câu hỏi!' }, { status: 500 })
    }

    // Lọc sạch toàn bộ đáp án đúng trước khi gửi về trình duyệt học sinh
    const sanitizedQuestions = qs.map((q: any) => {
      if (q.type === 'true_false' && Array.isArray(q.options)) {
        return {
          ...q,
          options: q.options.map((opt: any) => ({ text: opt.text ?? '' })),
          correct_answer: null,
        }
      }
      return {
        ...q,
        correct_answer: null,
      }
    })

    return NextResponse.json(
      {
        exam: {
          id: exam.id,
          title: exam.title,
          config: exam.config,
          created_at: exam.created_at,
        },
        questions: sanitizedQuestions,
      },
      { headers: { 'Cache-Control': 'no-store' } }
    )
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Lỗi bắt đầu bài thi' }, { status: 500 })
  }
}
