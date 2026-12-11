'use client'

import { useState, useEffect, useRef, Suspense } from 'react'
import { useParams } from 'next/navigation'
import { Clock, AlertTriangle, Send, Loader2, User, Sparkles, BookOpen, Award, Lock, RotateCcw } from 'lucide-react'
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

// --- COMPONENT HỖ TRỢ KÉO THẢ (ĐỊNH DANH RIÊNG BIỆT THEO TỪNG CÂU HỎI) ---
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
      className={`px-4 py-2.5 text-sm font-bold rounded-2xl shadow-sm border-2 active:scale-105 transition-transform touch-none ${
        isDragging
          ? 'bg-orange-500 text-white border-orange-400 z-50 shadow-xl'
          : 'bg-white border-purple-200 text-purple-700 hover:bg-purple-50'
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
      className={`my-1 mx-1.5 px-3 py-1.5 border-2 border-dashed rounded-xl text-sm font-bold transition-all align-middle ${
        isOver
          ? 'bg-purple-200 border-purple-500 scale-105 shadow-md'
          : filledWord
            ? 'bg-purple-600 text-white border-purple-600 shadow-sm cursor-pointer hover:bg-purple-700'
            : 'bg-slate-50 border-slate-300 text-slate-400'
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

        // Nếu có bản nháp đang thi dở trong sessionStorage -> tự động khôi phục từ server (không lộ đáp án)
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

  // Tự động lưu nháp gọn nhẹ mỗi khi học sinh chọn đáp án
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
    } catch {
      // Bỏ qua nếu trình duyệt chặn sessionStorage
    }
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

  // Bộ đếm ngược chuẩn theo mốc thời gian thực (tự động nộp bài chính xác khi về 0)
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

  const handleStartExam = async () => {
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

  const formatTime = (seconds: number) => {
    const m = Math.floor(seconds / 60).toString().padStart(2, '0')
    const s = (seconds % 60).toString().padStart(2, '0')
    return `${m}:${s}`
  }

  if (loading)
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-blue-50 to-indigo-50">
        <Loader2 className="w-10 h-10 animate-spin text-blue-600" />
      </div>
    )

  if (error)
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-100">
        <div className="bg-white p-8 rounded-2xl text-red-500 font-bold shadow-md">{error}</div>
      </div>
    )

  if (step === 'start') {
    if (!windowStatus.isOpen) {
      const timeStr = windowStatus.timeIso ? new Date(windowStatus.timeIso).toLocaleString('vi-VN') : ''
      return (
        <div className="min-h-screen bg-gradient-to-br from-blue-50 via-indigo-50 to-orange-50 flex items-center justify-center p-4 font-sans">
          <div className="bg-white p-8 rounded-3xl shadow-xl text-center w-full max-w-md border border-slate-100">
            <div className="w-16 h-16 bg-amber-100 text-amber-600 rounded-2xl flex items-center justify-center mx-auto mb-4 text-2xl">
              {windowStatus.status === 'not_opened' ? '⏳' : '🔒'}
            </div>
            <h1 className="text-xl font-black text-slate-800 mb-2">
              {windowStatus.status === 'not_opened' ? 'Đề thi chưa đến giờ mở!' : 'Đề thi đã đóng!'}
            </h1>
            <p className="text-sm text-slate-500 mb-6">
              {windowStatus.status === 'not_opened'
                ? `Hệ thống chỉ mở đề thi cho học sinh vào lúc: ${timeStr}`
                : `Thời gian làm bài đã kết thúc vào lúc: ${timeStr}`}
            </p>
            <div className="bg-slate-50 p-4 rounded-2xl text-xs font-bold text-slate-600">
              Mọi thắc mắc xin liên hệ Thầy Trần Văn Liệu • Lớp Học Thêm Thăng Tiến.
            </div>
          </div>
        </div>
      )
    }

    return (
      <div className="min-h-screen bg-gradient-to-br from-blue-50 via-indigo-50 to-orange-50 flex items-center justify-center p-4 font-sans">
        <div className="bg-white/95 backdrop-blur-md p-8 md:p-10 rounded-3xl shadow-2xl w-full max-w-lg border border-white">
          <div className="flex justify-center mb-4">
            <div className="p-4 bg-orange-100 text-orange-600 rounded-2xl shadow-inner">
              <BookOpen size={40} />
            </div>
          </div>
          <h1 className="text-xl font-black text-center text-slate-800 mb-2">{examData?.title}</h1>
          <p className="text-xs text-center text-blue-600 font-bold mb-8 flex items-center justify-center">
            <Sparkles className="w-4 h-4 mr-1 text-orange-500" /> LỚP HỌC THĂNG TIẾN • Thầy Trần Văn Liệu
          </p>

          <div className="bg-blue-50/70 border border-blue-100 p-6 rounded-2xl mb-6 space-y-4">
            <div>
              <label className="block text-sm font-bold text-blue-900 mb-2">Họ và tên học sinh của thầy:</label>
              <div className="relative">
                <User className="absolute left-3.5 top-3.5 text-blue-400 w-5 h-5" />
                <input
                  type="text"
                  placeholder="Nhập tên đầy đủ của em..."
                  value={studentName}
                  onChange={(e) => setStudentName(e.target.value)}
                  className="w-full pl-11 p-3.5 rounded-xl border-2 border-blue-200 focus:border-blue-500 focus:ring-4 focus:ring-blue-100 outline-none font-semibold text-slate-800 bg-white"
                />
              </div>
            </div>

            {hasPassword && (
              <div>
                <label className="block text-sm font-bold text-orange-900 mb-2 flex items-center">
                  <Lock className="w-4 h-4 mr-1 text-orange-600" /> Mật khẩu bảo vệ đề thi:
                </label>
                <input
                  type="password"
                  placeholder="Nhập mật khẩu do Thầy cô cung cấp..."
                  value={inputPassword}
                  onChange={(e) => setInputPassword(e.target.value)}
                  className="w-full p-3.5 rounded-xl border-2 border-orange-200 focus:border-orange-500 focus:ring-4 focus:ring-orange-100 outline-none font-bold text-slate-800 bg-white text-center tracking-widest text-base"
                />
              </div>
            )}
          </div>

          <div className="flex justify-between text-sm text-slate-600 border-t border-slate-100 pt-4 mb-8 px-2 font-medium">
            <span>
              ⏱️ Thời gian: <strong className="text-slate-800">{examData?.config?.timeLimit || 40} phút</strong>
            </span>
            <span>
              📝 Số câu: <strong className="text-slate-800">{questionCount}</strong>
            </span>
          </div>

          <button
            onClick={handleStartExam}
            disabled={isStarting}
            className="w-full bg-gradient-to-r from-orange-500 to-amber-500 hover:from-orange-600 hover:to-amber-600 text-white font-bold py-4 rounded-2xl transition shadow-lg shadow-orange-200 active:scale-95 text-base flex items-center justify-center disabled:opacity-70"
          >
            {isStarting ? (
              <>
                <Loader2 className="w-5 h-5 mr-2 animate-spin" /> Đang tải đề thi...
              </>
            ) : (
              '🚀 Bắt đầu làm bài ngay'
            )}
          </button>
        </div>
      </div>
    )
  }

  const part1Questions = questions.filter((q) => q.type === 'single')
  const part2Questions = questions.filter((q) => q.type === 'true_false')
  const part3Questions = questions.filter((q) => q.type === 'drag_drop')
  const answeredCount = countAnsweredQuestions(questions, answers)

  if (step === 'testing')
    return (
      <div className="min-h-screen bg-slate-50 font-sans pb-24">
        <header className="sticky top-0 z-40 bg-white/90 backdrop-blur-md border-b border-slate-200 px-4 md:px-6 py-3.5 shadow-sm flex items-center justify-between gap-3">
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 bg-blue-50 rounded-2xl flex items-center justify-center border border-blue-100">
              <Clock className="text-blue-600 w-5 h-5" />
            </div>
            <div className="flex flex-col">
              <span className="text-[10px] uppercase font-bold text-slate-400 tracking-wider">Thời gian còn lại</span>
              <span className={`text-lg font-black leading-none ${timeLeft < 300 ? 'text-red-500 animate-pulse' : 'text-slate-800'}`}>
                {formatTime(timeLeft)}
              </span>
            </div>
          </div>

          <div className="hidden sm:flex items-center bg-slate-100 px-3.5 py-1.5 rounded-xl text-xs font-bold text-slate-600">
            Đã làm: <span className="text-blue-600 ml-1">{answeredCount}/{questions.length} câu</span>
          </div>

          <button
            onClick={() => setStep('confirm')}
            disabled={isSubmitting}
            className="bg-gradient-to-r from-orange-500 to-amber-500 hover:from-orange-600 hover:to-amber-600 text-white text-sm font-bold px-5 md:px-6 py-2.5 rounded-2xl flex items-center shadow-md shadow-orange-200 active:scale-95 transition-all disabled:opacity-60"
          >
            {isSubmitting ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Send className="w-4 h-4 mr-2" />}
            Nộp bài
          </button>
        </header>

        {restoredNotice && (
          <div className="max-w-2xl mx-auto px-4 md:px-6 mt-3">
            <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold px-4 py-3 rounded-2xl flex items-center">
              <RotateCcw className="w-4 h-4 mr-2 text-emerald-600 flex-shrink-0" />
              Đã tự động khôi phục bài làm và thứ tự câu hỏi trước đó của em ({studentName}). Em tiếp tục làm bài nhé!
            </div>
          </div>
        )}

        <main className="p-4 md:p-6 max-w-2xl mx-auto space-y-6 mt-2">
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
            {part1Questions.length > 0 && (
              <section className="bg-white rounded-3xl p-6 shadow-sm border border-slate-200">
                <h2 className="text-xs font-black text-blue-600 uppercase mb-5 tracking-widest flex items-center">
                  <span className="w-2 h-2 rounded-full bg-blue-600 mr-2"></span> Phần I. Trắc nghiệm (1 đáp án đúng)
                </h2>
                {part1Questions.map((q, qIdx) => {
                  const displayOpts = (q.displayOptions || []) as ShuffledSingleOption[]
                  return (
                    <div key={q.id} className="mb-8 last:mb-0">
                      <div className="text-[15px] font-bold text-slate-800 mb-4 leading-relaxed">
                        <span className="text-blue-600 mr-1.5">Câu {qIdx + 1}.</span>
                        <span dangerouslySetInnerHTML={{ __html: stripQuestionNumberPrefix(q.content) }} />
                      </div>
                      <div className="space-y-3">
                        {displayOpts.map((opt, displayIdx) => {
                          const isSelected = answers[q.id] === opt.origIdx
                          const label = ['A', 'B', 'C', 'D', 'E', 'F'][displayIdx] || String(displayIdx + 1)
                          return (
                            <button
                              key={`${q.id}_${opt.origIdx}`}
                              onClick={() => setAnswers((prev) => ({ ...prev, [q.id]: opt.origIdx }))}
                              className={`w-full text-left p-4 rounded-2xl border-2 flex items-center active:scale-[0.99] transition-all ${
                                isSelected
                                  ? 'bg-blue-50/80 border-blue-500 shadow-sm'
                                  : 'bg-white border-slate-100 hover:bg-slate-50'
                              }`}
                            >
                              <span
                                className={`w-8 h-8 flex items-center justify-center rounded-xl flex-shrink-0 text-sm font-bold mr-3.5 transition-colors ${
                                  isSelected ? 'bg-blue-600 text-white shadow-md shadow-blue-200' : 'bg-slate-100 text-slate-500'
                                }`}
                              >
                                {label}
                              </span>
                              <div
                                className={`text-[15px] ${isSelected ? 'text-blue-900 font-bold' : 'text-slate-700 font-medium'}`}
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

            {part2Questions.length > 0 && (
              <section className="bg-white rounded-3xl p-6 shadow-sm border border-slate-200">
                <h2 className="text-xs font-black text-orange-500 uppercase mb-5 tracking-widest flex items-center">
                  <span className="w-2 h-2 rounded-full bg-orange-500 mr-2"></span> Phần II. Câu hỏi Đúng / Sai
                </h2>
                {part2Questions.map((q, qIdx) => {
                  const displayOpts = (q.displayOptions || []) as ShuffledTrueFalseOption[]
                  return (
                    <div key={q.id} className="mb-8 last:mb-0">
                      <div className="text-[15px] font-bold text-slate-800 mb-4 leading-relaxed">
                        <span className="text-orange-600 mr-1.5">Câu {part1Questions.length + qIdx + 1}.</span>
                        <span dangerouslySetInnerHTML={{ __html: stripQuestionNumberPrefix(q.content) }} />
                      </div>
                      <div className="space-y-4">
                        {displayOpts.map((opt, displayIdx) => {
                          const ansKey = `${q.id}_${opt.origIdx}`
                          const subLabel = ['a', 'b', 'c', 'd', 'e', 'f'][displayIdx] || String(displayIdx + 1)
                          return (
                            <div key={ansKey} className="bg-slate-50/80 p-4 rounded-2xl border border-slate-200/60">
                              <div className="text-[14px] font-medium text-slate-700 mb-3">
                                <span className="font-bold text-slate-800 mr-1.5">{subLabel})</span>
                                <span dangerouslySetInnerHTML={{ __html: stripSubOptionPrefix(opt.text) }} />
                              </div>
                              <div className="flex space-x-3">
                                <button
                                  onClick={() => setAnswers((prev) => ({ ...prev, [ansKey]: true }))}
                                  className={`flex-1 py-2.5 rounded-xl font-bold border-2 transition-all ${
                                    answers[ansKey] === true
                                      ? 'bg-emerald-500 border-emerald-500 text-white shadow-md shadow-emerald-200'
                                      : 'bg-white border-slate-200 text-slate-600 hover:bg-emerald-50'
                                  }`}
                                >
                                  Đúng
                                </button>
                                <button
                                  onClick={() => setAnswers((prev) => ({ ...prev, [ansKey]: false }))}
                                  className={`flex-1 py-2.5 rounded-xl font-bold border-2 transition-all ${
                                    answers[ansKey] === false
                                      ? 'bg-rose-500 border-rose-500 text-white shadow-md shadow-rose-200'
                                      : 'bg-white border-slate-200 text-slate-600 hover:bg-rose-50'
                                  }`}
                                >
                                  Sai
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

            {part3Questions.length > 0 && (
              <section className="bg-white rounded-3xl p-6 shadow-sm border border-slate-200">
                <h2 className="text-xs font-black text-purple-600 uppercase mb-5 tracking-widest flex items-center justify-between">
                  <span className="flex items-center">
                    <span className="w-2 h-2 rounded-full bg-purple-600 mr-2"></span> Phần III. Kéo thả từ khóa
                  </span>
                  <span className="px-2.5 py-1 bg-purple-100 text-purple-700 rounded-full text-[10px] font-bold">
                    Chạm & Giữ
                  </span>
                </h2>
                {part3Questions.map((q, qIdx) => {
                  const dropItems = q.displayDropItems || buildDropItems(q)
                  const dragWords = q.displayDragWords || (Array.isArray(q.options) ? q.options : [])

                  const usedCounts: Record<string, number> = {}
                  dropItems.forEach(({ dz }) => {
                    const placed = answers[`${q.id}_${dz}`]
                    if (placed) usedCounts[placed] = (usedCounts[placed] || 0) + 1
                  })

                  const seenCounts: Record<string, number> = {}

                  return (
                    <div key={q.id} className="mb-8 last:mb-0 border-b border-purple-100 pb-6 last:border-none">
                      <div className="text-xs font-black text-purple-700 mb-3">
                        Câu {part1Questions.length + part2Questions.length + qIdx + 1}
                      </div>
                      <div className="text-[15px] font-medium text-slate-800 bg-purple-50/40 p-5 rounded-2xl border border-purple-100 mb-5 space-y-3">
                        {dropItems.map(({ dz, lineText }, idx) => {
                          const dropKey = `${q.id}_${dz}`
                          return (
                            <div
                              key={dropKey}
                              className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white/80 p-3.5 rounded-xl border border-purple-100 shadow-sm"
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

                      <div className="bg-purple-50/80 p-4 rounded-2xl border border-purple-100">
                        <p className="text-xs font-bold text-purple-500 uppercase mb-3 tracking-wider">
                          🌟 Kéo các từ bên dưới điền vào chỗ trống (bấm vào ô đã điền nếu muốn gỡ từ):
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
        </main>
      </div>
    )

  if (step === 'confirm') {
    const unanswered = questions.length - answeredCount
    return (
      <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4 z-50">
        <div className="bg-white p-8 rounded-3xl text-center w-full max-w-sm shadow-2xl border border-slate-100">
          <AlertTriangle size={56} className="text-orange-500 mx-auto mb-4 animate-bounce" />
          <h2 className="text-xl font-black text-slate-800 mb-2">Em đã chắc chắn nộp bài chưa?</h2>
          <p className="text-slate-500 text-sm mb-4">
            Sau khi nộp, hệ thống sẽ chấm điểm và không thể chỉnh sửa lại đáp án nữa nhé!
          </p>
          <div
            className={`text-xs font-bold p-3 rounded-2xl mb-6 ${
              unanswered > 0
                ? 'bg-amber-50 text-amber-800 border border-amber-200'
                : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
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
              className="flex-1 bg-slate-100 hover:bg-slate-200 py-3.5 rounded-2xl font-bold text-slate-700 transition"
            >
              Làm tiếp
            </button>
            <button
              onClick={handleCalculateAndSubmit}
              disabled={isSubmitting}
              className="flex-1 bg-gradient-to-r from-orange-500 to-amber-500 text-white py-3.5 rounded-2xl font-bold flex justify-center items-center shadow-md shadow-orange-200 transition"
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
        <div className="min-h-screen bg-slate-50 font-sans pb-24">
          <header className="sticky top-0 z-40 bg-white/90 backdrop-blur-md border-b border-slate-200 px-6 py-4 shadow-sm flex items-center justify-between">
            <div>
              <h1 className="text-base font-black text-slate-800">📖 Xem Lại Chi Tiết Bài Làm</h1>
              <p className="text-xs text-blue-600 font-bold">
                Học sinh: {studentName} • Điểm số: {score}/10
              </p>
            </div>
            <button
              onClick={() => setIsReviewing(false)}
              className="bg-slate-200 hover:bg-slate-300 text-slate-700 text-xs font-bold px-4 py-2 rounded-xl transition"
            >
              Quay lại bảng điểm
            </button>
          </header>

          <main className="p-4 md:p-6 max-w-2xl mx-auto space-y-6 mt-4">
            {questions.map((q, index) => {
              const keyData = reviewKey[q.id]
              return (
                <div key={q.id} className="bg-white rounded-3xl p-6 shadow-sm border border-slate-200">
                  <div className="flex items-center justify-between mb-3">
                    <span className="text-xs font-bold px-3 py-1 bg-slate-100 text-slate-600 rounded-full">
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
                        if (isCorrectOpt) badgeStyle = 'bg-emerald-50 border-emerald-500 text-emerald-900 font-bold'
                        else if (isChosen && !isCorrectOpt) badgeStyle = 'bg-rose-50 border-rose-500 text-rose-900 font-bold'

                        return (
                          <div
                            key={`${q.id}_rev_${opt.origIdx}`}
                            className={`p-3.5 rounded-2xl border-2 flex items-center justify-between gap-2 ${badgeStyle}`}
                          >
                            <div className="flex items-center">
                              <span className="w-7 h-7 flex items-center justify-center rounded-xl bg-slate-100 text-xs font-bold mr-3 flex-shrink-0">
                                {label}
                              </span>
                              <span dangerouslySetInnerHTML={{ __html: opt.text }} />
                            </div>
                            {isCorrectOpt && (
                              <span className="text-xs font-bold text-emerald-600 bg-emerald-100 px-2.5 py-1 rounded-lg flex-shrink-0">
                                Đáp án chuẩn ✅
                              </span>
                            )}
                            {isChosen && !isCorrectOpt && (
                              <span className="text-xs font-bold text-rose-600 bg-rose-100 px-2.5 py-1 rounded-lg flex-shrink-0">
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
                            <div className="text-[14px] font-medium text-slate-700 mb-2">
                              <span className="font-bold mr-1.5">{subLabel})</span>
                              <span dangerouslySetInnerHTML={{ __html: stripSubOptionPrefix(opt.text) }} />
                            </div>
                            <div className="flex items-center justify-between text-xs font-bold">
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
                      <p className="font-bold text-purple-800">Kết quả kéo thả từ khóa:</p>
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

    return (
      <div className="min-h-screen bg-gradient-to-br from-blue-50 via-indigo-50 to-orange-50 flex items-center justify-center p-4 font-sans">
        <div className="bg-white p-8 md:p-10 rounded-3xl text-center w-full max-w-md shadow-2xl border border-white">
          <div
            className={`w-20 h-20 rounded-3xl flex items-center justify-center mx-auto mb-6 shadow-inner ${
              isPassed ? 'bg-emerald-100 text-emerald-600' : 'bg-rose-100 text-rose-600'
            }`}
          >
            <Award size={44} />
          </div>
          <h2 className="text-2xl font-black text-slate-800 mb-1">
            {isPassed ? `Chúc mừng em, ${studentName}!` : `Cố gắng lên, ${studentName}!`}
          </h2>
          <p className="text-sm text-slate-500 mb-4">
            {isPassed ? 'Em đã hoàn thành xuất sắc bài kiểm tra.' : 'Điểm số chưa đạt yêu cầu, em cần làm lại bài thi.'}
          </p>
          <div className={`text-6xl font-black my-4 tracking-tight ${isPassed ? 'text-blue-600' : 'text-rose-500'}`}>
            {score}
            <span className="text-2xl text-slate-400 font-bold">/10</span>
          </div>

          {scoreResult && (
            <div className="grid grid-cols-3 gap-2 mb-5 text-[11px]">
              {scoreResult.breakdown.part1.count > 0 && (
                <div className="bg-blue-50 p-2.5 rounded-xl border border-blue-100">
                  <div className="text-blue-600 font-bold">Phần I</div>
                  <div className="font-black text-slate-800">
                    {scoreResult.breakdown.part1.earned}/{scoreResult.breakdown.part1.max}đ
                  </div>
                </div>
              )}
              {scoreResult.breakdown.part2.count > 0 && (
                <div className="bg-orange-50 p-2.5 rounded-xl border border-orange-100">
                  <div className="text-orange-600 font-bold">Phần II</div>
                  <div className="font-black text-slate-800">
                    {scoreResult.breakdown.part2.earned}/{scoreResult.breakdown.part2.max}đ
                  </div>
                </div>
              )}
              {scoreResult.breakdown.part3.count > 0 && (
                <div className="bg-purple-50 p-2.5 rounded-xl border border-purple-100">
                  <div className="text-purple-600 font-bold">Phần III</div>
                  <div className="font-black text-slate-800">
                    {scoreResult.breakdown.part3.earned}/{scoreResult.breakdown.part3.max}đ
                  </div>
                </div>
              )}
            </div>
          )}

          <div
            className={`p-4 rounded-2xl text-xs font-bold mb-6 border ${
              isPassed ? 'bg-blue-50/70 border-blue-100 text-blue-800' : 'bg-rose-50 border-rose-100 text-rose-700'
            }`}
          >
            {isPassed
              ? '✨ Kết quả của em đã được gửi về cho Thầy Trần Văn Liệu!'
              : '⚠️ Điểm dưới 5.0 bắt buộc phải làm lại để nắm vững kiến thức!'}
          </div>

          {isPassed ? (
            <button
              onClick={() => setIsReviewing(true)}
              className="w-full bg-slate-900 hover:bg-slate-800 text-white font-bold py-3.5 rounded-2xl transition shadow-md mb-3 flex items-center justify-center active:scale-95"
            >
              🔍 Xem lại chi tiết đáp án
            </button>
          ) : (
            <button
              onClick={handleRetryExam}
              className="w-full bg-rose-500 hover:bg-rose-600 text-white font-bold py-3.5 rounded-2xl transition shadow-lg shadow-rose-200 mb-3 flex items-center justify-center active:scale-95"
            >
              🔄 Làm lại bài kiểm tra ngay
            </button>
          )}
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
        <div className="min-h-screen flex items-center justify-center bg-slate-100">
          <Loader2 className="w-10 h-10 animate-spin text-blue-600" />
        </div>
      }
    >
      <ExamContent />
    </Suspense>
  )
}
