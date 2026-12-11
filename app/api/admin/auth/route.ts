import { NextRequest, NextResponse } from 'next/server'
import { createServerAdminClient } from '@/utils/supabase/server'
import {
  attachSessionCookie,
  clearSessionCookie,
  getAdminSession,
  verifyPassword,
} from '@/utils/adminAuth'

export const preferredRegion = 'sin1'

export async function GET() {
  const session = await getAdminSession()
  if (!session) {
    return NextResponse.json({ authenticated: false, user: null }, { status: 401 })
  }
  return NextResponse.json({
    authenticated: true,
    user: {
      role: session.role,
      name: session.name,
      username: session.username,
    },
  })
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => ({}))
    const rawUser = typeof body.username === 'string' ? body.username : ''
    const password = typeof body.password === 'string' ? body.password : ''
    const cleanUser = rawUser.trim().replace(/^@/, '')

    if (!cleanUser || !password) {
      return NextResponse.json({ error: 'Vui lòng nhập đầy đủ tên đăng nhập và mật khẩu!' }, { status: 400 })
    }

    // 1. Kiểm tra tài khoản ADMIN tối cao hoàn toàn trên SERVER (không bao giờ lộ mật khẩu ra trình duyệt)
    const masterPassword = process.env.ADMIN_MASTER_PASSWORD || 'luuvanglien0410'
    if (cleanUser.toUpperCase() === 'ADMIN' && password === masterPassword) {
      const user = {
        role: 'ADMIN' as const,
        name: 'Thầy Trần Văn Liệu (Admin)',
        username: 'ADMIN',
      }
      const res = NextResponse.json({ ok: true, user })
      return attachSessionCookie(res, user)
    }

    // 2. Tra cứu tài khoản giáo viên / trợ giảng từ bảng teachers trên Server
    const supabase = createServerAdminClient()
    const { data: teacherFound, error: dbError } = await supabase
      .from('teachers')
      .select('id, name, username, password, role, status')
      .ilike('username', cleanUser)
      .maybeSingle()

    if (dbError) {
      console.error('Lỗi truy vấn bảng teachers:', dbError.message)
      return NextResponse.json({ error: 'Lỗi kết nối cơ sở dữ liệu!' }, { status: 500 })
    }

    if (
      teacherFound &&
      teacherFound.status === 'Hoạt động' &&
      verifyPassword(password, teacherFound.password)
    ) {
      const isTopAdmin =
        teacherFound.username.toLowerCase() === 'thaylieu' ||
        teacherFound.role === 'ADMIN Tối Cao'

      const user = {
        role: (isTopAdmin ? 'ADMIN' : 'GIAOVIEN') as 'ADMIN' | 'GIAOVIEN',
        name: teacherFound.name,
        username: teacherFound.username,
      }
      const res = NextResponse.json({ ok: true, user })
      return attachSessionCookie(res, user)
    }

    return NextResponse.json({ error: 'Tên đăng nhập hoặc mật khẩu không chính xác!' }, { status: 401 })
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Lỗi máy chủ khi đăng nhập' }, { status: 500 })
  }
}

export async function DELETE() {
  const res = NextResponse.json({ ok: true })
  return clearSessionCookie(res)
}
