import crypto from 'crypto'
import { NextRequest, NextResponse } from 'next/server'
import { createServerAdminClient } from '@/utils/supabase/server'
import { getAdminSession } from '@/utils/adminAuth'

export const preferredRegion = 'sin1'

const BUCKET_NAME = 'exam-images'

/**
 * Đẩy ảnh đã nén (WebP/JPEG) lên Supabase Storage bucket công khai `exam-images`
 * để giảm 80-90% dung lượng Database PostgreSQL & tận dụng CDN cache.
 * Nếu bucket chưa được tạo trên Supabase, trả về `{ url: null, fallback: true }` để client fallback mượt mà.
 */
export async function POST(request: NextRequest) {
  const session = await getAdminSession()
  if (!session) {
    return NextResponse.json({ error: 'Chưa đăng nhập!' }, { status: 401 })
  }

  try {
    const body = await request.json().catch(() => ({}))
    const dataUrl = typeof body.dataUrl === 'string' ? body.dataUrl : ''

    const match = dataUrl.match(/^data:(image\/(?:webp|jpeg|png));base64,(.+)$/)
    if (!match) {
      return NextResponse.json({ url: null, fallback: true })
    }

    const contentType = match[1]
    const base64Data = match[2]
    const ext = contentType === 'image/webp' ? 'webp' : contentType === 'image/png' ? 'png' : 'jpg'
    const buffer = Buffer.from(base64Data, 'base64')

    const now = new Date()
    const folder = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
    const fileName = `${folder}/${Date.now()}_${crypto.randomBytes(6).toString('hex')}.${ext}`

    const supabase = createServerAdminClient()
    const { error: uploadError } = await supabase.storage
      .from(BUCKET_NAME)
      .upload(fileName, buffer, {
        contentType,
        cacheControl: '31536000',
        upsert: false,
      })

    if (uploadError) {
      // Bucket chưa tồn tại hoặc chưa cấp quyền -> fallback về WebP Base64 không làm gián đoạn việc upload đề
      return NextResponse.json({ url: null, fallback: true, reason: uploadError.message })
    }

    const { data: publicUrlData } = supabase.storage.from(BUCKET_NAME).getPublicUrl(fileName)
    return NextResponse.json({ url: publicUrlData.publicUrl, fallback: false })
  } catch (err: any) {
    return NextResponse.json({ url: null, fallback: true, reason: err.message })
  }
}
