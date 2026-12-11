import { NextRequest, NextResponse } from 'next/server'
import { createServerAdminClient } from '@/utils/supabase/server'

export const preferredRegion = 'sin1'

export async function GET(request: NextRequest) {
  try {
    const supabase = createServerAdminClient()
    const examIdParam = request.nextUrl.searchParams.get('examId')

    if (examIdParam) {
      const { data: leaderboard, error } = await supabase
        .from('submissions')
        .select('id, exam_id, student_name, score, created_at')
        .eq('exam_id', examIdParam)
        .order('score', { ascending: false })
        .order('created_at', { ascending: true })
        .limit(10)

      if (error) {
        // Fallback nếu bảng chưa có cột created_at
        const { data: fbData } = await supabase
          .from('submissions')
          .select('id, exam_id, student_name, score')
          .eq('exam_id', examIdParam)
          .order('score', { ascending: false })
          .limit(10)

        return NextResponse.json(
          { leaderboard: fbData || [] },
          { headers: { 'Cache-Control': 'public, s-maxage=15, stale-while-revalidate=30' } }
        )
      }

      return NextResponse.json(
        { leaderboard: leaderboard || [] },
        { headers: { 'Cache-Control': 'public, s-maxage=15, stale-while-revalidate=30' } }
      )
    }

    const { data: exams, error: examError } = await supabase
      .from('exams')
      .select('id, title, config, created_at')
      .order('created_at', { ascending: false })

    if (examError) {
      return NextResponse.json({ error: examError.message }, { status: 500 })
    }

    let leaderboard: any[] = []
    if (exams && exams.length > 0) {
      const firstId = exams[0].id
      const { data: lbData, error: lbError } = await supabase
        .from('submissions')
        .select('id, exam_id, student_name, score, created_at')
        .eq('exam_id', firstId)
        .order('score', { ascending: false })
        .order('created_at', { ascending: true })
        .limit(10)

      if (!lbError && lbData) {
        leaderboard = lbData
      } else {
        const { data: fbData } = await supabase
          .from('submissions')
          .select('id, exam_id, student_name, score')
          .eq('exam_id', firstId)
          .order('score', { ascending: false })
          .limit(10)
        leaderboard = fbData || []
      }
    }

    return NextResponse.json(
      { exams: exams || [], leaderboard },
      { headers: { 'Cache-Control': 'public, s-maxage=30, stale-while-revalidate=60' } }
    )
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Lỗi tải dữ liệu trang chủ' }, { status: 500 })
  }
}
