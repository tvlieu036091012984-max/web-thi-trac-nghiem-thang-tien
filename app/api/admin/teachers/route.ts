import { NextRequest, NextResponse } from 'next/server'
import { createServerAdminClient } from '@/utils/supabase/server'
import { getAdminSession, hashPassword } from '@/utils/adminAuth'

export const preferredRegion = 'sin1'

export async function GET() {
  const session = await getAdminSession()
  if (!session) {
    return NextResponse.json({ error: 'Chưa đăng nhập!' }, { status: 401 })
  }
  if (session.role !== 'ADMIN') {
    return NextResponse.json({ error: 'Chỉ ADMIN mới có quyền quản lý giáo viên!' }, { status: 403 })
  }

  try {
    const supabase = createServerAdminClient()
    // Tuyệt đối KHÔNG trả về cột password
    const { data, error } = await supabase
      .from('teachers')
      .select('id, name, username, role, phone, status')
      .order('id', { ascending: true })

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 })
    }

    return NextResponse.json({ teachers: data || [] })
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Lỗi tải danh sách giáo viên' }, { status: 500 })
  }
}

export async function POST(request: NextRequest) {
  const session = await getAdminSession()
  if (!session) {
    return NextResponse.json({ error: 'Chưa đăng nhập!' }, { status: 401 })
  }
  if (session.role !== 'ADMIN') {
    return NextResponse.json({ error: 'Chỉ ADMIN mới có quyền cấp tài khoản!' }, { status: 403 })
  }

  try {
    const body = await request.json()
    const name = typeof body.name === 'string' ? body.name.trim() : ''
    const rawUsername = typeof body.username === 'string' ? body.username.trim() : ''
    const password = typeof body.password === 'string' ? body.password.trim() : ''
    const role = typeof body.role === 'string' ? body.role : 'Giáo viên bộ môn'
    const phone = typeof body.phone === 'string' && body.phone.trim() ? body.phone.trim() : 'Chưa cập nhật'

    if (!name || !rawUsername || !password) {
      return NextResponse.json({ error: 'Vui lòng điền đầy đủ thông tin bắt buộc!' }, { status: 400 })
    }

    const cleanUsername = rawUsername.replace(/^@/, '').toLowerCase()
    if (cleanUsername === 'admin') {
      return NextResponse.json({ error: 'Tên đăng nhập "@admin" đã được hệ thống sử dụng!' }, { status: 409 })
    }

    const supabase = createServerAdminClient()
    const { data: existing } = await supabase
      .from('teachers')
      .select('id')
      .ilike('username', cleanUsername)
      .maybeSingle()

    if (existing) {
      return NextResponse.json(
        { error: `Tên đăng nhập "@${cleanUsername}" đã tồn tại trong hệ thống!` },
        { status: 409 }
      )
    }

    // Băm mật khẩu an toàn bằng scrypt trước khi lưu vào DB
    const hashedPassword = hashPassword(password)

    const { error } = await supabase.from('teachers').insert([
      {
        name,
        username: cleanUsername,
        password: hashedPassword,
        role,
        phone,
        status: 'Hoạt động',
      },
    ])

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 })
    }

    return NextResponse.json({ ok: true })
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Lỗi cấp tài khoản' }, { status: 500 })
  }
}

export async function DELETE(request: NextRequest) {
  const session = await getAdminSession()
  if (!session) {
    return NextResponse.json({ error: 'Chưa đăng nhập!' }, { status: 401 })
  }
  if (session.role !== 'ADMIN') {
    return NextResponse.json({ error: 'Chỉ ADMIN mới có quyền xóa tài khoản!' }, { status: 403 })
  }

  try {
    const id = request.nextUrl.searchParams.get('id')
    if (!id) {
      return NextResponse.json({ error: 'Thiếu ID tài khoản!' }, { status: 400 })
    }

    const supabase = createServerAdminClient()
    const { data: target } = await supabase
      .from('teachers')
      .select('id, username')
      .eq('id', id)
      .maybeSingle()

    if (target?.username?.toLowerCase() === 'thaylieu') {
      return NextResponse.json({ error: 'Không thể xóa tài khoản ADMIN tối cao!' }, { status: 403 })
    }

    const { error } = await supabase.from('teachers').delete().eq('id', id)
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 })
    }

    return NextResponse.json({ ok: true })
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Lỗi xóa tài khoản' }, { status: 500 })
  }
}
