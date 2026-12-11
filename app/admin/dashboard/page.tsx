'use client'

import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import {
  Copy,
  Check,
  Users,
  Calendar,
  Loader2,
  Trash2,
  GraduationCap,
  ShieldCheck,
  RefreshCw,
  Upload,
  Home,
  ShieldPlus,
  Sparkles,
  Settings,
  Shuffle,
  Calculator,
  X,
  Save,
  Lock,
} from 'lucide-react'
import Link from 'next/link'
import { ExamRecord, suggestPartScores } from '@/utils/examUtils'

interface SubmissionSummary {
  id: string
  exam_id: string
  student_name: string
  score: number
  created_at?: string
}

function toDatetimeLocalValue(iso?: string | null): string {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

export default function AdminDashboard() {
  const [exams, setExams] = useState<ExamRecord[]>([])
  const [submissions, setSubmissions] = useState<SubmissionSummary[]>([])
  const [loading, setLoading] = useState(true)
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const [activeTab, setActiveTab] = useState<'exams' | 'submissions'>('exams')
  const [filterExamId, setFilterExamId] = useState<string>('ALL')

  const [userRole, setUserRole] = useState<string>('')
  const [teacherUsername, setTeacherUsername] = useState<string>('')

  // State cho Modal sửa nhanh cấu hình đề thi
  const [editingExam, setEditingExam] = useState<ExamRecord | null>(null)
  const [editPartCounts, setEditPartCounts] = useState({ p1: 0, p2: 0, p3: 0 })
  const [loadingCounts, setLoadingCounts] = useState(false)
  const [isSavingEdit, setIsSavingEdit] = useState(false)
  const [editTitle, setEditTitle] = useState('')
  const [editTimeLimit, setEditTimeLimit] = useState(40)
  const [editOpenTime, setEditOpenTime] = useState('')
  const [editCloseTime, setEditCloseTime] = useState('')
  const [editPassword, setEditPassword] = useState('')
  const [editShuffleQuestions, setEditShuffleQuestions] = useState(false)
  const [editShuffleOptions, setEditShuffleOptions] = useState(false)
  const [editScoringMode, setEditScoringMode] = useState<'equal' | 'by_part'>('equal')
  const [editPart1Score, setEditPart1Score] = useState(5)
  const [editPart2Score, setEditPart2Score] = useState(3)
  const [editPart3Score, setEditPart3Score] = useState(2)
  const [editPart2Partial, setEditPart2Partial] = useState(false)

  const router = useRouter()

  useEffect(() => {
    const verifyAndLoad = async () => {
      try {
        const authRes = await fetch('/api/admin/auth')
        if (!authRes.ok) {
          router.push('/admin/login')
          return
        }
        const authJson = await authRes.json()
        setUserRole(authJson.user?.role || '')
        setTeacherUsername(authJson.user?.username || 'ADMIN')
        await fetchData()
      } catch {
        router.push('/admin/login')
      }
    }
    verifyAndLoad()
  }, [router])

  const fetchData = async () => {
    try {
      const res = await fetch('/api/admin/exams')
      if (res.status === 401) {
        router.push('/admin/login')
        return
      }
      const json = await res.json()
      if (!res.ok) {
        alert('Lỗi tải dữ liệu hệ thống: ' + (json.error || 'Không xác định'))
      } else {
        setExams((json.exams || []) as ExamRecord[])
        setSubmissions((json.submissions || []) as SubmissionSummary[])
      }
      setLoading(false)
    } catch (err: any) {
      console.error('Lỗi tải dữ liệu tổng quát:', err)
      setLoading(false)
    }
  }

  const openEditModal = async (exam: ExamRecord) => {
    setEditingExam(exam)
    setEditTitle(exam.title || '')
    setEditTimeLimit(exam.config?.timeLimit || 40)
    setEditOpenTime(toDatetimeLocalValue(exam.config?.openTime))
    setEditCloseTime(toDatetimeLocalValue(exam.config?.closeTime))
    setEditPassword(exam.exam_password || '')

    const legacyShuffle = Boolean(exam.config?.shuffle)
    setEditShuffleQuestions(exam.config?.shuffleQuestions ?? legacyShuffle)
    setEditShuffleOptions(exam.config?.shuffleOptions ?? legacyShuffle)

    const scoring = exam.config?.scoring
    setEditScoringMode(scoring?.mode || 'equal')
    setEditPart1Score(scoring?.part1 ?? 5)
    setEditPart2Score(scoring?.part2 ?? 3)
    setEditPart3Score(scoring?.part3 ?? 2)
    setEditPart2Partial(Boolean(scoring?.part2Partial))

    setLoadingCounts(true)
    try {
      const res = await fetch(`/api/admin/exams?examId=${encodeURIComponent(exam.id)}&countsOnly=1`)
      if (res.ok) {
        const counts = await res.json()
        const p1 = Number(counts.p1) || 0
        const p2 = Number(counts.p2) || 0
        const p3 = Number(counts.p3) || 0
        setEditPartCounts({ p1, p2, p3 })

        if (!scoring) {
          const suggested = suggestPartScores(p1, p2, p3)
          setEditPart1Score(suggested.part1)
          setEditPart2Score(suggested.part2)
          setEditPart3Score(suggested.part3)
        }
      }
    } catch (err) {
      console.error('Lỗi đếm số câu hỏi:', err)
    } finally {
      setLoadingCounts(false)
    }
  }

  const handleSaveEditExam = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!editingExam) return
    setIsSavingEdit(true)

    try {
      const updatedConfig = {
        ...(editingExam.config || {}),
        timeLimit: Number(editTimeLimit) || 40,
        openTime: editOpenTime ? new Date(editOpenTime).toISOString() : null,
        closeTime: editCloseTime ? new Date(editCloseTime).toISOString() : null,
        shuffle: editShuffleQuestions || editShuffleOptions,
        shuffleQuestions: editShuffleQuestions,
        shuffleOptions: editShuffleOptions,
        scoring: {
          mode: editScoringMode,
          part1: editPartCounts.p1 > 0 ? Math.max(0, Number(editPart1Score) || 0) : 0,
          part2: editPartCounts.p2 > 0 ? Math.max(0, Number(editPart2Score) || 0) : 0,
          part3: editPartCounts.p3 > 0 ? Math.max(0, Number(editPart3Score) || 0) : 0,
          part2Partial: editPart2Partial,
        },
      }

      const trimmedPassword = editPassword.trim() ? editPassword.trim() : null

      const res = await fetch('/api/admin/exams', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: editingExam.id,
          title: editTitle.trim() || editingExam.title,
          config: updatedConfig,
          exam_password: trimmedPassword,
        }),
      })

      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Không thể lưu thay đổi')

      setExams((prev) =>
        prev.map((ex) =>
          ex.id === editingExam.id
            ? {
                ...ex,
                title: editTitle.trim() || ex.title,
                config: updatedConfig,
                exam_password: trimmedPassword,
              }
            : ex
        )
      )
      setEditingExam(null)
    } catch (err: any) {
      alert('❌ Lỗi cập nhật cấu hình đề thi: ' + (err.message || 'Không xác định'))
    } finally {
      setIsSavingEdit(false)
    }
  }

  const handleCopyLink = (examId: string) => {
    const link = `${window.location.origin}/exam/${examId}`
    navigator.clipboard.writeText(link)
    setCopiedId(examId)
    setTimeout(() => setCopiedId(null), 2000)
  }

  const handleDeleteExam = async (examId: string) => {
    if (userRole !== 'ADMIN') {
      alert('⚠️ Bạn là giáo viên, không có quyền xóa đề thi trên hệ thống!')
      return
    }

    if (!confirm('Thầy có chắc chắn muốn xóa đề thi này (và toàn bộ điểm liên quan) không?')) return
    try {
      const res = await fetch(`/api/admin/exams?id=${encodeURIComponent(examId)}`, { method: 'DELETE' })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Không thể xóa đề thi')
      setExams((prev) => prev.filter((e) => e.id !== examId))
      setSubmissions((prev) => prev.filter((s) => s.exam_id !== examId))
    } catch (err: any) {
      alert('Lỗi khi xóa đề thi: ' + (err.message || ''))
    }
  }

  const filteredSubmissions =
    filterExamId === 'ALL' ? submissions : submissions.filter((s) => s.exam_id === filterExamId)

  const exportToCSV = () => {
    if (filteredSubmissions.length === 0) {
      alert('Chưa có dữ liệu điểm số để xuất file!')
      return
    }

    let csvContent = '\uFEFFSTT,Học Sinh,Tên Đề Thi,Điểm Số,Thời Gian Nộp\n'

    filteredSubmissions.forEach((sub, index) => {
      const studentName = `"${(sub.student_name || '').replace(/"/g, '""')}"`
      const matchedExam = exams.find((e) => e.id === sub.exam_id)
      const examTitle = `"${(matchedExam?.title || 'Đề kiểm tra KHTN').replace(/"/g, '""')}"`
      const score = sub.score !== undefined ? sub.score : 0
      const time = sub.created_at ? `"${new Date(sub.created_at).toLocaleString('vi-VN')}"` : '"---"'

      csvContent += `${index + 1},${studentName},${examTitle},${score},${time}\n`
    })

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.setAttribute('href', url)
    link.setAttribute('download', `Bang_Diem_Lop_Hoc_Thang_Tien_${new Date().toISOString().slice(0, 10)}.csv`)
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    URL.revokeObjectURL(url)
  }

  const handleResetNewSchoolYear = async () => {
    if (userRole !== 'ADMIN') {
      alert('⚠️ Tính năng này chỉ dành cho tài khoản ADMIN tối cao!')
      return
    }

    const confirmText = prompt(
      '⚠️ CẢNH BÁO: Thao tác này sẽ XÓA SẠCH toàn bộ đề thi, câu hỏi và điểm số học sinh trên hệ thống!\n\nĐể xác nhận, thầy vui lòng gõ chính xác chữ: RESET NAM HOC'
    )

    if (confirmText !== 'RESET NAM HOC') {
      alert('Đã hủy thao tác reset.')
      return
    }

    try {
      const res = await fetch('/api/admin/exams?resetAll=1', { method: 'DELETE' })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Không thể reset hệ thống')

      alert('🎉 Đã reset hệ thống thành công! Toàn bộ dữ liệu cũ đã được làm sạch cho năm học mới.')
      window.location.reload()
    } catch (err: any) {
      alert('Lỗi khi reset hệ thống: ' + err.message)
    }
  }

  if (loading)
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-indigo-50 via-purple-50 to-pink-50">
        <Loader2 className="w-10 h-10 animate-spin text-indigo-600" />
      </div>
    )

  const editActiveSum = Number(
    (
      (editPartCounts.p1 > 0 ? Number(editPart1Score) || 0 : 0) +
      (editPartCounts.p2 > 0 ? Number(editPart2Score) || 0 : 0) +
      (editPartCounts.p3 > 0 ? Number(editPart3Score) || 0 : 0)
    ).toFixed(2)
  )

  const avgScore =
    submissions.length > 0
      ? (submissions.reduce((sum, s) => sum + (Number(s.score) || 0), 0) / submissions.length).toFixed(2)
      : '---'

  return (
    <div className="min-h-screen bg-gradient-to-br from-sky-50 via-indigo-50/70 to-amber-50/70 bg-study-dots flex flex-col justify-between relative overflow-hidden">
      <div className="absolute -top-20 left-1/4 w-96 h-96 bg-sky-200/40 rounded-full blur-3xl pointer-events-none"></div>
      <div className="absolute top-1/3 right-10 w-96 h-96 bg-violet-200/30 rounded-full blur-3xl pointer-events-none"></div>
      <div className="absolute bottom-10 left-10 w-80 h-80 bg-amber-200/30 rounded-full blur-3xl pointer-events-none"></div>

      <div className="p-4 sm:p-6 md:p-8 max-w-6xl mx-auto w-full relative z-10">
        {/* THANH HEADER GỌN GÀNG 1 HÀNG */}
        <div className="bg-white/95 backdrop-blur-xl p-5 md:p-6 rounded-[2rem] shadow-lg shadow-indigo-100/50 border-2 border-white mb-6 flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4">
          <div className="flex items-center space-x-3.5 shrink-0">
            <div className="w-13 h-13 bg-gradient-to-tr from-sky-500 to-indigo-600 rounded-2xl flex items-center justify-center shadow-md shadow-indigo-200">
              <GraduationCap className="text-white w-7 h-7" />
            </div>
            <div>
              <h1 className="text-xl md:text-2xl font-black text-slate-800 tracking-tight flex items-center gap-1.5 whitespace-nowrap">
                <span>LỚP HỌC THĂNG TIẾN</span>
                <Sparkles className="w-5 h-5 text-amber-500 animate-pulse flex-shrink-0" />
              </h1>
              <p className="text-indigo-600 font-extrabold text-xs mt-0.5 flex items-center">
                <ShieldCheck className="w-4 h-4 mr-1 text-sky-500" />
                {userRole === 'ADMIN' ? 'Quản trị viên: ADMIN Tối Cao' : `Giáo viên: ${teacherUsername}`}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/admin/upload"
              className="bg-gradient-to-r from-sky-500 to-indigo-600 hover:from-sky-600 hover:to-indigo-700 text-white text-xs font-black px-4 py-2.5 rounded-2xl border-b-4 border-indigo-700 active:border-b-0 active:translate-y-0.5 shadow-md shadow-indigo-200/70 transition flex items-center gap-1.5"
            >
              <Upload className="w-4 h-4" /> <span>Tải Đề Lên</span>
            </Link>

            {userRole === 'ADMIN' && (
              <Link
                href="/admin/teachers"
                className="bg-gradient-to-r from-violet-500 to-purple-600 hover:from-violet-600 hover:to-purple-700 text-white text-xs font-black px-4 py-2.5 rounded-2xl border-b-4 border-purple-700 active:border-b-0 active:translate-y-0.5 shadow-md shadow-purple-200/70 transition flex items-center gap-1.5"
              >
                <ShieldPlus className="w-4 h-4" /> <span>Giáo Viên</span>
              </Link>
            )}

            <Link
              href="/"
              className="bg-sky-50 hover:bg-sky-100 text-sky-700 border border-sky-200 text-xs font-extrabold px-3.5 py-2.5 rounded-2xl transition flex items-center gap-1.5"
            >
              <Home className="w-4 h-4" /> <span>Trang Chủ</span>
            </Link>

            {userRole === 'ADMIN' && (
              <button
                onClick={handleResetNewSchoolYear}
                className="bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200 text-xs font-extrabold px-3.5 py-2.5 rounded-2xl transition flex items-center gap-1.5"
              >
                <RefreshCw className="w-3.5 h-3.5" /> <span>Reset Năm Học</span>
              </button>
            )}

            <button
              onClick={async () => {
                await fetch('/api/admin/auth', { method: 'DELETE' })
                localStorage.removeItem('user_role')
                localStorage.removeItem('user_name')
                localStorage.removeItem('teacher_username')
                router.push('/admin/login')
              }}
              className="bg-slate-800 hover:bg-slate-900 text-white text-xs font-extrabold px-3.5 py-2.5 rounded-2xl transition active:scale-95"
            >
              🚪 Đăng Xuất
            </button>
          </div>
        </div>

        {/* 3 THẺ THỐNG KÊ NHANH + CHUYỂN TAB */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
          <div className="bg-white/95 rounded-3xl p-4 border-2 border-white shadow-sm flex items-center gap-3.5">
            <div className="w-12 h-12 rounded-2xl bg-sky-100 text-sky-600 flex items-center justify-center text-xl">
              📚
            </div>
            <div>
              <div className="text-xs font-bold text-slate-400">Tổng số đề thi</div>
              <div className="text-2xl font-black text-slate-800 leading-tight">{exams.length} đề</div>
            </div>
          </div>
          <div className="bg-white/95 rounded-3xl p-4 border-2 border-white shadow-sm flex items-center gap-3.5">
            <div className="w-12 h-12 rounded-2xl bg-emerald-100 text-emerald-600 flex items-center justify-center text-xl">
              📝
            </div>
            <div>
              <div className="text-xs font-bold text-slate-400">Tổng lượt nộp bài</div>
              <div className="text-2xl font-black text-slate-800 leading-tight">{submissions.length} lượt</div>
            </div>
          </div>
          <div className="bg-white/95 rounded-3xl p-4 border-2 border-white shadow-sm flex items-center gap-3.5">
            <div className="w-12 h-12 rounded-2xl bg-amber-100 text-amber-600 flex items-center justify-center text-xl">
              🌟
            </div>
            <div>
              <div className="text-xs font-bold text-slate-400">Điểm trung bình</div>
              <div className="text-2xl font-black text-slate-800 leading-tight">
                {avgScore}
                {avgScore !== '---' && <span className="text-sm font-bold text-slate-400"> /10</span>}
              </div>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between mb-5">
          <div className="inline-flex bg-white/90 p-1.5 rounded-2xl border-2 border-indigo-100 shadow-xs">
            <button
              onClick={() => setActiveTab('exams')}
              className={`px-5 py-2.5 rounded-xl text-xs font-black transition-all ${
                activeTab === 'exams'
                  ? 'bg-gradient-to-r from-sky-500 to-indigo-600 text-white shadow-sm'
                  : 'text-slate-600 hover:text-indigo-700'
              }`}
            >
              📚 Danh Sách Đề ({exams.length})
            </button>
            <button
              onClick={() => setActiveTab('submissions')}
              className={`px-5 py-2.5 rounded-xl text-xs font-black transition-all ${
                activeTab === 'submissions'
                  ? 'bg-gradient-to-r from-sky-500 to-indigo-600 text-white shadow-sm'
                  : 'text-slate-600 hover:text-indigo-700'
              }`}
            >
              📊 Bảng Điểm ({submissions.length})
            </button>
          </div>
        </div>

        {/* TAB 1: DANH SÁCH ĐỀ THI */}
        {activeTab === 'exams' && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {exams.map((exam) => {
              const canDelete = userRole === 'ADMIN'
              const isShuffleOn = Boolean(
                exam.config?.shuffleQuestions || exam.config?.shuffleOptions || exam.config?.shuffle
              )

              return (
                <div
                  key={exam.id}
                  className="bg-white/90 backdrop-blur-md p-6 rounded-3xl shadow-lg shadow-indigo-100/40 border border-white hover:shadow-xl transition-all flex flex-col justify-between"
                >
                  <div>
                    <div className="flex justify-between items-start gap-2 mb-3">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="bg-indigo-50 text-indigo-700 text-xs font-bold px-3 py-1 rounded-full border border-indigo-100">
                          ⏱️ {exam.config?.timeLimit || 40} phút
                        </span>
                        {isShuffleOn && (
                          <span className="bg-emerald-50 text-emerald-700 text-xs font-bold px-3 py-1 rounded-full border border-emerald-100 flex items-center">
                            <Shuffle className="w-3 h-3 mr-1" /> Đảo đề
                          </span>
                        )}
                        {exam.exam_password && (
                          <span className="bg-amber-50 text-amber-700 text-xs font-bold px-3 py-1 rounded-full border border-amber-100 flex items-center">
                            <Lock className="w-3 h-3 mr-1" /> Mật khẩu
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5 flex-shrink-0">
                        <button
                          onClick={() => openEditModal(exam)}
                          className="text-indigo-600 hover:text-indigo-800 bg-indigo-50 hover:bg-indigo-100 p-2 rounded-xl transition"
                          title="Cài đặt đảo đề, thang điểm, mật khẩu"
                        >
                          <Settings size={17} />
                        </button>
                        {canDelete ? (
                          <button
                            onClick={() => handleDeleteExam(exam.id)}
                            className="text-slate-300 hover:text-rose-500 bg-slate-50 hover:bg-rose-50 p-2 rounded-xl transition"
                            title="Xóa đề"
                          >
                            <Trash2 size={17} />
                          </button>
                        ) : null}
                      </div>
                    </div>
                    <h3 className="text-lg font-black text-slate-800 mb-2">{exam.title}</h3>
                    <p className="text-xs text-slate-400 flex items-center mb-6 font-medium">
                      <Calendar className="w-3.5 h-3.5 mr-1 text-indigo-400" /> Ngày tạo:{' '}
                      {exam.created_at ? new Date(exam.created_at).toLocaleDateString('vi-VN') : '---'}{' '}
                      {exam.created_by && `• Tạo bởi: ${exam.created_by}`}
                    </p>
                  </div>

                  <div className="pt-4 border-t border-slate-100 flex items-center justify-between gap-2">
                    <button
                      onClick={() => openEditModal(exam)}
                      className="text-xs font-bold text-indigo-600 bg-indigo-50 hover:bg-indigo-100 px-3.5 py-2.5 rounded-xl transition flex items-center"
                    >
                      <Settings className="w-3.5 h-3.5 mr-1.5" /> Cài đặt nhanh
                    </button>
                    <button
                      onClick={() => handleCopyLink(exam.id)}
                      className="bg-gradient-to-r from-orange-500 to-amber-500 hover:from-orange-600 hover:to-amber-600 text-white text-xs font-bold px-4 py-2.5 rounded-xl transition flex items-center shadow-md shadow-orange-200 active:scale-95"
                    >
                      {copiedId === exam.id ? (
                        <>
                          <Check className="w-4 h-4 mr-1.5" /> Đã chép link
                        </>
                      ) : (
                        <>
                          <Copy className="w-4 h-4 mr-1.5" /> Copy Link Gửi HS
                        </>
                      )}
                    </button>
                  </div>
                </div>
              )
            })}
            {exams.length === 0 && (
              <div className="col-span-2 text-center py-20 bg-white/80 backdrop-blur-md rounded-3xl border border-dashed border-slate-300 text-slate-400 font-medium shadow-sm">
                🌸 Chưa có đề thi nào được tạo. Thầy hãy vào trang Upload để tải đề lên nhé!
              </div>
            )}
          </div>
        )}

        {/* TAB 2: KẾT QUẢ HỌC SINH NỘP BÀI */}
        {activeTab === 'submissions' && (
          <div className="bg-white/90 backdrop-blur-md rounded-3xl shadow-xl shadow-indigo-100/40 border border-white overflow-hidden">
            <div className="p-5 md:p-6 border-b border-slate-100 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 bg-indigo-50/50">
              <div className="flex flex-wrap items-center gap-3">
                <span className="text-xs font-black text-indigo-900 uppercase tracking-wider">
                  📊 Hiển thị: {filteredSubmissions.length} lượt nộp
                </span>
                {exams.length > 0 && (
                  <select
                    value={filterExamId}
                    onChange={(e) => setFilterExamId(e.target.value)}
                    className="p-2 bg-white border border-indigo-200 rounded-xl text-xs font-bold text-slate-700 outline-none max-w-[260px]"
                  >
                    <option value="ALL">Tất cả đề thi</option>
                    {exams.map((ex) => (
                      <option key={ex.id} value={ex.id}>
                        {ex.title}
                      </option>
                    ))}
                  </select>
                )}
              </div>
              <button
                onClick={exportToCSV}
                className="bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white text-xs font-bold px-5 py-2.5 rounded-xl transition shadow-md shadow-emerald-200 flex items-center active:scale-95"
              >
                📊 Xuất File Excel / CSV
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50/80 border-b border-slate-200 text-xs font-black text-slate-500 uppercase tracking-wider">
                    <th className="p-4 pl-6">Học Sinh</th>
                    <th className="p-4">Tên Đề Thi</th>
                    <th className="p-4 text-center">Điểm Số</th>
                    <th className="p-4 pr-6">Thời Gian Nộp</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {filteredSubmissions.map((sub) => {
                    const matchedExam = exams.find((e) => e.id === sub.exam_id)
                    const displayTitle = matchedExam?.title || 'Đề kiểm tra KHTN'

                    return (
                      <tr key={sub.id} className="hover:bg-indigo-50/30 transition">
                        <td className="p-4 pl-6 font-bold text-slate-800 flex items-center">
                          <Users className="w-4 h-4 mr-2 text-indigo-500" /> {sub.student_name}
                        </td>
                        <td className="p-4 text-slate-600 font-medium">{displayTitle}</td>
                        <td className="p-4 text-center">
                          <span
                            className={`inline-block px-3 py-1 rounded-full font-black text-xs ${
                              sub.score >= 8
                                ? 'bg-emerald-100 text-emerald-700'
                                : sub.score >= 5
                                  ? 'bg-indigo-100 text-indigo-700'
                                  : 'bg-rose-100 text-rose-700'
                            }`}
                          >
                            {sub.score} / 10
                          </span>
                        </td>
                        <td className="p-4 pr-6 text-slate-400 text-xs font-medium">
                          {sub.created_at ? new Date(sub.created_at).toLocaleString('vi-VN') : '---'}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
            {filteredSubmissions.length === 0 && (
              <div className="text-center py-20 text-slate-400 font-medium">
                🌸 Chưa có học sinh nào nộp bài.
              </div>
            )}
          </div>
        )}
      </div>

      {/* MODAL CÀI ĐẶT NHANH ĐỀ THI */}
      {editingExam && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4 z-50 overflow-y-auto">
          <div className="bg-white rounded-3xl p-6 md:p-8 w-full max-w-2xl shadow-2xl border border-slate-100 my-8 max-h-[90vh] overflow-y-auto">
            <div className="flex justify-between items-center pb-4 mb-5 border-b border-slate-100">
              <h3 className="text-base font-black text-slate-800 flex items-center">
                <Settings className="w-5 h-5 mr-2 text-indigo-600" /> Cài Đặt Nhanh Đề Thi
              </h3>
              <button
                onClick={() => setEditingExam(null)}
                className="p-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-500 transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveEditExam} className="space-y-5">
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1.5">Tên đề thi</label>
                <input
                  type="text"
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  required
                  className="w-full p-3 rounded-xl border border-slate-200 focus:border-indigo-500 text-sm font-semibold text-slate-800 outline-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1.5">⏱️ Thời gian làm bài (phút)</label>
                  <input
                    type="number"
                    min="1"
                    value={editTimeLimit}
                    onChange={(e) => setEditTimeLimit(Number(e.target.value))}
                    className="w-full p-3 rounded-xl border border-slate-200 text-sm font-bold text-slate-800 outline-none focus:border-indigo-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1.5">🔒 Mật khẩu bảo vệ (để trống = tắt)</label>
                  <input
                    type="text"
                    value={editPassword}
                    onChange={(e) => setEditPassword(e.target.value)}
                    placeholder="Không đặt mật khẩu"
                    className="w-full p-3 rounded-xl border border-slate-200 text-sm font-semibold text-slate-800 outline-none focus:border-indigo-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1.5">⏳ Giờ mở đề</label>
                  <input
                    type="datetime-local"
                    value={editOpenTime}
                    onChange={(e) => setEditOpenTime(e.target.value)}
                    className="w-full p-3 rounded-xl border border-slate-200 text-xs font-medium text-slate-800 outline-none focus:border-indigo-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1.5">🔒 Giờ đóng đề</label>
                  <input
                    type="datetime-local"
                    value={editCloseTime}
                    onChange={(e) => setEditCloseTime(e.target.value)}
                    className="w-full p-3 rounded-xl border border-slate-200 text-xs font-medium text-slate-800 outline-none focus:border-indigo-500"
                  />
                </div>
              </div>

              {/* Đảo đề */}
              <div className="bg-indigo-50/60 p-4 rounded-2xl border border-indigo-100 space-y-2.5">
                <div className="text-xs font-black text-indigo-800 uppercase flex items-center">
                  <Shuffle className="w-4 h-4 mr-1.5" /> Đảo câu hỏi & Đáp án (3 phần)
                </div>
                <label className="flex items-center gap-3 p-2.5 bg-white rounded-xl border border-indigo-100 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editShuffleQuestions}
                    onChange={(e) => setEditShuffleQuestions(e.target.checked)}
                    className="w-4 h-4 accent-indigo-600"
                  />
                  <span className="text-xs font-bold text-slate-800">Đảo thứ tự câu hỏi trong từng phần</span>
                </label>
                <label className="flex items-center gap-3 p-2.5 bg-white rounded-xl border border-indigo-100 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editShuffleOptions}
                    onChange={(e) => setEditShuffleOptions(e.target.checked)}
                    className="w-4 h-4 accent-indigo-600"
                  />
                  <span className="text-xs font-bold text-slate-800">
                    Đảo đáp án A/B/C/D, ý Đúng/Sai & từ khóa kéo thả
                  </span>
                </label>
              </div>

              {/* Thang điểm */}
              <div className="bg-emerald-50/60 p-4 rounded-2xl border border-emerald-100 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-black text-emerald-800 uppercase flex items-center">
                    <Calculator className="w-4 h-4 mr-1.5" /> Thang điểm 10
                    {loadingCounts && <Loader2 className="w-3.5 h-3.5 ml-2 animate-spin" />}
                  </span>
                  {editScoringMode === 'by_part' && (
                    <button
                      type="button"
                      onClick={() => {
                        const s = suggestPartScores(editPartCounts.p1, editPartCounts.p2, editPartCounts.p3)
                        setEditPart1Score(s.part1)
                        setEditPart2Score(s.part2)
                        setEditPart3Score(s.part3)
                      }}
                      className="text-[11px] font-bold text-emerald-700 bg-white px-2.5 py-1 rounded-lg border border-emerald-200 hover:bg-emerald-100"
                    >
                      Tự cân bằng 10đ
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setEditScoringMode('equal')}
                    className={`p-2 rounded-xl text-xs font-bold border ${
                      editScoringMode === 'equal'
                        ? 'bg-emerald-600 text-white border-emerald-600'
                        : 'bg-white text-slate-600 border-slate-200'
                    }`}
                  >
                    Chia đều mọi câu
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditScoringMode('by_part')}
                    className={`p-2 rounded-xl text-xs font-bold border ${
                      editScoringMode === 'by_part'
                        ? 'bg-emerald-600 text-white border-emerald-600'
                        : 'bg-white text-slate-600 border-slate-200'
                    }`}
                  >
                    Tùy chỉnh từng phần
                  </button>
                </div>

                {editScoringMode === 'by_part' && (
                  <div className="space-y-2">
                    <div className="grid grid-cols-3 gap-2">
                      <div className="bg-white p-2.5 rounded-xl border border-emerald-100">
                        <label className="block text-[10px] font-bold text-slate-500 mb-1">
                          Phần I ({editPartCounts.p1} câu)
                        </label>
                        <input
                          type="number"
                          step="0.25"
                          min="0"
                          max="10"
                          disabled={editPartCounts.p1 === 0}
                          value={editPartCounts.p1 === 0 ? 0 : editPart1Score}
                          onChange={(e) => setEditPart1Score(Number(e.target.value))}
                          className="w-full p-1.5 border border-slate-200 rounded-lg text-xs font-bold text-slate-800 disabled:bg-slate-100"
                        />
                      </div>
                      <div className="bg-white p-2.5 rounded-xl border border-emerald-100">
                        <label className="block text-[10px] font-bold text-slate-500 mb-1">
                          Phần II ({editPartCounts.p2} câu)
                        </label>
                        <input
                          type="number"
                          step="0.25"
                          min="0"
                          max="10"
                          disabled={editPartCounts.p2 === 0}
                          value={editPartCounts.p2 === 0 ? 0 : editPart2Score}
                          onChange={(e) => setEditPart2Score(Number(e.target.value))}
                          className="w-full p-1.5 border border-slate-200 rounded-lg text-xs font-bold text-slate-800 disabled:bg-slate-100"
                        />
                      </div>
                      <div className="bg-white p-2.5 rounded-xl border border-emerald-100">
                        <label className="block text-[10px] font-bold text-slate-500 mb-1">
                          Phần III ({editPartCounts.p3} câu)
                        </label>
                        <input
                          type="number"
                          step="0.25"
                          min="0"
                          max="10"
                          disabled={editPartCounts.p3 === 0}
                          value={editPartCounts.p3 === 0 ? 0 : editPart3Score}
                          onChange={(e) => setEditPart3Score(Number(e.target.value))}
                          className="w-full p-1.5 border border-slate-200 rounded-lg text-xs font-bold text-slate-800 disabled:bg-slate-100"
                        />
                      </div>
                    </div>
                    <div
                      className={`text-[11px] font-bold px-3 py-1.5 rounded-lg ${
                        editActiveSum === 10 ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      {editActiveSum === 10
                        ? '✅ Tổng điểm 3 phần: đúng 10 / 10 điểm.'
                        : `⚠️ Tổng hiện tại: ${editActiveSum} điểm (khi chấm sẽ tự quy đổi theo tỷ lệ về thang 10).`}
                    </div>
                  </div>
                )}

                <label className="flex items-center gap-2.5 p-2.5 bg-white rounded-xl border border-emerald-100 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editPart2Partial}
                    onChange={(e) => setEditPart2Partial(e.target.checked)}
                    className="w-4 h-4 accent-emerald-600"
                  />
                  <span className="text-[11px] font-semibold text-slate-700">
                    Chấm điểm thành phần Phần II Đúng/Sai (1 ý = 10%, 2 ý = 25%, 3 ý = 50%, 4 ý = 100%)
                  </span>
                </label>
              </div>

              <div className="flex space-x-3 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingExam(null)}
                  disabled={isSavingEdit}
                  className="flex-1 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold py-3 rounded-xl text-sm transition"
                >
                  Hủy bỏ
                </button>
                <button
                  type="submit"
                  disabled={isSavingEdit}
                  className="flex-1 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white font-bold py-3 rounded-xl text-sm shadow-md flex items-center justify-center transition disabled:opacity-60"
                >
                  {isSavingEdit ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <>
                      <Save className="w-4 h-4 mr-1.5" /> Lưu thay đổi
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <footer className="text-center py-6 text-xs text-slate-500 border-t border-white/60 bg-white/70 backdrop-blur-md mt-12 font-medium">
        Hệ thống học tập thông minh • Phát triển bởi <strong className="text-indigo-600">Thầy Trần Văn Liệu</strong> •{' '}
        <span className="text-blue-600 font-bold">Lớp Học Thêm Thăng Tiến</span>
      </footer>
    </div>
  )
}
