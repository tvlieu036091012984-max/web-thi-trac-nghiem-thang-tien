import { NextRequest, NextResponse } from 'next/server'
import { createServerAdminClient } from '@/utils/supabase/server'
import { getAdminSession } from '@/utils/adminAuth'

export const preferredRegion = 'sin1'

export async function GET(request: NextRequest) {
  const session = await getAdminSession()
  if (!session) {
    return NextResponse.json({ error: 'Chưa đăng nhập quản trị!' }, { status: 401 })
  }

  try {
    const supabase = createServerAdminClient()
    const examId = request.nextUrl.searchParams.get('examId')
    const countsOnly = request.nextUrl.searchParams.get('countsOnly')

    if (examId && countsOnly === '1') {
      const { data: qTypes, error } = await supabase
        .from('questions')
        .select('type')
        .eq('exam_id', examId)
      if (error) return NextResponse.json({ error: error.message }, { status: 500 })

      const list = qTypes || []
      return NextResponse.json({
        p1: list.filter((q) => q.type === 'single').length,
        p2: list.filter((q) => q.type === 'true_false').length,
        p3: list.filter((q) => q.type === 'drag_drop').length,
      })
    }

    const { data: exams, error: examError } = await supabase
      .from('exams')
      .select('id, title, config, exam_password, created_at, created_by')
      .order('created_at', { ascending: false })

    if (examError) {
      return NextResponse.json({ error: examError.message }, { status: 500 })
    }

    let submissions: any[] = []
    const { data: subData, error: subError } = await supabase
      .from('submissions')
      .select('id, exam_id, student_name, score, created_at')

    if (subError) {
      const { data: fbData, error: fbError } = await supabase
        .from('submissions')
        .select('id, exam_id, student_name, score')
      if (fbError) {
        return NextResponse.json({ error: 'Lỗi tải điểm: ' + fbError.message }, { status: 500 })
      }
      submissions = [...(fbData || [])].reverse()
    } else {
      submissions = [...(subData || [])].reverse()
    }

    return NextResponse.json({ exams: exams || [], submissions })
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Lỗi tải dữ liệu dashboard' }, { status: 500 })
  }
}

export async function POST(request: NextRequest) {
  const session = await getAdminSession()
  if (!session) {
    return NextResponse.json({ error: 'Chưa đăng nhập quản trị!' }, { status: 401 })
  }

  try {
    const body = await request.json()
    const { title, config, exam_password, questions } = body

    if (!title || !Array.isArray(questions) || questions.length === 0) {
      return NextResponse.json({ error: 'Thiếu tiêu đề hoặc danh sách câu hỏi!' }, { status: 400 })
    }

    const supabase = createServerAdminClient()

    const { data: examData, error: examError } = await supabase
      .from('exams')
      .insert([
        {
          title: String(title).trim(),
          config,
          exam_password: exam_password ? String(exam_password).trim() : null,
          created_by: session.username,
        },
      ])
      .select('id, title, config, exam_password, created_at, created_by')
      .single()

    if (examError || !examData) {
      return NextResponse.json(
        { error: 'Lỗi khi tạo đề thi: ' + (examError?.message || 'Không rõ') },
        { status: 500 }
      )
    }

    const questionsToInsert = questions.map((q: any) => ({
      exam_id: examData.id,
      part: q.part,
      type: q.type,
      content: q.content,
      options: q.options,
      correct_answer: q.correct_answer,
      dropzones: q.dropzones,
    }))

    const CHUNK_SIZE = 15
    for (let i = 0; i < questionsToInsert.length; i += CHUNK_SIZE) {
      const chunk = questionsToInsert.slice(i, i + CHUNK_SIZE)
      const { error: qError } = await supabase.from('questions').insert(chunk)
      if (qError) {
        return NextResponse.json(
          { error: `Lỗi khi lưu câu hỏi (từ câu ${i + 1}): ${qError.message}` },
          { status: 500 }
        )
      }
    }

    return NextResponse.json({ ok: true, exam: examData })
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Lỗi tạo đề thi' }, { status: 500 })
  }
}

export async function PATCH(request: NextRequest) {
  const session = await getAdminSession()
  if (!session) {
    return NextResponse.json({ error: 'Chưa đăng nhập quản trị!' }, { status: 401 })
  }

  try {
    const body = await request.json()
    const { id, title, config, exam_password } = body

    if (!id) {
      return NextResponse.json({ error: 'Thiếu mã đề thi!' }, { status: 400 })
    }

    const supabase = createServerAdminClient()
    const { error } = await supabase
      .from('exams')
      .update({
        title: String(title).trim(),
        config,
        exam_password: exam_password ? String(exam_password).trim() : null,
      })
      .eq('id', id)

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 })
    }

    return NextResponse.json({ ok: true })
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Lỗi cập nhật đề thi' }, { status: 500 })
  }
}

export async function DELETE(request: NextRequest) {
  const session = await getAdminSession()
  if (!session) {
    return NextResponse.json({ error: 'Chưa đăng nhập quản trị!' }, { status: 401 })
  }
  if (session.role !== 'ADMIN') {
    return NextResponse.json({ error: 'Chỉ tài khoản ADMIN tối cao mới có quyền xóa!' }, { status: 403 })
  }

  try {
    const supabase = createServerAdminClient()
    const resetAll = request.nextUrl.searchParams.get('resetAll')
    const examId = request.nextUrl.searchParams.get('id')

    if (resetAll === '1') {
      const { error: errSub } = await supabase
        .from('submissions')
        .delete()
        .neq('id', '00000000-0000-0000-0000-000000000000')
      if (errSub) throw new Error('Lỗi khi xóa submissions: ' + errSub.message)

      const { error: errQ } = await supabase
        .from('questions')
        .delete()
        .neq('id', '00000000-0000-0000-0000-000000000000')
      if (errQ) throw new Error('Lỗi khi xóa questions: ' + errQ.message)

      const { error: errExam } = await supabase
        .from('exams')
        .delete()
        .neq('id', '00000000-0000-0000-0000-000000000000')
      if (errExam) throw new Error('Lỗi khi xóa exams: ' + errExam.message)

      return NextResponse.json({ ok: true })
    }

    if (!examId) {
      return NextResponse.json({ error: 'Thiếu mã đề cần xóa!' }, { status: 400 })
    }

    await supabase.from('submissions').delete().eq('exam_id', examId)
    await supabase.from('questions').delete().eq('exam_id', examId)
    const { error } = await supabase.from('exams').delete().eq('id', examId)
    if (error) throw error

    return NextResponse.json({ ok: true })
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Lỗi khi xóa dữ liệu' }, { status: 500 })
  }
}
