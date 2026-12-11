import { NextRequest, NextResponse } from 'next/server'
import { createServerAdminClient } from '@/utils/supabase/server'
import { calculateExamScore, QuestionRecord } from '@/utils/examUtils'

export const preferredRegion = 'sin1'

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id: examId } = await context.params
    const body = await request.json().catch(() => ({}))
    const studentName = typeof body.studentName === 'string' ? body.studentName.trim() : ''
    const answers = body.answers && typeof body.answers === 'object' ? body.answers : {}

    if (!studentName) {
      return NextResponse.json({ error: 'Thiếu họ tên học sinh!' }, { status: 400 })
    }

    const supabase = createServerAdminClient()

    const { data: exam, error: examError } = await supabase
      .from('exams')
      .select('id, title, config')
      .eq('id', examId)
      .single()

    if (examError || !exam) {
      return NextResponse.json({ error: 'Không tìm thấy đề thi!' }, { status: 404 })
    }

    const { data: qs, error: qsError } = await supabase
      .from('questions')
      .select('id, exam_id, part, type, content, options, correct_answer, dropzones')
      .eq('exam_id', examId)
      .order('part', { ascending: true })

    if (qsError || !qs) {
      return NextResponse.json({ error: 'Lỗi tải đáp án chấm điểm!' }, { status: 500 })
    }

    // Chấm điểm hoàn toàn trên SERVER
    const typedQs = qs as QuestionRecord[]
    const scoreResult = calculateExamScore(typedQs, answers, exam.config)

    const { error: submitError } = await supabase.from('submissions').insert({
      exam_id: examId,
      student_name: studentName,
      score: scoreResult.finalScore,
      answers_log: answers,
    })

    if (submitError) {
      return NextResponse.json({ error: 'Lỗi lưu điểm: ' + submitError.message }, { status: 500 })
    }

    // Chỉ trả bộ đáp án chi tiết khi học sinh đạt >= 5 điểm (tránh học sinh cố nộp rỗng để xem đáp án rồi làm lại)
    let reviewKey: Record<string, { correct_answer?: any; tfCorrects?: boolean[] }> | null = null
    if (scoreResult.finalScore >= 5) {
      reviewKey = {}
      typedQs.forEach((q) => {
        if (q.type === 'single' || q.type === 'drag_drop') {
          reviewKey![q.id] = { correct_answer: q.correct_answer }
        } else if (q.type === 'true_false' && Array.isArray(q.options)) {
          reviewKey![q.id] = { tfCorrects: q.options.map((opt: any) => Boolean(opt.correct)) }
        }
      })
    }

    return NextResponse.json(
      {
        score: scoreResult.finalScore,
        scoreResult,
        reviewKey,
      },
      { headers: { 'Cache-Control': 'no-store' } }
    )
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Lỗi khi chấm và lưu bài thi' }, { status: 500 })
  }
}
