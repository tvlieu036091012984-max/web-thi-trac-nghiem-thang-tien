import crypto from 'crypto'
import { NextRequest, NextResponse } from 'next/server'
import { createServerAdminClient } from '@/utils/supabase/server'
import { getAdminSession } from '@/utils/adminAuth'

export const preferredRegion = 'sin1'

const BUCKET_NAME = 'exam-images'

async function uploadOneDataUrl(
  supabase: ReturnType<typeof createServerAdminClient>,
  dataUrl: string,
  folder: string
): Promise<string | null> {
  const match = dataUrl.match(/^data:(image\/(?:webp|jpeg|png));base64,(.+)$/)
  if (!match) return null

  const contentType = match[1]
  const base64Data = match[2]
  const ext = contentType === 'image/webp' ? 'webp' : contentType === 'image/png' ? 'png' : 'jpg'
  const buffer = Buffer.from(base64Data, 'base64')
  const fileName = `${folder}/${Date.now()}_${crypto.randomBytes(6).toString('hex')}.${ext}`

  const { error: uploadError } = await supabase.storage
    .from(BUCKET_NAME)
    .upload(fileName, buffer, {
      contentType,
      cacheControl: '31536000',
      upsert: false,
    })

  if (uploadError) return null

  const { data: publicUrlData } = supabase.storage.from(BUCKET_NAME).getPublicUrl(fileName)
  return publicUrlData.publicUrl
}

/**
 * Đẩy ảnh đã nén (WebP/JPEG) lên Supabase Storage bucket công khai `exam-images`.
 * Hỗ trợ upload SONG SONG hàng loạt (`{ dataUrls: string[] }`) hoặc đơn lẻ (`{ dataUrl: string }`).
 */
export async function POST(request: NextRequest) {
  const session = await getAdminSession()
  if (!session) {
    return NextResponse.json({ error: 'Chưa đăng nhập!' }, { status: 401 })
  }

  try {
    const body = await request.json().catch(() => ({}))
    const supabase = createServerAdminClient()
    const now = new Date()
    const folder = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`

    // Chế độ hàng loạt (song song nhiều ảnh trong 1 request duy nhất -> nhanh gấp 20-50 lần)
    if (Array.isArray(body.dataUrls)) {
      const list = body.dataUrls.filter((x: unknown): x is string => typeof x === 'string')
      const urls = await Promise.all(list.map((d: string) => uploadOneDataUrl(supabase, d, folder)))
      return NextResponse.json({ urls })
    }

    // Chế độ đơn lẻ (tương thích ngược)
    const dataUrl = typeof body.dataUrl === 'string' ? body.dataUrl : ''
    const url = await uploadOneDataUrl(supabase, dataUrl, folder)
    return NextResponse.json({ url, fallback: !url })
  } catch (err: any) {
    return NextResponse.json({ url: null, urls: [], fallback: true, reason: err.message })
  }
}
