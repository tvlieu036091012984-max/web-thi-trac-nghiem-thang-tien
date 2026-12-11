'use client'

import { useState, useEffect } from 'react'
import {
  GraduationCap,
  ArrowRight,
  Trophy,
  Clock,
  Sparkles,
  UserCheck,
  Shield,
  BookOpen,
  Calendar,
  Shuffle,
  Atom,
  Star,
} from 'lucide-react'
import Link from 'next/link'

const CARD_ACCENTS = [
  { bg: 'bg-sky-100', text: 'text-sky-600', border: 'hover:border-sky-300' },
  { bg: 'bg-amber-100', text: 'text-amber-600', border: 'hover:border-amber-300' },
  { bg: 'bg-emerald-100', text: 'text-emerald-600', border: 'hover:border-emerald-300' },
  { bg: 'bg-violet-100', text: 'text-violet-600', border: 'hover:border-violet-300' },
]

export default function Home() {
  const [exams, setExams] = useState<any[]>([])
  const [leaderboard, setLeaderboard] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [selectedExamId, setSelectedExamId] = useState<string>('')

  useEffect(() => {
    fetchHomeData()
  }, [])

  const fetchHomeData = async () => {
    setLoading(true)
    setLoadError('')
    try {
      const controller = new AbortController()
      const timeoutId = setTimeout(() => controller.abort(), 12000)
      const res = await fetch('/api/home', { signal: controller.signal })
      clearTimeout(timeoutId)

      if (!res.ok) throw new Error('Không thể tải dữ liệu trang chủ')
      const json = await res.json()
      const examData = json.exams || []
      setExams(examData)
      if (examData.length > 0) {
        setSelectedExamId(examData[0].id)
      }
      setLeaderboard(json.leaderboard || [])
    } catch (err: any) {
      console.error('Lỗi tải trang chủ:', err)
      setLoadError('Mạng đang hơi chậm, em bấm "Tải lại" nhé!')
    } finally {
      setLoading(false)
    }
  }

  const fetchLeaderboard = async (examId: string) => {
    try {
      const res = await fetch(`/api/home?examId=${encodeURIComponent(examId)}`)
      if (!res.ok) return
      const json = await res.json()
      setLeaderboard(json.leaderboard || [])
    } catch (err) {
      console.error('Lỗi tải bảng xếp hạng:', err)
    }
  }

  const handleExamChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const id = e.target.value
    setSelectedExamId(id)
    fetchLeaderboard(id)
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-sky-50 via-indigo-50/60 to-amber-50/70 bg-study-dots flex flex-col justify-between relative overflow-hidden">
      {/* Đốm màu pastel dịu mắt */}
      <div className="absolute -top-24 -left-24 w-96 h-96 bg-sky-200/45 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute top-1/3 -right-24 w-96 h-96 bg-violet-200/35 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute bottom-0 left-1/4 w-80 h-80 bg-amber-200/35 rounded-full blur-3xl pointer-events-none" />

      {/* THANH ĐIỀU HƯỚNG NHỎ GỌN PHÍA TRÊN */}
      <header className="w-full sticky top-0 z-30 bg-white/80 backdrop-blur-lg border-b border-indigo-100/70">
        <div className="max-w-6xl mx-auto px-4 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-gradient-to-tr from-sky-500 to-indigo-600 rounded-2xl flex items-center justify-center shadow-md shadow-indigo-200">
              <GraduationCap className="text-white w-6 h-6" />
            </div>
            <div>
              <div className="text-base font-black text-slate-800 leading-tight tracking-tight">
                LỚP HỌC THĂNG TIẾN
              </div>
              <div className="text-[11px] font-bold text-indigo-600">Thầy Trần Văn Liệu • Môn KHTN</div>
            </div>
          </div>

          <Link
            href="/admin/dashboard"
            className="bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200/80 text-xs font-extrabold px-4 py-2.5 rounded-2xl transition active:scale-95 flex items-center gap-1.5"
          >
            <Shield className="w-4 h-4 text-indigo-600" />
            <span>Quản Trị</span>
          </Link>
        </div>
      </header>

      <div className="max-w-6xl mx-auto px-4 py-6 md:py-8 w-full relative z-10 flex-1">
        {/* BANNER HỌC TẬP DỄ THƯƠNG & GỌN GÀNG (NHÌN THẤY ĐỀ THI NGAY) */}
        <section className="bg-gradient-to-r from-sky-500 via-indigo-500 to-violet-500 rounded-[2rem] p-6 md:p-8 text-white shadow-xl shadow-indigo-200/60 mb-7 relative overflow-hidden border-2 border-white/40">
          {/* Họa tiết trang trí góc */}
          <div className="absolute -right-8 -top-8 w-44 h-44 bg-white/10 rounded-full blur-xl pointer-events-none" />
          <div className="absolute right-12 bottom-4 opacity-20 pointer-events-none hidden md:block animate-float-slow">
            <Atom className="w-28 h-28 text-white" />
          </div>

          <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div className="max-w-2xl">
              <div className="inline-flex items-center gap-1.5 bg-white/20 backdrop-blur-md text-white px-3.5 py-1 rounded-full text-xs font-extrabold mb-3 border border-white/25">
                <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                <span>Hệ Thống Kiểm Tra Đánh Giá Trực Tuyến</span>
              </div>
              <h1 className="text-2xl md:text-4xl font-black tracking-tight mb-2 leading-tight">
                Chào mừng các em đến với Lớp Học Thăng Tiến! 🌟
              </h1>
              <p className="text-sky-50/95 text-sm md:text-base font-semibold flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="inline-flex items-center">
                  <UserCheck className="w-4 h-4 mr-1.5 text-amber-300" /> Giáo viên phụ trách:{' '}
                  <strong className="ml-1 text-white">Thầy TRẦN VĂN LIỆU</strong>
                </span>
              </p>
              <p className="text-indigo-100 text-xs md:text-sm mt-2 font-medium max-w-xl">
                Chọn đề thi bên dưới để bắt đầu chinh phục điểm 10 và ghi tên mình lên Bảng Vàng Vinh Danh nhé!
              </p>
            </div>

            <div className="flex sm:flex-row md:flex-col gap-2.5 flex-shrink-0">
              <div className="bg-white/18 backdrop-blur-md border border-white/25 rounded-2xl px-4 py-3 flex items-center gap-3">
                <div className="w-10 h-10 bg-amber-400/90 text-amber-950 rounded-xl flex items-center justify-center shadow-sm">
                  <BookOpen className="w-5 h-5" />
                </div>
                <div>
                  <div className="text-lg font-black leading-none">{exams.length} đề thi</div>
                  <div className="text-[11px] text-indigo-100 font-semibold mt-0.5">Sẵn sàng luyện tập</div>
                </div>
              </div>
              <div className="bg-white/18 backdrop-blur-md border border-white/25 rounded-2xl px-4 py-3 flex items-center gap-3">
                <div className="w-10 h-10 bg-emerald-400/90 text-emerald-950 rounded-xl flex items-center justify-center shadow-sm">
                  <Star className="w-5 h-5" />
                </div>
                <div>
                  <div className="text-lg font-black leading-none">Chấm tự động</div>
                  <div className="text-[11px] text-indigo-100 font-semibold mt-0.5">Xem điểm & đáp án ngay</div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* NỘI DUNG CHÍNH: 2 CỘT (DANH SÁCH ĐỀ & BẢNG VÀNG) */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-7">
          {/* CỘT TRÁI: DANH SÁCH ĐỀ THI */}
          <div className="lg:col-span-2 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-black text-slate-800 flex items-center gap-2">
                <span className="w-8 h-8 rounded-xl bg-sky-100 text-sky-600 flex items-center justify-center">
                  <BookOpen className="w-4 h-4" />
                </span>
                <span>Danh Sách Đề Thi Mới Nhất</span>
                <span className="text-xs font-extrabold bg-indigo-100 text-indigo-700 px-2.5 py-0.5 rounded-full">
                  {exams.length}
                </span>
              </h2>
            </div>

            {loading && (
              <div className="space-y-4">
                {[1, 2, 3].map((n) => (
                  <div
                    key={n}
                    className="bg-white/90 p-6 rounded-3xl border-2 border-white shadow-sm animate-pulse flex items-center justify-between gap-4"
                  >
                    <div className="flex items-center gap-4 flex-1">
                      <div className="w-12 h-12 rounded-2xl bg-indigo-100" />
                      <div className="space-y-2.5 flex-1">
                        <div className="h-3.5 w-40 bg-sky-100 rounded-full" />
                        <div className="h-4 w-3/4 bg-slate-200 rounded-full" />
                      </div>
                    </div>
                    <div className="h-11 w-32 bg-amber-100 rounded-2xl shrink-0" />
                  </div>
                ))}
              </div>
            )}

            {!loading && loadError && (
              <div className="text-center py-10 bg-white/90 rounded-3xl border-2 border-amber-200 space-y-3">
                <p className="text-sm font-extrabold text-amber-800">{loadError}</p>
                <button
                  onClick={fetchHomeData}
                  className="bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-black px-5 py-2.5 rounded-xl transition"
                >
                  🔄 Tải lại ngay
                </button>
              </div>
            )}

            {!loading && !loadError && exams.map((exam, idx) => {
              const accent = CARD_ACCENTS[idx % CARD_ACCENTS.length]
              const isShuffled = Boolean(
                exam.config?.shuffleQuestions || exam.config?.shuffleOptions || exam.config?.shuffle
              )

              return (
                <div
                  key={exam.id}
                  className={`bg-white/95 backdrop-blur-md p-5 md:p-6 rounded-3xl shadow-md shadow-indigo-100/50 border-2 border-white ${accent.border} hover:shadow-xl hover:-translate-y-0.5 transition-all flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4`}
                >
                  <div className="flex items-start gap-4 flex-1 min-w-0">
                    <div
                      className={`w-12 h-12 rounded-2xl ${accent.bg} ${accent.text} flex items-center justify-center font-black text-base flex-shrink-0 shadow-inner`}
                    >
                      {String(idx + 1).padStart(2, '0')}
                    </div>

                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2 mb-2">
                        <span className="bg-sky-50 text-sky-700 text-xs font-extrabold px-3 py-1 rounded-full border border-sky-100 flex items-center">
                          <Clock className="w-3.5 h-3.5 mr-1 text-sky-500" /> {exam.config?.timeLimit || 40} phút
                        </span>
                        {isShuffled && (
                          <span className="bg-emerald-50 text-emerald-700 text-xs font-extrabold px-3 py-1 rounded-full border border-emerald-100 flex items-center">
                            <Shuffle className="w-3 h-3 mr-1" /> Đảo câu hỏi
                          </span>
                        )}
                        <span className="text-slate-400 text-xs flex items-center font-bold">
                          <Calendar className="w-3.5 h-3.5 mr-1 text-indigo-400" />
                          {new Date(exam.created_at).toLocaleDateString('vi-VN')}
                        </span>
                      </div>
                      <h3 className="text-base font-black text-slate-800 leading-snug">{exam.title}</h3>
                    </div>
                  </div>

                  <Link
                    href={`/exam/${exam.id}`}
                    className="w-full sm:w-auto bg-gradient-to-r from-orange-400 to-amber-500 hover:from-orange-500 hover:to-amber-600 text-white text-sm font-black px-5 py-3 rounded-2xl border-b-4 border-orange-600 active:border-b-0 active:translate-y-1 shadow-md shadow-orange-200/70 flex items-center justify-center transition-all flex-shrink-0"
                  >
                    Vào Làm Bài <ArrowRight className="w-4 h-4 ml-1.5" />
                  </Link>
                </div>
              )
            })}

            {!loading && !loadError && exams.length === 0 && (
              <div className="text-center py-16 bg-white/85 backdrop-blur-md rounded-3xl border-2 border-dashed border-indigo-200 text-slate-500 font-bold">
                🌸 Chưa có đề thi nào được xuất bản. Thầy hãy tạo và đăng đề từ trang quản trị nhé!
              </div>
            )}
          </div>

          {/* CỘT PHẢI: BẢNG VÀNG VINH DANH */}
          <aside className="bg-white/95 backdrop-blur-md p-6 rounded-3xl shadow-lg shadow-amber-100/50 border-2 border-amber-100/80 h-fit space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-black text-slate-800 flex items-center gap-2">
                <span className="w-9 h-9 rounded-2xl bg-amber-100 text-amber-500 flex items-center justify-center shadow-inner">
                  <Trophy className="w-5 h-5" />
                </span>
                <span>Bảng Vàng Vinh Danh</span>
              </h2>
              <span className="text-[11px] font-extrabold text-amber-700 bg-amber-50 px-2.5 py-1 rounded-full border border-amber-200">
                Top 10
              </span>
            </div>

            {exams.length > 0 && (
              <div>
                <label className="block text-xs font-extrabold text-slate-500 mb-1.5">
                  Chọn đề xem bảng xếp hạng:
                </label>
                <select
                  value={selectedExamId}
                  onChange={handleExamChange}
                  className="w-full p-3 bg-sky-50/70 border-2 border-sky-100 rounded-2xl text-xs font-bold text-slate-800 outline-none focus:border-indigo-400 transition"
                >
                  {exams.map((ex) => (
                    <option key={ex.id} value={ex.id}>
                      {ex.title}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="space-y-2.5">
              {loading && (
                <div className="space-y-2.5 animate-pulse">
                  {[1, 2, 3, 4].map((n) => (
                    <div key={n} className="h-12 bg-slate-100 rounded-2xl" />
                  ))}
                </div>
              )}

              {!loading && leaderboard.map((item, index) => {
                const medal = index === 0 ? '🥇' : index === 1 ? '🥈' : index === 2 ? '🥉' : null
                const rowStyle =
                  index === 0
                    ? 'bg-gradient-to-r from-amber-50 to-yellow-50 border-amber-300 shadow-sm'
                    : index === 1
                      ? 'bg-slate-50 border-slate-300'
                      : index === 2
                        ? 'bg-orange-50/70 border-orange-200'
                        : 'bg-white border-slate-100'

                return (
                  <div
                    key={item.id}
                    className={`p-3 rounded-2xl border-2 flex items-center justify-between gap-2 transition ${rowStyle}`}
                  >
                    <div className="flex items-center space-x-2.5 min-w-0">
                      <span
                        className={`w-8 h-8 rounded-xl flex items-center justify-center text-sm font-black shrink-0 ${
                          medal
                            ? 'bg-white shadow-sm'
                            : 'bg-indigo-50 text-indigo-600 text-xs'
                        }`}
                      >
                        {medal || index + 1}
                      </span>
                      <span className="text-xs font-extrabold text-slate-800 truncate">{item.student_name}</span>
                    </div>
                    <span className="text-xs font-black text-indigo-700 bg-white px-3 py-1.5 rounded-xl shadow-sm border border-indigo-100 shrink-0">
                      {item.score} đ
                    </span>
                  </div>
                )
              })}

              {!loading && leaderboard.length === 0 && (
                <div className="text-center py-10 text-slate-400 text-xs font-bold bg-slate-50/70 rounded-2xl border border-dashed border-slate-200">
                  🌸 Chưa có học sinh nộp bài cho đề này. Hãy là người đầu tiên ghi tên lên bảng vàng nhé!
                </div>
              )}
            </div>
          </aside>
        </div>
      </div>

      <footer className="text-center py-5 text-xs text-slate-500 border-t border-indigo-100/70 bg-white/75 backdrop-blur-md mt-10 font-bold">
        ✨ Hệ thống học tập thông minh • Phát triển bởi{' '}
        <strong className="text-indigo-600">Thầy Trần Văn Liệu</strong> •{' '}
        <span className="text-sky-600">Lớp Học Thêm Thăng Tiến</span>
      </footer>
    </div>
  )
}
