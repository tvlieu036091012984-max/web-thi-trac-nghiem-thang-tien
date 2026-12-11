import crypto from 'crypto'
import { cookies } from 'next/headers'
import { NextResponse } from 'next/server'

export const ADMIN_COOKIE_NAME = 'thangtien_admin_session'
const SESSION_DURATION_SECONDS = 60 * 60 * 24 * 7 // 7 ngày

export interface AdminSession {
  role: 'ADMIN' | 'GIAOVIEN'
  name: string
  username: string
  exp: number
}

function getSigningSecret(): string {
  return (
    process.env.ADMIN_SESSION_SECRET ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    'thang-tien-fallback-secret'
  )
}

function signPayload(encodedPayload: string): string {
  return crypto
    .createHmac('sha256', getSigningSecret())
    .update(encodedPayload)
    .digest('base64url')
}

export function createSessionToken(user: Omit<AdminSession, 'exp'>): string {
  const payload: AdminSession = {
    ...user,
    exp: Math.floor(Date.now() / 1000) + SESSION_DURATION_SECONDS,
  }
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url')
  const signature = signPayload(encoded)
  return `${encoded}.${signature}`
}

export function verifySessionToken(token?: string | null): AdminSession | null {
  if (!token || !token.includes('.')) return null
  const [encoded, providedSig] = token.split('.')
  if (!encoded || !providedSig) return null

  const expectedSig = signPayload(encoded)
  const a = Buffer.from(providedSig)
  const b = Buffer.from(expectedSig)
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null

  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as AdminSession
    if (!parsed.role || !parsed.username || typeof parsed.exp !== 'number') return null
    if (parsed.exp < Math.floor(Date.now() / 1000)) return null
    return parsed
  } catch {
    return null
  }
}

export async function getAdminSession(): Promise<AdminSession | null> {
  const cookieStore = await cookies()
  const token = cookieStore.get(ADMIN_COOKIE_NAME)?.value
  return verifySessionToken(token)
}

export function attachSessionCookie(res: NextResponse, user: Omit<AdminSession, 'exp'>): NextResponse {
  const token = createSessionToken(user)
  res.cookies.set(ADMIN_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: SESSION_DURATION_SECONDS,
  })
  return res
}

export function clearSessionCookie(res: NextResponse): NextResponse {
  res.cookies.set(ADMIN_COOKIE_NAME, '', {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 0,
  })
  return res
}

/**
 * Băm mật khẩu giáo viên mới bằng scrypt (có salt ngẫu nhiên)
 */
export function hashPassword(plain: string): string {
  const salt = crypto.randomBytes(16).toString('hex')
  const derived = crypto.scryptSync(plain, salt, 64).toString('hex')
  return `scrypt$${salt}$${derived}`
}

/**
 * Xác minh mật khẩu: hỗ trợ cả mật khẩu đã băm (scrypt$...) lẫn mật khẩu cũ dạng plaintext
 */
export function verifyPassword(plain: string, stored: string): boolean {
  if (!stored) return false
  if (stored.startsWith('scrypt$')) {
    const parts = stored.split('$')
    if (parts.length !== 3) return false
    const [, salt, storedHex] = parts
    try {
      const derived = crypto.scryptSync(plain, salt, 64)
      const storedBuf = Buffer.from(storedHex, 'hex')
      if (derived.length !== storedBuf.length) return false
      return crypto.timingSafeEqual(derived, storedBuf)
    } catch {
      return false
    }
  }
  return plain === stored
}
