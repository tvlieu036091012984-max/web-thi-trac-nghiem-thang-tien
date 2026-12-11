'use client'

import { useState, useEffect, useRef, Suspense } from 'react'
import { useParams } from 'next/navigation'
import Link from 'next/link'
import {
  Clock,
  AlertTriangle,
  Send,
  Loader2,
  User,
  Sparkles,
  BookOpen,
  Award,
  Lock,
  RotateCcw,
  CheckCircle2,
  LayoutGrid,
  Home,
  X,
} from 'lucide-react'
import { DndContext, useDraggable, useDroppable, MouseSensor, TouchSensor, useSensor, useSensors } from '@dnd-kit/core'
import {
  ExamRecord,
  QuestionRecord,
  PreparedQuestion,
  ShuffledSingleOption,
  ShuffledTrueFalseOption,
  ScoreResult,
  prepareExamQuestions,
  countAnsweredQuestions,
  stripQuestionNumberPrefix,
  stripSubOptionPrefix,
  buildDropItems,
} from '@/utils/examUtils'

interface ExamOrderMap {
  questionIds: string[]
  optionOrders: Record<string, number[]>
  dragWordOrders: Record<string, string[]>
  dropItemOrders: Record<string, string[]>
}

interface ExamDraft {
  studentName: string
  passwordUsed?: string
  answers: Record<string, any>
  endTime: number
  orderMap: ExamOrderMap
}

interface WindowStatus {
  isOpen: boolean
  status: 'normal' | 'not_opened' | 'closed'
  timeIso?: string
}

type ReviewKeyMap = Record<string, { correct_answer?: any; tfCorrects?: boolean[] }>

function isSingleQuestionDone(q: QuestionRecord, answers: Record<string, any>): boolean {
  if (q.type === 'single') {
    return answers[q.id] !== undefined && answers[q.id] !== null
  }
  if (q.type === 'true_false') {
    const opts = Array.isArray(q.options) ? q.options : []
    return (
      opts.length > 0 &&
      opts.every((_: any, idx: number) => answers[`${q.id}_${idx}`] === true || answers[`${q.id}_${idx}`] === false)
    )
  }
  const dropzones = Array.isArray(q.dropzones) ? q.dropzones : []
  return dropzones.length > 0 && dropzones.every((dz) => Boolean(answers[`${q.id}_${dz}`]))
}

function extractOrderMap(prepared: PreparedQuestion[]): ExamOrderMap {
  const questionIds = prepared.map((q) => q.id)
  const optionOrders: Record<string, number[]> = {}
  const dragWordOrders: Record<string, string[]> = {}
  const dropItemOrders: Record<string, string[]> = {}

  prepared.forEach((q) => {
    if (q.type === 'single' || q.type === 'true_false') {
      optionOrders[q.id] = (q.displayOptions || []).map((opt) => opt.origIdx)
    } else if (q.type === 'drag_drop') {
      dragWordOrders[q.id] = q.displayDragWords || []
      dropItemOrders[q.id] = (q.displayDropItems || []).map((item) => item.dz)
    }
  })

  return { questionIds, optionOrders, dragWordOrders, dropItemOrders }
}

function rebuildFromOrderMap(rawQuestions: QuestionRecord[], orderMap: ExamOrderMap): PreparedQuestion[] | null {
  const byId = new Map(rawQuestions.map((q) => [q.id, q]))
  if (orderMap.questionIds.length !== rawQuestions.length) return null

  const rebuilt: PreparedQuestion[] = []
  for (const id of orderMap.questionIds) {
    const q = byId.get(id)
    if (!q) return null

    if (q.type === 'single') {
      const opts = Array.isArray(q.options) ? q.options : []
      const order = orderMap.optionOrders[id]
      const displayOptions: ShuffledSingleOption[] =
        order && order.length === opts.length
          ? order.map((origIdx) => ({ origIdx, text: opts[origIdx] }))
          : opts.map((text, origIdx) => ({ origIdx, text }))
      rebuilt.push({ ...q, displayOptions })
    } else if (q.type === 'true_false') {
      const opts = Array.isArray(q.options) ? q.options : []
      const order = orderMap.optionOrders[id]
      const displayOptions: ShuffledTrueFalseOption[] =
        order && order.length === opts.length
          ? order.map((origIdx) => ({
              origIdx,
              text: opts[origIdx]?.text ?? '',
              correct: false,
            }))
          : opts.map((opt, origIdx) => ({ origIdx, text: opt.text, correct: false }))
      rebuilt.push({ ...q, displayOptions })
    } else {
      const baseItems = buildDropItems(q)
      const itemMap = new Map(baseItems.map((i) => [i.dz, i]))
      const dzOrder = orderMap.dropItemOrders[id]
      const displayDropItems =
        dzOrder && dzOrder.length === baseItems.length
          ? dzOrder.map((dz) => itemMap.get(dz)!).filter(Boolean)
          : baseItems
      const displayDragWords = orderMap.dragWordOrders[id] || (Array.isArray(q.options) ? [...q.options] : [])
      rebuilt.push({ ...q, displayDragWords, displayDropItems })
    }
  }

  return rebuilt
}

// --- COMPONENT HỖ TRỢ KÉO THẢ ---
const DraggableWord = ({ id, text, questionId }: { id: string; text: string; questionId: string }) => {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
    id,
    data: { word: text, questionId },
  })
  const style = transform ? { transform: `translate3d(${transform.x}px, ${transform.y}px, 0)` } : undefined
  return (
    <button
      ref={setNodeRef}
      {...listeners}
      {...attributes}
      style={style}
      className={`px-4 py-2.5 text-sm font-extrabold rounded-2xl shadow-sm border-2 border-b-4 active:translate-y-0.5 transition-all touch-none ${
        isDragging
          ? 'bg-orange-500 text-white border-orange-600 z-50 shadow-xl scale-105'
          : 'bg-white border-purple-200 border-b-purple-300 text-purple-700 hover:bg-purple-50'
      }`}
    >
      {text}
    </button>
  )
}

const DroppableZone = ({
  id,
  dz,
  questionId,
  filledWord,
  onClear,
}: {
  id: string
  dz: string
  questionId: string
  filledWord?: string
  onClear?: () => void
}) => {
  const { isOver, setNodeRef } = useDroppable({
    id,
    data: { dz, questionId },
  })
  return (
    <span
      ref={setNodeRef}
      onClick={() => {
        if (filledWord && onClear) onClear()
      }}
      title={filledWord ? 'Bấm vào để gỡ từ này ra' : undefined}
      style={{
        display: 'inline-block',
        verticalAlign: 'middle',
        minWidth: '150px',
        minHeight: '42px',
        touchAction: 'none',
        textAlign: 'center',
      }}
      className={`my-1 mx-1.5 px-3.5 py-2 border-2 border-dashed rounded-2xl text-sm font-extrabold transition-all align-middle ${
        isOver
          ? 'bg-purple-200 border-purple-500 scale-105 shadow-md'
          : filledWord
            ? 'bg-gradient-to-r from-violet-500 to-purple-600 text-white border-purple-600 shadow-sm cursor-pointer hover:opacity-90'
            : 'bg-white border-purple-200 text-slate-400'
      }`}
    >
      {filledWord || '🎯 Thả từ vào đây'}
    </span>
  )
}

function ExamContent() {
  const params = useParams()
  const examId = params.id as string
  const draftStorageKey = `exam_draft_${examId}`

  const [examData, setExamData] = useState<ExamRecord | null>(null)
  const [hasPassword, setHasPassword] = useState(false)
  const [questionCount, setQuestionCount] = useState(0)
  const [windowStatus, setWindowStatus] = useState<WindowStatus>({ isOpen: true, status: 'normal' })

  const [rawQuestions, setRawQuestions] = useState<QuestionRecord[]>([])
  const [questions, setQuestions] = useState<PreparedQuestion[]>([])
  const [loading, setLoading] = useState(true)
  const [isStarting, setIsStarting] = useState(false)
  const [error, setError] = useState('')

  const [step, setStep] = useState<'start' | 'testing' | 'confirm' | 'result'>('start')
  const [studentName, setStudentName] = useState('')
  const [inputPassword, setInputPassword] = useState('')
  const [endTime, setEndTime] = useState<number | null>(null)
  const [timeLeft, setTimeLeft] = useState(0)
  const [answers, setAnswers] = useState<Record<string, any>>({})
  const [score, setScore] = useState(0)
  const [scoreResult, setScoreResult] = useState<ScoreResult | null>(null)
  const [reviewKey, setReviewKey] = useState<ReviewKeyMap | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isReviewing, setIsReviewing] = useState(false)
  const [restoredNotice, setRestoredNotice] = useState(false)
  const [showMobileNav, setShowMobileNav] = useState(false)

  const hasAutoSubmittedRef = useRef(false)
  const submitFnRef = useRef<() => Promise<void>>(async () => {})

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 5 } })
  )

  useEffect(() => {
    const fetchExamMeta = async () => {
      try {
        const res = await fetch(`/api/exam/${encodeURIComponent(examId)}`)
        const json = await res.json()
        if (!res.ok) throw new Error(json.error || 'Không tìm thấy đề thi hoặc mã đề sai!')

        const typedExam = json.exam as ExamRecord
        setExamData(typedExam)
        setHasPassword(Boolean(json.hasPassword))
        setQuestionCount(Number(json.questionCount) || 0)
        setWindowStatus(json.windowStatus || { isOpen: true, status: 'normal' })
        setTimeLeft((typedExam.config?.timeLimit || 40) * 60)

        try {
          const savedRaw = sessionStorage.getItem(draftStorageKey)
          if (savedRaw) {
            const draft: ExamDraft = JSON.parse(savedRaw)
            const remainingSec = Math.max(0, Math.ceil((draft.endTime - Date.now()) / 1000))
            if (draft.studentName && draft.orderMap && remainingSec > 0 && json.windowStatus?.isOpen) {
              const startRes = await fetch(`/api/exam/${encodeURIComponent(examId)}/start`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ password: draft.passwordUsed || '' }),
              })
              if (startRes.ok) {
                const startJson = await startRes.json()
                const serverQs = (startJson.questions || []) as QuestionRecord[]
                const rebuilt = rebuildFromOrderMap(serverQs, draft.orderMap)
                if (rebuilt) {
                  setRawQuestions(serverQs)
                  setQuestions(rebuilt)
                  setStudentName(draft.studentName)
                  setInputPassword(draft.passwordUsed || '')
                  setAnswers(draft.answers || {})
                  setEndTime(draft.endTime)
                  setTimeLeft(remainingSec)
                  setStep('testing')
                  setRestoredNotice(true)
                  setTimeout(() => setRestoredNotice(false), 5000)
                }
              }
            } else {
              sessionStorage.removeItem(draftStorageKey)
            }
          }
        } catch {
          sessionStorage.removeItem(draftStorageKey)
        }

        setLoading(false)
      } catch (err: any) {
        setError(err.message)
        setLoading(false)
      }
    }
    if (examId) fetchExamMeta()
  }, [examId, draftStorageKey])

  useEffect(() => {
    if (step !== 'testing' || !endTime || questions.length === 0 || !studentName) return
    try {
      const draft: ExamDraft = {
        studentName,
        passwordUsed: inputPassword,
        answers,
        endTime,
        orderMap: extractOrderMap(questions),
      }
      sessionStorage.setItem(draftStorageKey, JSON.stringify(draft))
    } catch {}
  }, [step, answers, endTime, questions, studentName, inputPassword, draftStorageKey])

  const handleCalculateAndSubmit = async () => {
    if (isSubmitting) return
    setIsSubmitting(true)

    try {
      const res = await fetch(`/api/exam/${encodeURIComponent(examId)}/submit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          studentName: studentName.trim(),
          answers,
        }),
      })

      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Không thể lưu bài làm!')

      setScore(json.score)
      setScoreResult(json.scoreResult || null)
      setReviewKey(json.reviewKey || null)

      try {
        sessionStorage.removeItem(draftStorageKey)
      } catch {}
      setStep('result')
    } catch (err: any) {
      console.error('Lỗi khi nộp bài:', err)
      hasAutoSubmittedRef.current = false
      alert('Lỗi lưu điểm: ' + (err.message || 'Không thể kết nối cơ sở dữ liệu!'))
    } finally {
      setIsSubmitting(false)
    }
  }

  useEffect(() => {
    submitFnRef.current = handleCalculateAndSubmit
  })

  useEffect(() => {
    if (step !== 'testing' || !endTime) return

    const tick = () => {
      const remaining = Math.max(0, Math.ceil((endTime - Date.now()) / 1000))
      setTimeLeft(remaining)
      if (remaining <= 0 && !hasAutoSubmittedRef.current) {
        hasAutoSubmittedRef.current = true
        submitFnRef.current()
      }
    }

    tick()
    const timer = setInterval(tick, 1000)
    return () => clearInterval(timer)
  }, [step, endTime])

  const handleStartExam = async (e?: React.FormEvent) => {
    if (e) e.preventDefault()
    if (!studentName.trim()) {
      alert('Em vui lòng nhập tên trước khi thi nhé!')
      return
    }
    if (hasPassword && !inputPassword.trim()) {
      alert('Em vui lòng nhập mật khẩu đề thi trước khi bắt đầu nhé!')
      return
    }

    setIsStarting(true)
    try {
      const res = await fetch(`/api/exam/${encodeURIComponent(examId)}/start`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: inputPassword.trim() }),
      })
      const json = await res.json()
      if (!res.ok) {
        alert(json.error || 'Không thể bắt đầu bài thi!')
        return
      }

      const serverExam = json.exam as ExamRecord
      const serverQs = (json.questions || []) as QuestionRecord[]
      const freshlyPrepared = prepareExamQuestions(serverQs, serverExam.config)
      const durationSec = (serverExam.config?.timeLimit || 40) * 60
      const targetEnd = Date.now() + durationSec * 1000

      hasAutoSubmittedRef.current = false
      setExamData(serverExam)
      setRawQuestions(serverQs)
      setQuestions(freshlyPrepared)
      setAnswers({})
      setReviewKey(null)
      setEndTime(targetEnd)
      setTimeLeft(durationSec)
      setStep('testing')
    } catch (err: any) {
      alert('Lỗi kết nối máy chủ: ' + (err.message || 'Vui lòng thử lại!'))
    } finally {
      setIsStarting(false)
    }
  }

  const handleRetryExam = () => {
    try {
      sessionStorage.removeItem(draftStorageKey)
    } catch {}
    const freshlyPrepared = prepareExamQuestions(rawQuestions, examData?.config)
    const durationSec = (examData?.config?.timeLimit || 40) * 60
    const targetEnd = Date.now() + durationSec * 1000

    hasAutoSubmittedRef.current = false
    setQuestions(freshlyPrepared)
    setAnswers({})
    setScore(0)
    setScoreResult(null)
    setReviewKey(null)
    setIsReviewing(false)
    setEndTime(targetEnd)
    setTimeLeft(durationSec)
    setStep('testing')
  }

  const scrollToQuestion = (qId: string) => {
    const el = document.getElementById(`question-${qId}`)
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' })
      setShowMobileNav(false)
    }
  }

  const formatTime = (seconds: number) => {
    const m = Math.floor(seconds / 60).toString().padStart(2, '0')
    const s = (seconds % 60).toString().padStart(2, '0')
    return `${m}:${s}`
  }

  if (loading)
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-gradient-to-br from-sky-50 via-indigo-50 to-amber-50 bg-study-dots gap-3">
        <div className="w-16 h-16 bg-white rounded-3xl shadow-lg flex items-center justify-center animate-float-slow">
          <Loader2 className="w-8 h-8 animate-spin text-indigo-500" />
        </div>
        <p className="text-sm font-bold text-indigo-600">Đang mở đề thi...</p>
      </div>
    )

  if (error)
    return (
      <div className="min-h-screen flex items-center justify-center bg-sky-50 bg-study-dots p-4">
        <div className="bg-white p-8 rounded-3xl text-center shadow-xl border-2 border-rose-100 max-w-md w-full">
          <div className="text-4xl mb-3">😢</div>
          <p className="text-rose-600 font-black mb-5">{error}</p>
          <Link
            href="/"
            className="inline-flex items-center bg-indigo-600 text-white font-bold text-sm px-5 py-3 rounded-2xl hover:bg-indigo-700 transition"
          >
            <Home className="w-4 h-4 mr-1.5" /> Quay về trang chủ
          </Link>
        </div>
      </div>
    )

  if (step === 'start') {
    if (!windowStatus.isOpen) {
      const timeStr = windowStatus.timeIso ? new Date(windowStatus.timeIso).toLocaleString('vi-VN') : ''
      return (
        <div className="min-h-screen bg-gradient-to-br from-sky-50 via-indigo-50 to-amber-50 bg-study-dots flex items-center justify-center p-4">
          <div className="bg-white p-8 rounded-[2rem] shadow-xl text-center w-full max-w-md border-2 border-amber-100">
            <div className="w-20 h-20 bg-amber-100 text-amber-600 rounded-3xl flex items-center justify-center mx-auto mb-4 text-4xl shadow-inner">
              {windowStatus.status === 'not_opened' ? '⏳' : '🔒'}
            </div>
            <h1 className="text-xl font-black text-slate-800 mb-2">
              {windowStatus.status === 'not_opened' ? 'Đề thi chưa đến giờ mở!' : 'Đề thi đã đóng!'}
            </h1>
            <p className="text-sm text-slate-500 font-semibold mb-6">
              {windowStatus.status === 'not_opened'
                ? `Hệ thống sẽ mở đề thi vào lúc: ${timeStr}`
                : `Thời gian làm bài đã kết thúc vào lúc: ${timeStr}`}
            </p>
            <div className="bg-sky-50 p-4 rounded-2xl text-xs font-bold text-sky-800 mb-5 border border-sky-100">
              Mọi thắc mắc xin liên hệ Thầy Trần Văn Liệu • Lớp Học Thêm Thăng Tiến.
            </div>
            <Link
              href="/"
              className="inline-flex items-center justify-center w-full bg-slate-100 hover:bg-slate-200 text-slate-700 font-extrabold py-3 rounded-2xl text-sm transition"
            >
              <Home className="w-4 h-4 mr-1.5" /> Quay về trang chủ
            </Link>
          </div>
        </div>
      )
    }

    return (
      <div className="min-h-screen bg-gradient-to-br from-sky-50 via-indigo-50/80 to-amber-50/80 bg-study-dots flex items-center justify-center p-4">
        <div className="bg-white/95 backdrop-blur-md p-6 md:p-8 rounded-[2rem] shadow-2xl shadow-indigo-100/70 w-full max-w-lg border-2 border-white">
          <div className="flex items-center justify-between mb-4">
            <Link
              href="/"
              className="text-xs font-extrabold text-slate-500 hover:text-indigo-600 bg-slate-100 hover:bg-indigo-50 px-3 py-1.5 rounded-xl transition inline-flex items-center"
            >
              ← Trang chủ
            </Link>
            <span className="text-[11px] font-extrabold text-indigo-600 bg-indigo-50 px-3 py-1 rounded-full border border-indigo-100 inline-flex items-center">
              <Sparkles className="w-3.5 h-3.5 mr-1 text-amber-500" /> Lớp Học Thăng Tiến
            </span>
          </div>

          <div className="flex justify-center mb-3">
            <div className="w-16 h-16 bg-gradient-to-tr from-amber-100 to-orange-100 text-orange-500 rounded-3xl flex items-center justify-center shadow-inner animate-float-slow">
              <BookOpen size={34} />
            </div>
          </div>

          <h1 className="text-lg md:text-xl font-black text-center text-slate-800 mb-1 leading-snug">
            {examData?.title}
          </h1>
          <p className="text-xs text-center text-sky-600 font-extrabold mb-5">
            Giáo viên: Thầy Trần Văn Liệu • Chúc em làm bài thật tốt! 🌟
          </p>

          <form onSubmit={handleStartExam} autoComplete="off">
            <div className="bg-sky-50/70 border-2 border-sky-100 p-5 rounded-3xl mb-5 space-y-4">
              <div>
                <label className="block text-xs font-extrabold text-sky-900 mb-1.5">
                  Họ và tên học sinh của thầy:
                </label>
                <div className="relative">
                  <User className="absolute left-3.5 top-3.5 text-sky-400 w-5 h-5" />
                  <input
                    type="text"
                    name="exam_student_fullname"
                    autoComplete="off"
                    placeholder="Nhập họ tên đầy đủ của em..."
                    value={studentName}
                    onChange={(e) => setStudentName(e.target.value)}
                    className="w-full pl-11 p-3.5 rounded-2xl border-2 border-sky-200 focus:border-indigo-400 focus:ring-4 focus:ring-indigo-100 outline-none font-bold text-slate-800 bg-white text-sm"
                  />
                </div>
              </div>

              {hasPassword && (
                <div>
                  <label className="block text-xs font-extrabold text-orange-900 mb-1.5 flex items-center">
                    <Lock className="w-3.5 h-3.5 mr-1 text-orange-500" /> Mật khẩu bảo vệ đề thi:
                  </label>
                  <input
                    type="password"
                    name="exam_access_code"
                    autoComplete="new-password"
                    placeholder="Nhập mật khẩu do Thầy cô cung cấp..."
                    value={inputPassword}
                    onChange={(e) => setInputPassword(e.target.value)}
                    className="w-full p-3.5 rounded-2xl border-2 border-orange-200 focus:border-orange-400 focus:ring-4 focus:ring-orange-100 outline-none font-black text-slate-800 bg-white text-center tracking-widest text-sm"
                  />
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3 mb-5">
              <div className="bg-indigo-50/70 border border-indigo-100 rounded-2xl p-3 text-center">
                <div className="text-[11px] font-bold text-indigo-500">⏱️ Thời gian</div>
                <div className="text-base font-black text-slate-800">{examData?.config?.timeLimit || 40} phút</div>
              </div>
              <div className="bg-emerald-50/70 border border-emerald-100 rounded-2xl p-3 text-center">
                <div className="text-[11px] font-bold text-emerald-600">📝 Tổng số câu</div>
                <div className="text-base font-black text-slate-800">{questionCount} câu</div>
              </div>
            </div>

            <button
              type="submit"
              disabled={isStarting}
              className="w-full bg-gradient-to-r from-orange-400 to-amber-500 hover:from-orange-500 hover:to-amber-600 text-white font-black py-4 rounded-2xl border-b-4 border-orange-600 active:border-b-0 active:translate-y-1 transition-all shadow-lg shadow-orange-200/80 text-base flex items-center justify-center disabled:opacity-70"
            >
              {isStarting ? (
                <>
                  <Loader2 className="w-5 h-5 mr-2 animate-spin" /> Đang mở đề thi...
                </>
              ) : (
                '🚀 Bắt đầu làm bài ngay'
              )}
            </button>
          </form>
        </div>
      </div>
    )
  }

  const part1Questions = questions.filter((q) => q.type === 'single')
  const part2Questions = questions.filter((q) => q.type === 'true_false')
  const part3Questions = questions.filter((q) => q.type === 'drag_drop')
  const answeredCount = countAnsweredQuestions(questions, answers)
  const progressPercent = questions.length > 0 ? Math.round((answeredCount / questions.length) * 100) : 0

  if (step === 'testing')
    return (
      <div className="min-h-screen bg-[#f6f8ff] bg-study-dots pb-24">
        {/* THANH HEADER CỐ ĐỊNH + THANH TIẾN ĐỘ */}
        <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-indigo-100 shadow-sm">
          <div className="max-w-5xl mx-auto px-4 py-3 flex items-center justify-between gap-3">
            <div className="flex items-center space-x-2.5">
              <div
                className={`w-10 h-10 rounded-2xl flex items-center justify-center border-2 ${
                  timeLeft < 300
                    ? 'bg-rose-50 border-rose-200 text-rose-500'
                    : 'bg-sky-50 border-sky-200 text-sky-600'
                }`}
              >
                <Clock className="w-5 h-5" />
              </div>
              <div className="flex flex-col">
                <span className="text-[10px] uppercase font-extrabold text-slate-400 tracking-wider">Còn lại</span>
                <span
                  className={`text-lg font-black leading-none ${
                    timeLeft < 300 ? 'text-rose-500 animate-pulse' : 'text-slate-800'
                  }`}
                >
                  {formatTime(timeLeft)}
                </span>
              </div>
            </div>

            <div className="hidden md:flex flex-col flex-1 max-w-sm mx-4">
              <div className="flex justify-between text-[11px] font-extrabold mb-1">
                <span className="text-slate-500">Tiến độ của {studentName}</span>
                <span className="text-indigo-600">
                  {answeredCount}/{questions.length} câu ({progressPercent}%)
                </span>
              </div>
              <div className="w-full h-3 bg-indigo-100/80 rounded-full overflow-hidden p-0.5">
                <div
                  className="h-full bg-gradient-to-r from-sky-400 via-indigo-500 to-emerald-400 rounded-full transition-all duration-300"
                  style={{ width: `${progressPercent}%` }}
                />
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowMobileNav((v) => !v)}
                className="lg:hidden bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 text-xs font-extrabold px-3 py-2.5 rounded-2xl flex items-center gap-1.5"
              >
                <LayoutGrid className="w-4 h-4" />
                <span>
                  {answeredCount}/{questions.length}
                </span>
              </button>

              <button
                onClick={() => setStep('confirm')}
                disabled={isSubmitting}
                className="bg-gradient-to-r from-orange-400 to-amber-500 hover:from-orange-500 hover:to-amber-600 text-white text-sm font-black px-5 py-2.5 rounded-2xl border-b-4 border-orange-600 active:border-b-0 active:translate-y-0.5 flex items-center shadow-md shadow-orange-200/70 transition-all disabled:opacity-60"
              >
                {isSubmitting ? <Loader2 className="w-4 h-4 mr-1.5 animate-spin" /> : <Send className="w-4 h-4 mr-1.5" />}
                Nộp bài
              </button>
            </div>
          </div>

          {/* Thanh tiến độ mỏng trên điện thoại */}
          <div className="md:hidden w-full h-1.5 bg-indigo-100">
            <div
              className="h-full bg-gradient-to-r from-sky-400 via-indigo-500 to-emerald-400 transition-all duration-300"
              style={{ width: `${progressPercent}%` }}
            />
          </div>
        </header>

        {/* BẢNG ĐIỀU HƯỚNG CÂU HỎI CHO ĐIỆN THOẠI */}
        {showMobileNav && (
          <div className="lg:hidden fixed inset-0 bg-slate-900/50 backdrop-blur-xs z-50 flex items-end sm:items-center justify-center p-4">
            <div className="bg-white rounded-3xl p-5 w-full max-w-md shadow-2xl border-2 border-indigo-100 max-h-[75vh] overflow-y-auto">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-sm font-black text-slate-800 flex items-center gap-2">
                  <LayoutGrid className="w-4 h-4 text-indigo-600" /> Phiếu câu hỏi ({answeredCount}/{questions.length})
                </h3>
                <button
                  onClick={() => setShowMobileNav(false)}
                  className="p-1.5 bg-slate-100 rounded-xl text-slate-500"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="grid grid-cols-6 gap-2">
                {questions.map((q, idx) => {
                  const done = isSingleQuestionDone(q, answers)
                  return (
                    <button
                      key={q.id}
                      onClick={() => scrollToQuestion(q.id)}
                      className={`h-10 rounded-xl text-xs font-black border-2 transition ${
                        done
                          ? 'bg-emerald-500 border-emerald-600 text-white shadow-sm'
                          : 'bg-slate-50 border-slate-200 text-slate-600 hover:border-indigo-300'
                      }`}
                    >
                      {idx + 1}
                    </button>
                  )
                })}
              </div>
            </div>
          </div>
        )}

        {restoredNotice && (
          <div className="max-w-5xl mx-auto px-4 mt-4">
            <div className="bg-emerald-50 border-2 border-emerald-200 text-emerald-800 text-xs font-extrabold px-4 py-3 rounded-2xl flex items-center shadow-sm">
              <RotateCcw className="w-4 h-4 mr-2 text-emerald-600 flex-shrink-0" />
              Đã tự động khôi phục bài làm và thứ tự câu hỏi trước đó của em ({studentName}). Em tiếp tục làm bài nhé!
            </div>
          </div>
        )}

        <main className="max-w-5xl mx-auto p-4 md:p-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* CỘT TRÁI: DANH SÁCH CÂU HỎI */}
          <div className="lg:col-span-8 space-y-6">
            <DndContext
              sensors={sensors}
              onDragEnd={(e) => {
                if (!e.over || !e.active) return
                const activeData = e.active.data.current
                const overData = e.over.data.current
                if (activeData && overData && activeData.questionId === overData.questionId) {
                  setAnswers((prev) => ({ ...prev, [String(e.over!.id)]: activeData.word }))
                }
              }}
            >
              {/* PHẦN I */}
              {part1Questions.length > 0 && (
                <section className="space-y-4">
                  <div className="bg-gradient-to-r from-sky-500 to-indigo-500 text-white px-5 py-3.5 rounded-2xl shadow-md shadow-sky-200/70 flex items-center justify-between">
                    <h2 className="text-xs md:text-sm font-black uppercase tracking-wider flex items-center gap-2">
                      <span>📘</span> Phần I. Trắc nghiệm (1 đáp án đúng)
                    </h2>
                    <span className="text-xs font-extrabold bg-white/20 px-3 py-1 rounded-full">
                      {part1Questions.length} câu
                    </span>
                  </div>

                  {part1Questions.map((q, qIdx) => {
                    const displayOpts = (q.displayOptions || []) as ShuffledSingleOption[]
                    const done = isSingleQuestionDone(q, answers)
                    return (
                      <div
                        key={q.id}
                        id={`question-${q.id}`}
                        className="scroll-mt-24 bg-white rounded-3xl p-5 md:p-6 shadow-md shadow-indigo-100/40 border-2 border-white hover:border-sky-100 transition"
                      >
                        <div className="flex items-center justify-between mb-3">
                          <span className="text-xs font-black px-3 py-1 rounded-xl bg-sky-100 text-sky-700">
                            Câu {qIdx + 1}
                          </span>
                          {done && (
                            <span className="text-[11px] font-extrabold text-emerald-600 bg-emerald-50 px-2.5 py-1 rounded-full flex items-center gap-1 border border-emerald-100">
                              <CheckCircle2 className="w-3.5 h-3.5" /> Đã chọn
                            </span>
                          )}
                        </div>

                        <div
                          className="text-[15px] font-bold text-slate-800 mb-4 leading-relaxed"
                          dangerouslySetInnerHTML={{ __html: stripQuestionNumberPrefix(q.content) }}
                        />

                        <div className="space-y-2.5">
                          {displayOpts.map((opt, displayIdx) => {
                            const isSelected = answers[q.id] === opt.origIdx
                            const label = ['A', 'B', 'C', 'D', 'E', 'F'][displayIdx] || String(displayIdx + 1)
                            return (
                              <button
                                key={`${q.id}_${opt.origIdx}`}
                                onClick={() => setAnswers((prev) => ({ ...prev, [q.id]: opt.origIdx }))}
                                className={`w-full text-left p-3.5 md:p-4 rounded-2xl border-2 border-b-4 flex items-center active:translate-y-0.5 transition-all ${
                                  isSelected
                                    ? 'bg-sky-50 border-sky-400 border-b-sky-500 shadow-sm'
                                    : 'bg-white border-slate-150 border-b-slate-200 hover:bg-sky-50/40 hover:border-sky-200'
                                }`}
                              >
                                <span
                                  className={`w-8 h-8 flex items-center justify-center rounded-xl flex-shrink-0 text-sm font-black mr-3.5 transition-colors ${
                                    isSelected
                                      ? 'bg-sky-500 text-white shadow-sm'
                                      : 'bg-slate-100 text-slate-500'
                                  }`}
                                >
                                  {label}
                                </span>
                                <div
                                  className={`text-[15px] leading-snug ${
                                    isSelected ? 'text-sky-950 font-extrabold' : 'text-slate-700 font-semibold'
                                  }`}
                                  dangerouslySetInnerHTML={{ __html: opt.text }}
                                />
                              </button>
                            )
                          })}
                        </div>
                      </div>
                    )
                  })}
                </section>
              )}

              {/* PHẦN II */}
              {part2Questions.length > 0 && (
                <section className="space-y-4">
                  <div className="bg-gradient-to-r from-orange-400 to-amber-500 text-white px-5 py-3.5 rounded-2xl shadow-md shadow-orange-200/70 flex items-center justify-between">
                    <h2 className="text-xs md:text-sm font-black uppercase tracking-wider flex items-center gap-2">
                      <span>📙</span> Phần II. Câu hỏi Đúng / Sai
                    </h2>
                    <span className="text-xs font-extrabold bg-white/20 px-3 py-1 rounded-full">
                      {part2Questions.length} câu
                    </span>
                  </div>

                  {part2Questions.map((q, qIdx) => {
                    const displayOpts = (q.displayOptions || []) as ShuffledTrueFalseOption[]
                    const done = isSingleQuestionDone(q, answers)
                    const num = part1Questions.length + qIdx + 1
                    return (
                      <div
                        key={q.id}
                        id={`question-${q.id}`}
                        className="scroll-mt-24 bg-white rounded-3xl p-5 md:p-6 shadow-md shadow-orange-100/40 border-2 border-white hover:border-orange-100 transition"
                      >
                        <div className="flex items-center justify-between mb-3">
                          <span className="text-xs font-black px-3 py-1 rounded-xl bg-orange-100 text-orange-700">
                            Câu {num}
                          </span>
                          {done && (
                            <span className="text-[11px] font-extrabold text-emerald-600 bg-emerald-50 px-2.5 py-1 rounded-full flex items-center gap-1 border border-emerald-100">
                              <CheckCircle2 className="w-3.5 h-3.5" /> Đã xong
                            </span>
                          )}
                        </div>

                        <div
                          className="text-[15px] font-bold text-slate-800 mb-4 leading-relaxed"
                          dangerouslySetInnerHTML={{ __html: stripQuestionNumberPrefix(q.content) }}
                        />

                        <div className="space-y-3.5">
                          {displayOpts.map((opt, displayIdx) => {
                            const ansKey = `${q.id}_${opt.origIdx}`
                            const subLabel = ['a', 'b', 'c', 'd', 'e', 'f'][displayIdx] || String(displayIdx + 1)
                            return (
                              <div
                                key={ansKey}
                                className="bg-amber-50/40 p-4 rounded-2xl border-2 border-amber-100/80"
                              >
                                <div className="text-[14px] font-semibold text-slate-800 mb-3 leading-relaxed">
                                  <span className="font-black text-orange-600 mr-1.5">{subLabel})</span>
                                  <span dangerouslySetInnerHTML={{ __html: stripSubOptionPrefix(opt.text) }} />
                                </div>
                                <div className="flex space-x-3">
                                  <button
                                    onClick={() => setAnswers((prev) => ({ ...prev, [ansKey]: true }))}
                                    className={`flex-1 py-2.5 rounded-xl font-black text-sm border-2 border-b-4 active:translate-y-0.5 transition-all ${
                                      answers[ansKey] === true
                                        ? 'bg-emerald-500 border-emerald-600 text-white shadow-sm'
                                        : 'bg-white border-slate-200 text-slate-600 hover:bg-emerald-50 hover:border-emerald-200'
                                    }`}
                                  >
                                    ✓ Đúng
                                  </button>
                                  <button
                                    onClick={() => setAnswers((prev) => ({ ...prev, [ansKey]: false }))}
                                    className={`flex-1 py-2.5 rounded-xl font-black text-sm border-2 border-b-4 active:translate-y-0.5 transition-all ${
                                      answers[ansKey] === false
                                        ? 'bg-rose-500 border-rose-600 text-white shadow-sm'
                                        : 'bg-white border-slate-200 text-slate-600 hover:bg-rose-50 hover:border-rose-200'
                                    }`}
                                  >
                                    ✕ Sai
                                  </button>
                                </div>
                              </div>
                            )
                          })}
                        </div>
                      </div>
                    )
                  })}
                </section>
              )}

              {/* PHẦN III */}
              {part3Questions.length > 0 && (
                <section className="space-y-4">
                  <div className="bg-gradient-to-r from-violet-500 to-purple-600 text-white px-5 py-3.5 rounded-2xl shadow-md shadow-purple-200/70 flex items-center justify-between">
                    <h2 className="text-xs md:text-sm font-black uppercase tracking-wider flex items-center gap-2">
                      <span>🧩</span> Phần III. Kéo thả từ khóa
                    </h2>
                    <span className="text-[11px] font-extrabold bg-white/20 px-3 py-1 rounded-full">
                      Chạm & Giữ • {part3Questions.length} câu
                    </span>
                  </div>

                  {part3Questions.map((q, qIdx) => {
                    const dropItems = q.displayDropItems || buildDropItems(q)
                    const dragWords = q.displayDragWords || (Array.isArray(q.options) ? q.options : [])
                    const done = isSingleQuestionDone(q, answers)
                    const num = part1Questions.length + part2Questions.length + qIdx + 1

                    const usedCounts: Record<string, number> = {}
                    dropItems.forEach(({ dz }) => {
                      const placed = answers[`${q.id}_${dz}`]
                      if (placed) usedCounts[placed] = (usedCounts[placed] || 0) + 1
                    })

                    const seenCounts: Record<string, number> = {}

                    return (
                      <div
                        key={q.id}
                        id={`question-${q.id}`}
                        className="scroll-mt-24 bg-white rounded-3xl p-5 md:p-6 shadow-md shadow-purple-100/40 border-2 border-white hover:border-purple-100 transition"
                      >
                        <div className="flex items-center justify-between mb-3">
                          <span className="text-xs font-black px-3 py-1 rounded-xl bg-purple-100 text-purple-700">
                            Câu {num}
                          </span>
                          {done && (
                            <span className="text-[11px] font-extrabold text-emerald-600 bg-emerald-50 px-2.5 py-1 rounded-full flex items-center gap-1 border border-emerald-100">
                              <CheckCircle2 className="w-3.5 h-3.5" /> Đã điền đủ
                            </span>
                          )}
                        </div>

                        <div className="text-[15px] font-semibold text-slate-800 bg-purple-50/50 p-4 rounded-2xl border-2 border-purple-100 mb-4 space-y-3">
                          {dropItems.map(({ dz, lineText }, idx) => {
                            const dropKey = `${q.id}_${dz}`
                            return (
                              <div
                                key={dropKey}
                                className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-3.5 rounded-2xl border border-purple-100 shadow-xs"
                              >
                                <span className="font-bold text-slate-700 flex-1">
                                  {idx + 1}. {lineText}
                                </span>
                                <DroppableZone
                                  id={dropKey}
                                  dz={dz}
                                  questionId={q.id}
                                  filledWord={answers[dropKey]}
                                  onClear={() => {
                                    setAnswers((prev) => {
                                      const updated = { ...prev }
                                      delete updated[dropKey]
                                      return updated
                                    })
                                  }}
                                />
                              </div>
                            )
                          })}
                        </div>

                        <div className="bg-violet-50/70 p-4 rounded-2xl border border-violet-100">
                          <p className="text-xs font-extrabold text-purple-600 uppercase mb-3 tracking-wider">
                            🌟 Kéo các từ dưới đây thả vào chỗ trống (bấm ô đã điền để gỡ):
                          </p>
                          <div className="flex flex-wrap gap-2.5">
                            {dragWords.map((word, wIdx) => {
                              const usedCount = usedCounts[word] || 0
                              const seen = seenCounts[word] || 0
                              seenCounts[word] = seen + 1
                              if (seen < usedCount) return null
                              return (
                                <DraggableWord
                                  key={`${q.id}_word_${wIdx}`}
                                  id={`${q.id}_word_${wIdx}`}
                                  text={word}
                                  questionId={q.id}
                                />
                              )
                            })}
                          </div>
                        </div>
                      </div>
                    )
                  })}
                </section>
              )}
            </DndContext>
          </div>

          {/* CỘT PHẢI: PHIẾU ĐIỀU HƯỚNG CÂU HỎI CỐ ĐỊNH TRÊN MÁY TÍNH */}
          <aside className="hidden lg:block lg:col-span-4 sticky top-24 space-y-4">
            <div className="bg-white/95 backdrop-blur-md rounded-3xl p-5 shadow-lg shadow-indigo-100/50 border-2 border-white">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-sm font-black text-slate-800 flex items-center gap-2">
                  <span className="w-8 h-8 rounded-xl bg-indigo-100 text-indigo-600 flex items-center justify-center">
                    <LayoutGrid className="w-4 h-4" />
                  </span>
                  Phiếu Câu Hỏi
                </h3>
                <span className="text-xs font-black text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-full border border-emerald-100">
                  {answeredCount}/{questions.length}
                </span>
              </div>

              <div className="grid grid-cols-5 gap-2 max-h-[52vh] overflow-y-auto pr-1">
                {questions.map((q, idx) => {
                  const done = isSingleQuestionDone(q, answers)
                  return (
                    <button
                      key={q.id}
                      onClick={() => scrollToQuestion(q.id)}
                      className={`h-10 rounded-xl text-xs font-black border-2 transition-all active:scale-95 ${
                        done
                          ? 'bg-emerald-500 border-emerald-600 text-white shadow-xs'
                          : 'bg-slate-50 border-slate-200 text-slate-600 hover:border-indigo-400 hover:bg-indigo-50 hover:text-indigo-700'
                      }`}
                    >
                      {idx + 1}
                    </button>
                  )
                })}
              </div>

              <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-[11px] font-bold text-slate-500">
                <span className="flex items-center gap-1.5">
                  <span className="w-3 h-3 rounded bg-emerald-500 inline-block" /> Đã làm ({answeredCount})
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="w-3 h-3 rounded bg-slate-200 inline-block" /> Chưa làm ({questions.length - answeredCount})
                </span>
              </div>

              <button
                onClick={() => setStep('confirm')}
                disabled={isSubmitting}
                className="w-full mt-4 bg-gradient-to-r from-orange-400 to-amber-500 hover:from-orange-500 hover:to-amber-600 text-white text-sm font-black py-3 rounded-2xl border-b-4 border-orange-600 active:border-b-0 active:translate-y-0.5 shadow-md shadow-orange-200/70 transition-all flex items-center justify-center"
              >
                <Send className="w-4 h-4 mr-1.5" /> Nộp bài thi
              </button>
            </div>

            <div className="bg-sky-50/90 border-2 border-sky-100 rounded-3xl p-4 text-xs font-bold text-sky-800 leading-relaxed">
              💡 <strong>Mẹo nhỏ:</strong> Bấm vào ô số câu chưa có màu xanh để nhảy nhanh tới câu còn bỏ sót. Bài làm của em luôn được tự động lưu nháp an toàn!
            </div>
          </aside>
        </main>
      </div>
    )

  if (step === 'confirm') {
    const unanswered = questions.length - answeredCount
    return (
      <div className="fixed inset-0 bg-slate-900/55 backdrop-blur-sm flex items-center justify-center p-4 z-50">
        <div className="bg-white p-7 md:p-8 rounded-[2rem] text-center w-full max-w-sm shadow-2xl border-2 border-amber-100">
          <div className="w-16 h-16 bg-amber-100 text-orange-500 rounded-3xl flex items-center justify-center mx-auto mb-4">
            <AlertTriangle size={34} className="animate-bounce" />
          </div>
          <h2 className="text-xl font-black text-slate-800 mb-2">Em chắc chắn nộp bài nhé?</h2>
          <p className="text-slate-500 text-sm font-semibold mb-4">
            Sau khi nộp, hệ thống sẽ chấm điểm ngay và không thể chỉnh sửa lại nữa!
          </p>
          <div
            className={`text-xs font-extrabold p-3.5 rounded-2xl mb-6 border-2 ${
              unanswered > 0
                ? 'bg-amber-50 text-amber-800 border-amber-200'
                : 'bg-emerald-50 text-emerald-700 border-emerald-200'
            }`}
          >
            {unanswered > 0
              ? `⚠️ Em mới hoàn thành ${answeredCount}/${questions.length} câu (còn ${unanswered} câu chưa xong).`
              : `✅ Tuyệt vời! Em đã hoàn thành đủ ${questions.length}/${questions.length} câu.`}
          </div>
          <div className="flex space-x-3">
            <button
              onClick={() => setStep('testing')}
              disabled={isSubmitting}
              className="flex-1 bg-slate-100 hover:bg-slate-200 py-3.5 rounded-2xl font-black text-slate-700 transition"
            >
              Làm tiếp
            </button>
            <button
              onClick={handleCalculateAndSubmit}
              disabled={isSubmitting}
              className="flex-1 bg-gradient-to-r from-orange-400 to-amber-500 text-white py-3.5 rounded-2xl border-b-4 border-orange-600 active:border-b-0 font-black flex justify-center items-center shadow-md shadow-orange-200 transition"
            >
              {isSubmitting ? <Loader2 className="w-5 h-5 animate-spin" /> : 'Xác nhận nộp'}
            </button>
          </div>
        </div>
      </div>
    )
  }

  if (step === 'result') {
    if (isReviewing && reviewKey) {
      return (
        <div className="min-h-screen bg-[#f6f8ff] bg-study-dots pb-24">
          <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-indigo-100 px-4 md:px-6 py-4 shadow-sm">
            <div className="max-w-3xl mx-auto flex items-center justify-between gap-3">
              <div>
                <h1 className="text-base font-black text-slate-800">📖 Xem Lại Chi Tiết Bài Làm</h1>
                <p className="text-xs text-indigo-600 font-extrabold">
                  Học sinh: {studentName} • Điểm số: {score}/10
                </p>
              </div>
              <button
                onClick={() => setIsReviewing(false)}
                className="bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 text-xs font-extrabold px-4 py-2.5 rounded-xl transition"
              >
                Quay lại bảng điểm
              </button>
            </div>
          </header>

          <main className="p-4 md:p-6 max-w-3xl mx-auto space-y-5 mt-3">
            {questions.map((q, index) => {
              const keyData = reviewKey[q.id]
              return (
                <div key={q.id} className="bg-white rounded-3xl p-6 shadow-md shadow-indigo-100/40 border-2 border-white">
                  <div className="flex items-center justify-between mb-3">
                    <span className="text-xs font-black px-3 py-1 bg-indigo-50 text-indigo-700 rounded-xl">
                      Câu {index + 1} ({q.type === 'single' ? 'Trắc nghiệm' : q.type === 'true_false' ? 'Đúng/Sai' : 'Kéo thả'})
                    </span>
                  </div>

                  {q.type !== 'drag_drop' && (
                    <div
                      className="text-[15px] font-bold text-slate-800 mb-4 leading-relaxed"
                      dangerouslySetInnerHTML={{ __html: stripQuestionNumberPrefix(q.content) }}
                    />
                  )}

                  {q.type === 'single' && (
                    <div className="space-y-2.5">
                      {((q.displayOptions || []) as ShuffledSingleOption[]).map((opt, displayIdx) => {
                        const studentAns = answers[q.id]
                        const isChosen = studentAns === opt.origIdx
                        const isCorrectOpt = keyData?.correct_answer === opt.origIdx
                        const label = ['A', 'B', 'C', 'D', 'E', 'F'][displayIdx] || String(displayIdx + 1)

                        let badgeStyle = 'bg-white border-slate-100 text-slate-700'
                        if (isCorrectOpt) badgeStyle = 'bg-emerald-50 border-emerald-400 text-emerald-900 font-bold'
                        else if (isChosen && !isCorrectOpt) badgeStyle = 'bg-rose-50 border-rose-400 text-rose-900 font-bold'

                        return (
                          <div
                            key={`${q.id}_rev_${opt.origIdx}`}
                            className={`p-3.5 rounded-2xl border-2 flex items-center justify-between gap-2 ${badgeStyle}`}
                          >
                            <div className="flex items-center">
                              <span className="w-7 h-7 flex items-center justify-center rounded-xl bg-slate-100 text-xs font-black mr-3 flex-shrink-0">
                                {label}
                              </span>
                              <span dangerouslySetInnerHTML={{ __html: opt.text }} />
                            </div>
                            {isCorrectOpt && (
                              <span className="text-xs font-extrabold text-emerald-700 bg-emerald-100 px-2.5 py-1 rounded-xl flex-shrink-0">
                                Đáp án chuẩn ✅
                              </span>
                            )}
                            {isChosen && !isCorrectOpt && (
                              <span className="text-xs font-extrabold text-rose-700 bg-rose-100 px-2.5 py-1 rounded-xl flex-shrink-0">
                                Em chọn ❌
                              </span>
                            )}
                          </div>
                        )
                      })}
                    </div>
                  )}

                  {q.type === 'true_false' && (
                    <div className="space-y-3">
                      {((q.displayOptions || []) as ShuffledTrueFalseOption[]).map((opt, displayIdx) => {
                        const ansKey = `${q.id}_${opt.origIdx}`
                        const studentChoice = answers[ansKey]
                        const actualCorrect = Boolean(keyData?.tfCorrects?.[opt.origIdx])
                        const subLabel = ['a', 'b', 'c', 'd', 'e', 'f'][displayIdx] || String(displayIdx + 1)

                        return (
                          <div key={ansKey} className="p-4 rounded-2xl bg-slate-50 border border-slate-200">
                            <div className="text-[14px] font-semibold text-slate-700 mb-2">
                              <span className="font-black mr-1.5">{subLabel})</span>
                              <span dangerouslySetInnerHTML={{ __html: stripSubOptionPrefix(opt.text) }} />
                            </div>
                            <div className="flex items-center justify-between text-xs font-extrabold">
                              <span>
                                Em chọn:{' '}
                                <span className={studentChoice === actualCorrect ? 'text-emerald-600' : 'text-rose-600'}>
                                  {studentChoice === true ? 'Đúng' : studentChoice === false ? 'Sai' : 'Chưa làm'}
                                </span>
                              </span>
                              <span>
                                Đáp án đúng:{' '}
                                <span className="text-emerald-600">{actualCorrect ? 'Đúng' : 'Sai'}</span>
                              </span>
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  )}

                  {q.type === 'drag_drop' && (
                    <div className="bg-purple-50/60 p-4 rounded-2xl border border-purple-100 text-xs space-y-2">
                      <p className="font-black text-purple-800">Kết quả kéo thả từ khóa:</p>
                      {(q.displayDropItems || buildDropItems(q)).map(({ dz, lineText }, idx) => {
                        const studentWord = answers[`${q.id}_${dz}`] || '(Trống)'
                        const correctWord = keyData?.correct_answer?.[dz]
                        const isRight = studentWord === correctWord

                        return (
                          <div
                            key={`${q.id}_${dz}`}
                            className={`p-2.5 rounded-xl border flex flex-col sm:flex-row sm:justify-between sm:items-center gap-1 bg-white ${
                              isRight ? 'border-emerald-300 text-emerald-800' : 'border-rose-300 text-rose-800'
                            }`}
                          >
                            <span>
                              {idx + 1}. {lineText} → Em điền: <strong>{studentWord}</strong>
                            </span>
                            <span>
                              Đáp án chuẩn: <strong>{correctWord}</strong> {isRight ? '✅' : '❌'}
                            </span>
                          </div>
                        )
                      })}
                    </div>
                  )}
                </div>
              )
            })}
          </main>
        </div>
      )
    }

    const isPassed = score >= 5
    const badgeEmoji = score >= 9 ? '🏆' : score >= 8 ? '🎉' : score >= 5 ? '🌟' : '💪'
    const headline =
      score >= 9
        ? `Xuất sắc tuyệt đối, ${studentName}!`
        : score >= 8
          ? `Giỏi lắm, ${studentName}!`
          : isPassed
            ? `Chúc mừng em, ${studentName}!`
            : `Cố gắng lên, ${studentName}!`

    return (
      <div className="min-h-screen bg-gradient-to-br from-sky-50 via-indigo-50 to-amber-50 bg-study-dots flex items-center justify-center p-4">
        <div className="bg-white p-8 md:p-10 rounded-[2rem] text-center w-full max-w-md shadow-2xl border-2 border-white">
          <div
            className={`w-20 h-20 rounded-3xl flex items-center justify-center mx-auto mb-5 shadow-inner text-4xl animate-float-slow ${
              isPassed ? 'bg-emerald-100 text-emerald-600' : 'bg-rose-100 text-rose-600'
            }`}
          >
            {badgeEmoji}
          </div>
          <h2 className="text-2xl font-black text-slate-800 mb-1">{headline}</h2>
          <p className="text-sm text-slate-500 font-semibold mb-4">
            {isPassed
              ? 'Em đã hoàn thành bài kiểm tra rất tốt!'
              : 'Điểm số chưa đạt yêu cầu, em hãy thử làm lại để nắm chắc kiến thức nhé!'}
          </p>
          <div className={`text-6xl font-black my-4 tracking-tight ${isPassed ? 'text-indigo-600' : 'text-rose-500'}`}>
            {score}
            <span className="text-2xl text-slate-400 font-extrabold">/10</span>
          </div>

          {scoreResult && (
            <div className="grid grid-cols-3 gap-2 mb-5 text-[11px]">
              {scoreResult.breakdown.part1.count > 0 && (
                <div className="bg-sky-50 p-2.5 rounded-2xl border border-sky-100">
                  <div className="text-sky-600 font-extrabold">Phần I</div>
                  <div className="font-black text-slate-800">
                    {scoreResult.breakdown.part1.earned}/{scoreResult.breakdown.part1.max}đ
                  </div>
                </div>
              )}
              {scoreResult.breakdown.part2.count > 0 && (
                <div className="bg-orange-50 p-2.5 rounded-2xl border border-orange-100">
                  <div className="text-orange-600 font-extrabold">Phần II</div>
                  <div className="font-black text-slate-800">
                    {scoreResult.breakdown.part2.earned}/{scoreResult.breakdown.part2.max}đ
                  </div>
                </div>
              )}
              {scoreResult.breakdown.part3.count > 0 && (
                <div className="bg-purple-50 p-2.5 rounded-2xl border border-purple-100">
                  <div className="text-purple-600 font-extrabold">Phần III</div>
                  <div className="font-black text-slate-800">
                    {scoreResult.breakdown.part3.earned}/{scoreResult.breakdown.part3.max}đ
                  </div>
                </div>
              )}
            </div>
          )}

          <div
            className={`p-4 rounded-2xl text-xs font-extrabold mb-6 border-2 ${
              isPassed ? 'bg-sky-50/70 border-sky-100 text-sky-800' : 'bg-rose-50 border-rose-100 text-rose-700'
            }`}
          >
            {isPassed
              ? '✨ Kết quả của em đã được gửi về cho Thầy Trần Văn Liệu!'
              : '⚠️ Điểm dưới 5.0 cần làm lại để nắm vững kiến thức nhé!'}
          </div>

          {isPassed ? (
            <button
              onClick={() => setIsReviewing(true)}
              className="w-full bg-gradient-to-r from-indigo-500 to-violet-600 hover:from-indigo-600 hover:to-violet-700 text-white font-black py-3.5 rounded-2xl border-b-4 border-indigo-700 active:border-b-0 active:translate-y-0.5 transition shadow-md mb-3 flex items-center justify-center"
            >
              <Award className="w-4 h-4 mr-1.5" /> Xem lại chi tiết đáp án
            </button>
          ) : (
            <button
              onClick={handleRetryExam}
              className="w-full bg-rose-500 hover:bg-rose-600 text-white font-black py-3.5 rounded-2xl border-b-4 border-rose-700 active:border-b-0 active:translate-y-0.5 transition shadow-lg shadow-rose-200 mb-3 flex items-center justify-center"
            >
              🔄 Làm lại bài kiểm tra ngay
            </button>
          )}

          <Link
            href="/"
            className="w-full bg-slate-100 hover:bg-slate-200 text-slate-700 font-extrabold py-3 rounded-2xl transition flex items-center justify-center text-sm"
          >
            <Home className="w-4 h-4 mr-1.5" /> Quay về trang chủ
          </Link>
        </div>
      </div>
    )
  }

  return null
}

export default function RealExamInterface() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-sky-50">
          <Loader2 className="w-10 h-10 animate-spin text-indigo-500" />
        </div>
      }
    >
      <ExamContent />
    </Suspense>
  )
}
