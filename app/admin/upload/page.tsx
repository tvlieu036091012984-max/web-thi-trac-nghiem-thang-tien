'use client'

import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import * as mammoth from 'mammoth'
import { Upload, CheckCircle2, AlertCircle, Save, Loader2, Sparkles, FileText, Clock, Home, LayoutDashboard, Lock, Shuffle, Calculator } from 'lucide-react'
import { suggestPartScores } from '@/utils/examUtils'
import Link from 'next/link'

export default function UploadExam() {
  const [parsedData, setParsedData] = useState<any[]>([])
  const [loading, setLoading] = useState(false)
  const [isSaving, setIsSaving] = useState(false)
  const [saveStatus, setSaveStatus] = useState('')
  const [error, setError] = useState('')
  const [examTitle, setExamTitle] = useState('🌟 ĐỀ KIỂM TRA ĐÁNH GIÁ THƯỜNG XUYÊN - MÔN KHTN')
  const [saveSuccess, setSaveSuccess] = useState('')

  const [openTime, setOpenTime] = useState('')
  const [closeTime, setCloseTime] = useState('')
  const [timeLimit, setTimeLimit] = useState(40)
  const [examPassword, setExamPassword] = useState('')
  const [shuffleQuestions, setShuffleQuestions] = useState(true)
  const [shuffleOptions, setShuffleOptions] = useState(true)
  const [scoringMode, setScoringMode] = useState<'equal' | 'by_part'>('equal')
  const [part1Score, setPart1Score] = useState(5)
  const [part2Score, setPart2Score] = useState(3)
  const [part3Score, setPart3Score] = useState(2)
  const [part2Partial, setPart2Partial] = useState(false)
  const [showRawJson, setShowRawJson] = useState(false)
  const router = useRouter()

  useEffect(() => {
    const checkAuth = async () => {
      try {
        const res = await fetch('/api/admin/auth')
        if (!res.ok) router.push('/admin/login')
      } catch {
        router.push('/admin/login')
      }
    }
    checkAuth()
  }, [router])

  // Upload song song toàn bộ ảnh duy nhất theo từng lô gọn nhẹ khi bấm Lưu
  const uploadAllImagesInQuestions = async (questions: any[]): Promise<any[]> => {
    const dataUrlRegex = /data:image\/(?:webp|jpeg|png);base64,[A-Za-z0-9+/=]+/g
    const uniqueUrlsSet = new Set<string>()

    const scanText = (str: unknown) => {
      if (typeof str !== 'string') return
      const matches = str.match(dataUrlRegex)
      if (matches) matches.forEach((m) => uniqueUrlsSet.add(m))
    }

    questions.forEach((q) => {
      scanText(q.content)
      if (Array.isArray(q.options)) {
        q.options.forEach((opt: any) => {
          if (typeof opt === 'string') scanText(opt)
          else if (opt && typeof opt.text === 'string') scanText(opt.text)
        })
      }
    })

    const uniqueList = Array.from(uniqueUrlsSet)
    if (uniqueList.length === 0) return questions

    // Gom thành từng lô tối đa 12 ảnh và <= 1.5MB mỗi request để vượt xa giới hạn Vercel & chạy cực nhanh
    const batches: string[][] = []
    let currentBatch: string[] = []
    let currentBytes = 0
    for (const item of uniqueList) {
      if (currentBatch.length >= 12 || (currentBatch.length > 0 && currentBytes + item.length > 1_500_000)) {
        batches.push(currentBatch)
        currentBatch = []
        currentBytes = 0
      }
      currentBatch.push(item)
      currentBytes += item.length
    }
    if (currentBatch.length > 0) batches.push(currentBatch)

    const urlMap = new Map<string, string>()
    let uploadedCount = 0

    for (const batch of batches) {
      setSaveStatus(`Đang tải ảnh lên Storage (${uploadedCount}/${uniqueList.length})...`)
      try {
        const res = await fetch('/api/admin/upload-image', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ dataUrls: batch }),
        })
        if (res.ok) {
          const json = await res.json()
          const urls: (string | null)[] = json.urls || []
          batch.forEach((orig, idx) => {
            if (urls[idx]) urlMap.set(orig, urls[idx]!)
          })
        }
      } catch {
        // Fallback giữ nguyên WebP Base64 cho lô này nếu mạng lỗi
      }
      uploadedCount += batch.length
    }

    if (urlMap.size === 0) return questions

    const replaceInText = (str: string) =>
      str.replace(dataUrlRegex, (match) => urlMap.get(match) || match)

    return questions.map((q) => ({
      ...q,
      content: typeof q.content === 'string' ? replaceInText(q.content) : q.content,
      options: Array.isArray(q.options)
        ? q.options.map((opt: any) => {
            if (typeof opt === 'string') return replaceInText(opt)
            if (opt && typeof opt.text === 'string') return { ...opt, text: replaceInText(opt.text) }
            return opt
          })
        : q.options,
    }))
  }

  // Nén thông minh: Giữ nét cho biểu đồ/hình vẽ lớn, nén nhẹ cho công thức nhỏ
  const compressImageBase64 = (base64Str: string, contentType: string): Promise<string> => {
    return new Promise((resolve) => {
      const img = new Image()
      img.src = `data:${contentType};base64,${base64Str}`
      img.onload = () => {
        const canvas = document.createElement('canvas')
        const isLargeDiagram = img.height > 100 || img.width > 250
        const MAX_HEIGHT = isLargeDiagram ? 480 : 90
        const MAX_WIDTH = isLargeDiagram ? 720 : 400

        let width = img.width
        let height = img.height

        if (height > MAX_HEIGHT) {
          width = Math.round((width * MAX_HEIGHT) / height)
          height = MAX_HEIGHT
        }
        if (width > MAX_WIDTH) {
          height = Math.round((height * MAX_WIDTH) / width)
          width = MAX_WIDTH
        }

        canvas.width = width
        canvas.height = height
        const ctx = canvas.getContext('2d')
        if (ctx) {
          ctx.fillStyle = "#FFFFFF"
          ctx.fillRect(0, 0, width, height)
          ctx.drawImage(img, 0, 0, width, height)
        }
        // Ưu tiên định dạng WebP (nhẹ hơn JPEG 25-35% và giữ nét tốt cho công thức/biểu đồ)
        const webpData = canvas.toDataURL('image/webp', isLargeDiagram ? 0.8 : 0.7)
        if (webpData.startsWith('data:image/webp')) {
          resolve(webpData)
        } else {
          resolve(canvas.toDataURL('image/jpeg', isLargeDiagram ? 0.78 : 0.65))
        }
      }
      img.onerror = () => resolve(`data:${contentType};base64,${base64Str}`)
    })
  }
// Tự động phân loại style: Ảnh đứng riêng 1 dòng -> To rõ giữa trang; Ảnh chung dòng chữ -> Gọn ngang hàng chữ
  const formatLineImages = (line: string) => {
    if (!line.includes('<img')) return line
    const textWithoutTags = line.replace(/<[^>]*>/g, '').trim()

    if (textWithoutTags.length === 0) {
      // Dòng chỉ chứa hình vẽ / biểu đồ độc lập
      return line.replace(
        /style="[^"]*"/gi,
        'style="display: block; margin: 14px auto; max-height: 360px; max-width: 100%; width: auto; border-radius: 10px; box-shadow: 0 2px 8px rgba(0,0,0,0.12);"'
      )
    } else {
      // Ảnh công thức nằm cùng dòng với chữ hoặc đáp án A, B, C, D
      return line.replace(
        /style="[^"]*"/gi,
        'style="display: inline-block; vertical-align: middle; max-height: 44px; max-width: 100%; width: auto; border-radius: 6px; margin: 0 5px;"'
      )
    }
  }

  const parseWordHtml = (html: string) => {
    const lines = html
      .split(/<\/p>|<br\s*\/?>/i)
      .map(line => {
        return line
          .replace(/<\/?(?!(img)\b)[^>]+>/gi, '')
          .replace(/&nbsp;/gi, ' ')
          .replace(/\u00A0/g, ' ')
          .trim()
      })
      .filter(line => line.length > 0)

    let currentPart = 1
    let questions: any[] = []
    let currentQ: any = null

    lines.forEach((rawLine) => {
      const line = formatLineImages(rawLine)
      const textOnly = line.replace(/<[^>]*>/g, '').trim()
      const textUpper = textOnly.toUpperCase()

      if (textUpper.includes('PHẦN I. CÂU TRẮC NGHIỆM MỘT ĐÁP ÁN ĐÚNG')) { currentPart = 1; return; }
      if (textUpper.includes('PHẦN II. CÂU TRẮC NGHIỆM ĐÚNG SAI')) { currentPart = 2; return; }
      if (textUpper.includes('PHẦN III. CÂU HỎI KÉO THẢ TỪ')) { currentPart = 3; return; }

      if (textUpper.match(/^CÂU\s+\d+[:.]/i)) {
        if (currentQ) questions.push(currentQ)

        currentQ = {
          part: currentPart,
          type: currentPart === 1 ? 'single' : currentPart === 2 ? 'true_false' : 'drag_drop',
          content: line,
          options: [],
          dropzones: [],
          correct_answer: null
        }

        if (currentPart === 3) {
          const dropzoneMatches = [...textOnly.matchAll(/\[(.*?)\]/g)]
          if (dropzoneMatches.length > 0) {
            currentQ.dropzones.push(...dropzoneMatches.map(m => m[1].trim()))
          }
          currentQ.content = textOnly.replace(/^Câu\s+\d+[:.]\s*/i, '').trim()
        }
        return;
      }

      if (currentQ) {
        if (currentPart === 3) {
          if (textUpper.startsWith('ĐÁP ÁN:') || textUpper.startsWith('*ĐÁP ÁN:') || textUpper.startsWith('ĐÁP ÁN :')) {
            const ansPart = textOnly.replace(/^\*?đáp\s*án\s*[:]\s*/i, '').trim()
            const words = ansPart.split(',').map(s => s.trim()).filter(Boolean)
            const ansObj: Record<string, string> = {}
            currentQ.dropzones.forEach((dz: string, idx: number) => {
              if (words[idx] !== undefined) {
                ansObj[dz] = words[idx]
              }
            })
            currentQ.correct_answer = ansObj
            return
          }

          if (/\[(.*?)\]/.test(textOnly)) {
            const dropzoneMatches = [...textOnly.matchAll(/\[(.*?)\]/g)]
            dropzoneMatches.forEach(m => {
              const dzName = m[1].trim()
              if (dzName && !currentQ.dropzones.includes(dzName)) {
                currentQ.dropzones.push(dzName)
              }
            })
            currentQ.content = currentQ.content ? `${currentQ.content}\n${textOnly}` : textOnly
            return
          }

          if (currentQ.options.length === 0 && textOnly.includes('-')) {
            currentQ.options = textOnly.split('-').map((w: string) => w.trim()).filter((w: string) => w.length > 0)
            return
          }

          currentQ.content = currentQ.content ? `${currentQ.content}\n${textOnly}` : textOnly
          return
        }

        const isAnswer = textUpper.match(/^(\*?[A-D]|\*?[a-d])[.)]/)
        if (isAnswer) {
          const isCorrect = textUpper.startsWith('*')
          let cleanLine = line.replace(/^\*?[A-Da-d][.)]\s*/i, '').trim()

          if (currentPart === 1) {
            currentQ.options.push(cleanLine)
            if (isCorrect) currentQ.correct_answer = currentQ.options.length - 1
          } else if (currentPart === 2) {
            currentQ.options.push({ text: cleanLine, correct: isCorrect })
          }
        } else {
          currentQ.content += '<br/>' + line
        }
      }
    })

    if (currentQ) questions.push(currentQ)
    return questions
  }
const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    setLoading(true); setError(''); setSaveSuccess('')

    try {
      const reader = new FileReader()
      reader.onload = async (event) => {
        try {
          const arrayBuffer = event.target?.result as ArrayBuffer
          const options = {
            convertImage: mammoth.images.imgElement(function(image) {
              return image.read("base64").then(function(imageBuffer) {
                return compressImageBase64(imageBuffer, image.contentType).then(function(compressedSrc) {
                  return {
                    src: compressedSrc,
                    style: "display: inline-block; vertical-align: middle; max-height: 44px; max-width: 100%;"
                  };
                });
              });
            })
          };

          const result = await mammoth.convertToHtml({ arrayBuffer }, options)
          const parsed = parseWordHtml(result.value)
          setParsedData(parsed)
          const p1Count = parsed.filter((q) => q.type === 'single').length
          const p2Count = parsed.filter((q) => q.type === 'true_false').length
          const p3Count = parsed.filter((q) => q.type === 'drag_drop').length
          const suggested = suggestPartScores(p1Count, p2Count, p3Count)
          setPart1Score(suggested.part1)
          setPart2Score(suggested.part2)
          setPart3Score(suggested.part3)
        } catch {
          setError('Lỗi khi đọc file. Yêu cầu định dạng .docx hợp lệ!')
        } finally {
          setLoading(false)
          e.target.value = ''
        }
      }
      reader.readAsArrayBuffer(file)
    } catch (err) {
      setError('Lỗi khi đọc file. Yêu cầu định dạng .docx'); setLoading(false)
    }
  }

  const handleSaveToDatabase = async () => {
    if (parsedData.length === 0) return
    setIsSaving(true); setError(''); setSaveSuccess(''); setSaveStatus('Đang chuẩn bị dữ liệu...')

    try {
      const preparedQuestions = await uploadAllImagesInQuestions(parsedData)
      setSaveStatus('Đang lưu đề thi vào hệ thống...')

      const p1Count = preparedQuestions.filter((q) => q.type === 'single').length
      const p2Count = preparedQuestions.filter((q) => q.type === 'true_false').length
      const p3Count = preparedQuestions.filter((q) => q.type === 'drag_drop').length

      const res = await fetch('/api/admin/exams', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: examTitle,
          config: {
            timeLimit: Number(timeLimit) || 40,
            openTime: openTime ? new Date(openTime).toISOString() : null,
            closeTime: closeTime ? new Date(closeTime).toISOString() : null,
            shuffle: shuffleQuestions || shuffleOptions,
            shuffleQuestions,
            shuffleOptions,
            showScoreAfter: true,
            scoring: {
              mode: scoringMode,
              part1: p1Count > 0 ? Math.max(0, Number(part1Score) || 0) : 0,
              part2: p2Count > 0 ? Math.max(0, Number(part2Score) || 0) : 0,
              part3: p3Count > 0 ? Math.max(0, Number(part3Score) || 0) : 0,
              part2Partial,
            },
          },
          exam_password: examPassword ? examPassword.trim() : null,
          questions: preparedQuestions,
        }),
      })

      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Lỗi khi lưu đề thi!')

      setSaveSuccess(`🎉 Lưu đề thi thành công! Mã đề của bạn là: ${json.exam.id}`)
      setParsedData([])
    } catch (err: any) {
      setError(err.message)
    } finally {
      setIsSaving(false)
      setSaveStatus('')
    }
  }
return (
    <div className="min-h-screen bg-gradient-to-br from-sky-50 via-indigo-50/70 to-amber-50/70 bg-study-dots p-4 sm:p-6 md:p-10 flex flex-col justify-between">
      <div className="max-w-4xl mx-auto w-full bg-white/95 backdrop-blur-md p-6 md:p-10 rounded-[2rem] shadow-xl shadow-indigo-100/50 border-2 border-white">
        
        {/* THANH ĐIỀU HƯỚNG LIÊN KẾT CHO ADMIN / GIAOVIEN */}
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 mb-8 pb-6 border-b border-slate-100">
          <div className="flex items-center space-x-3">
            <span className="p-3 bg-orange-100 text-orange-600 rounded-2xl shadow-inner">
              <Sparkles className="w-7 h-7" />
            </span>
            <div>
              <h1 className="text-2xl font-black text-slate-800">LỚP HỌC THĂNG TIẾN</h1>
              <p className="text-xs font-bold text-blue-600">Góc Sáng Tạo Đề Thi • Thầy Trần Văn Liệu</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Link 
              href="/admin/dashboard" 
              className="bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold px-4 py-2.5 rounded-xl transition flex items-center shadow-sm"
            >
              <LayoutDashboard className="w-4 h-4 mr-1.5 text-blue-600" /> Quản Trị Dashboard
            </Link>
            <Link 
              href="/" 
              className="bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-bold px-4 py-2.5 rounded-xl transition flex items-center shadow-sm"
            >
              <Home className="w-4 h-4 mr-1.5 text-blue-600" /> Trang Chủ
            </Link>
          </div>
        </div>

        <p className="text-slate-500 mb-8 text-sm">Tải lên file Word (.docx) để hệ thống tự động bóc tách câu hỏi, hình ảnh và tạo đề trắc nghiệm siêu tốc cho học sinh! 🚀</p>
        
        {/* TÊN ĐỀ THI */}
        <div className="mb-6">
          <label className="block text-sm font-bold text-slate-700 mb-2 flex items-center">
            <FileText className="w-4 h-4 mr-2 text-blue-500" /> Tên Đề Thi
          </label>
          <input 
            type="text" 
            value={examTitle}
            onChange={(e) => setExamTitle(e.target.value)}
            className="w-full p-4 border-2 border-slate-200 rounded-2xl focus:border-blue-500 focus:ring-4 focus:ring-blue-100 outline-none transition font-medium text-slate-800 bg-slate-50/50"
          />
        </div>

        {/* CÀI ĐẶT THỜI GIAN, KHUNG GIỜ MỞ/ĐÓNG & MẬT KHẨU */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-6 bg-blue-50/50 p-5 rounded-2xl border border-blue-100">
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1.5 flex items-center">
              <Clock className="w-3.5 h-3.5 mr-1.5 text-blue-600" /> Thời gian làm bài (phút)
            </label>
            <input 
              type="number" 
              value={timeLimit}
              onChange={(e) => setTimeLimit(Number(e.target.value))}
              className="w-full p-3 border border-slate-200 rounded-xl bg-white font-bold text-slate-800 text-sm outline-none focus:border-blue-500"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1.5">⏳ Thời điểm Mở Đề</label>
            <input 
              type="datetime-local" 
              value={openTime}
              onChange={(e) => setOpenTime(e.target.value)}
              className="w-full p-3 border border-slate-200 rounded-xl bg-white font-medium text-slate-800 text-xs outline-none focus:border-blue-500"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1.5">🔒 Thời điểm Đóng Đề</label>
            <input 
              type="datetime-local" 
              value={closeTime}
              onChange={(e) => setCloseTime(e.target.value)}
              className="w-full p-3 border border-slate-200 rounded-xl bg-white font-medium text-slate-800 text-xs outline-none focus:border-blue-500"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1.5 flex items-center">
              <Lock className="w-3.5 h-3.5 mr-1.5 text-orange-600" /> Mật khẩu bảo vệ
            </label>
            <input 
              type="text" 
              placeholder="Để trống nếu không cần"
              value={examPassword}
              onChange={(e) => setExamPassword(e.target.value)}
              className="w-full p-3 border border-slate-200 rounded-xl bg-white font-medium text-slate-800 text-xs outline-none focus:border-orange-500"
            />
          </div>
        </div>

        {/* CẤU HÌNH ĐẢO ĐỀ & THANG ĐIỂM 10 */}
        {(() => {
          const p1Count = parsedData.filter((q) => q.type === 'single').length
          const p2Count = parsedData.filter((q) => q.type === 'true_false').length
          const p3Count = parsedData.filter((q) => q.type === 'drag_drop').length
          const hasParsed = parsedData.length > 0
          const activeSum = Number(
            (
              ((!hasParsed || p1Count > 0) ? (Number(part1Score) || 0) : 0) +
              ((!hasParsed || p2Count > 0) ? (Number(part2Score) || 0) : 0) +
              ((!hasParsed || p3Count > 0) ? (Number(part3Score) || 0) : 0)
            ).toFixed(2)
          )

          const handleAutoBalance = () => {
            if (hasParsed) {
              const s = suggestPartScores(p1Count, p2Count, p3Count)
              setPart1Score(s.part1)
              setPart2Score(s.part2)
              setPart3Score(s.part3)
            } else {
              setPart1Score(5); setPart2Score(3); setPart3Score(2)
            }
          }

          return (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-6">
              {/* Khối Đảo Đề */}
              <div className="bg-indigo-50/60 p-5 rounded-2xl border border-indigo-100 space-y-3">
                <div className="flex items-center text-xs font-black text-indigo-800 uppercase tracking-wider">
                  <Shuffle className="w-4 h-4 mr-1.5 text-indigo-600" /> Cấu hình đảo đề (cả 3 phần)
                </div>

                <label className="flex items-start gap-3 p-3 bg-white rounded-xl border border-indigo-100 cursor-pointer hover:border-indigo-300 transition">
                  <input
                    type="checkbox"
                    checked={shuffleQuestions}
                    onChange={(e) => setShuffleQuestions(e.target.checked)}
                    className="mt-0.5 w-4 h-4 accent-indigo-600 rounded"
                  />
                  <div>
                    <div className="text-xs font-bold text-slate-800">Đảo thứ tự câu hỏi trong từng phần</div>
                    <div className="text-[11px] text-slate-500">Giữ nguyên Phần I → II → III, tự đánh lại số Câu 1, 2, 3...</div>
                  </div>
                </label>

                <label className="flex items-start gap-3 p-3 bg-white rounded-xl border border-indigo-100 cursor-pointer hover:border-indigo-300 transition">
                  <input
                    type="checkbox"
                    checked={shuffleOptions}
                    onChange={(e) => setShuffleOptions(e.target.checked)}
                    className="mt-0.5 w-4 h-4 accent-indigo-600 rounded"
                  />
                  <div>
                    <div className="text-xs font-bold text-slate-800">Đảo đáp án & phương án của từng câu</div>
                    <div className="text-[11px] text-slate-500">Đảo A/B/C/D, các ý Đúng/Sai và danh sách từ khóa kéo thả.</div>
                  </div>
                </label>
              </div>

              {/* Khối Thang Điểm */}
              <div className="bg-emerald-50/60 p-5 rounded-2xl border border-emerald-100 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="flex items-center text-xs font-black text-emerald-800 uppercase tracking-wider">
                    <Calculator className="w-4 h-4 mr-1.5 text-emerald-600" /> Thang điểm (Tổng 10 điểm)
                  </span>
                  {scoringMode === 'by_part' && (
                    <button
                      type="button"
                      onClick={handleAutoBalance}
                      className="text-[11px] font-bold text-emerald-700 bg-white px-2.5 py-1 rounded-lg border border-emerald-200 hover:bg-emerald-100 transition"
                    >
                      Tự cân bằng 10đ
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setScoringMode('equal')}
                    className={`p-2.5 rounded-xl text-xs font-bold border transition ${scoringMode === 'equal' ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm' : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'}`}
                  >
                    Chia đều mọi câu
                  </button>
                  <button
                    type="button"
                    onClick={() => setScoringMode('by_part')}
                    className={`p-2.5 rounded-xl text-xs font-bold border transition ${scoringMode === 'by_part' ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm' : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'}`}
                  >
                    Tùy chỉnh từng phần
                  </button>
                </div>

                {scoringMode === 'by_part' && (
                  <div className="space-y-2">
                    <div className="grid grid-cols-3 gap-2">
                      <div className="bg-white p-2.5 rounded-xl border border-emerald-100">
                        <label className="block text-[10px] font-bold text-slate-500 mb-1">
                          Phần I {hasParsed ? `(${p1Count} câu)` : ''}
                        </label>
                        <input
                          type="number"
                          step="0.25"
                          min="0"
                          max="10"
                          disabled={hasParsed && p1Count === 0}
                          value={hasParsed && p1Count === 0 ? 0 : part1Score}
                          onChange={(e) => setPart1Score(Number(e.target.value))}
                          className="w-full p-1.5 border border-slate-200 rounded-lg text-xs font-bold text-slate-800 disabled:bg-slate-100"
                        />
                        {hasParsed && p1Count > 0 && activeSum > 0 && (
                          <div className="text-[10px] text-emerald-600 font-semibold mt-1">
                            {(((Number(part1Score) || 0) / activeSum) * 10 / p1Count).toFixed(2)}đ/câu
                          </div>
                        )}
                      </div>
                      <div className="bg-white p-2.5 rounded-xl border border-emerald-100">
                        <label className="block text-[10px] font-bold text-slate-500 mb-1">
                          Phần II {hasParsed ? `(${p2Count} câu)` : ''}
                        </label>
                        <input
                          type="number"
                          step="0.25"
                          min="0"
                          max="10"
                          disabled={hasParsed && p2Count === 0}
                          value={hasParsed && p2Count === 0 ? 0 : part2Score}
                          onChange={(e) => setPart2Score(Number(e.target.value))}
                          className="w-full p-1.5 border border-slate-200 rounded-lg text-xs font-bold text-slate-800 disabled:bg-slate-100"
                        />
                        {hasParsed && p2Count > 0 && activeSum > 0 && (
                          <div className="text-[10px] text-emerald-600 font-semibold mt-1">
                            {(((Number(part2Score) || 0) / activeSum) * 10 / p2Count).toFixed(2)}đ/câu
                          </div>
                        )}
                      </div>
                      <div className="bg-white p-2.5 rounded-xl border border-emerald-100">
                        <label className="block text-[10px] font-bold text-slate-500 mb-1">
                          Phần III {hasParsed ? `(${p3Count} câu)` : ''}
                        </label>
                        <input
                          type="number"
                          step="0.25"
                          min="0"
                          max="10"
                          disabled={hasParsed && p3Count === 0}
                          value={hasParsed && p3Count === 0 ? 0 : part3Score}
                          onChange={(e) => setPart3Score(Number(e.target.value))}
                          className="w-full p-1.5 border border-slate-200 rounded-lg text-xs font-bold text-slate-800 disabled:bg-slate-100"
                        />
                        {hasParsed && p3Count > 0 && activeSum > 0 && (
                          <div className="text-[10px] text-emerald-600 font-semibold mt-1">
                            {(((Number(part3Score) || 0) / activeSum) * 10 / p3Count).toFixed(2)}đ/câu
                          </div>
                        )}
                      </div>
                    </div>

                    <div className={`text-[11px] font-bold px-3 py-1.5 rounded-lg ${activeSum === 10 ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}`}>
                      {activeSum === 10
                        ? '✅ Tổng điểm 3 phần: đúng 10 / 10 điểm.'
                        : `⚠️ Tổng hiện tại: ${activeSum} điểm (khi chấm hệ thống sẽ tự quy đổi theo tỷ lệ về thang 10).`}
                    </div>
                  </div>
                )}

                <label className="flex items-start gap-2.5 p-2.5 bg-white rounded-xl border border-emerald-100 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={part2Partial}
                    onChange={(e) => setPart2Partial(e.target.checked)}
                    className="mt-0.5 w-4 h-4 accent-emerald-600 rounded"
                  />
                  <span className="text-[11px] font-semibold text-slate-700">
                    Chấm điểm thành phần Phần II Đúng/Sai (1 ý = 10%, 2 ý = 25%, 3 ý = 50%, 4 ý = 100%)
                  </span>
                </label>
              </div>
            </div>
          )
        })()}
        
        {/* KHU VỰC UPLOAD FILE */}
        <label className="flex flex-col items-center justify-center w-full h-48 border-3 border-dashed border-blue-300 rounded-3xl cursor-pointer bg-blue-50/60 hover:bg-blue-100/60 transition group mb-8 shadow-sm">
          <div className="p-4 bg-white rounded-full shadow-md group-hover:scale-110 transition-transform mb-3">
            <Upload className="w-8 h-8 text-blue-600" />
          </div>
          <span className="text-sm font-bold text-blue-700">{loading ? 'Đang đọc file & Tối ưu hình ảnh...' : 'Bấm vào đây hoặc Kéo thả file .docx vào nhé!'}</span>
          <span className="text-xs text-slate-400 mt-1">Hỗ trợ định dạng Microsoft Word (.docx)</span>
          <input type="file" accept=".docx" className="hidden" onChange={handleFileUpload} disabled={loading || isSaving} />
        </label>

        {error && <div className="text-red-500 mb-6 flex items-center bg-red-50 p-4 rounded-2xl border border-red-200 font-medium"><AlertCircle className="w-5 h-5 mr-3 flex-shrink-0"/>{error}</div>}
        
        {saveSuccess && <div className="text-green-700 font-bold mb-6 flex items-center bg-green-50 p-4 rounded-2xl border border-green-200"><CheckCircle2 className="w-6 h-6 mr-3 flex-shrink-0 text-green-500"/> {saveSuccess}</div>}

        {parsedData.length > 0 && (
          <div className="animate-in fade-in slide-in-from-bottom-4 duration-500 space-y-4">
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between bg-emerald-50 p-5 rounded-3xl border-2 border-emerald-200 gap-4">
              <div>
                <div className="text-emerald-900 font-black flex items-center text-base">
                  <span className="p-2 bg-emerald-200 text-emerald-800 rounded-xl mr-3">✨</span>
                  Đã bóc tách thành công {parsedData.length} câu hỏi chuẩn xác!
                </div>
                <div className="flex flex-wrap gap-2 mt-2.5 ml-11 text-xs font-extrabold">
                  <span className="bg-sky-100 text-sky-700 px-3 py-1 rounded-full">
                    📘 Phần I: {parsedData.filter((q) => q.type === 'single').length} câu
                  </span>
                  <span className="bg-orange-100 text-orange-700 px-3 py-1 rounded-full">
                    📙 Phần II: {parsedData.filter((q) => q.type === 'true_false').length} câu
                  </span>
                  <span className="bg-purple-100 text-purple-700 px-3 py-1 rounded-full">
                    🧩 Phần III: {parsedData.filter((q) => q.type === 'drag_drop').length} câu
                  </span>
                </div>
              </div>

              <button
                onClick={handleSaveToDatabase}
                disabled={isSaving}
                className="w-full sm:w-auto bg-gradient-to-r from-orange-400 to-amber-500 hover:from-orange-500 hover:to-amber-600 text-white font-black py-3.5 px-7 rounded-2xl border-b-4 border-orange-600 active:border-b-0 active:translate-y-0.5 transition shadow-lg shadow-orange-200 flex items-center justify-center disabled:opacity-70 disabled:cursor-not-allowed flex-shrink-0"
              >
                {isSaving ? (
                  <>
                    <Loader2 className="w-5 h-5 mr-2 animate-spin" /> {saveStatus || 'Đang lưu...'}
                  </>
                ) : (
                  <>
                    <Save className="w-5 h-5 mr-2" /> Lưu ngay vào hệ thống
                  </>
                )}
              </button>
            </div>

            <div className="bg-slate-50/90 rounded-2xl border border-slate-200 p-4">
              <div className="flex items-center justify-between mb-3">
                <span className="text-xs font-black text-slate-600 uppercase">
                  👀 Xem nhanh danh sách câu hỏi đã đọc
                </span>
                <button
                  type="button"
                  onClick={() => setShowRawJson((v) => !v)}
                  className="text-xs font-extrabold text-indigo-600 hover:text-indigo-800 bg-white px-3 py-1 rounded-xl border border-indigo-200 transition"
                >
                  {showRawJson ? 'Ẩn mã JSON' : 'Xem mã JSON kỹ thuật'}
                </button>
              </div>

              {showRawJson ? (
                <pre className="bg-slate-900 text-emerald-400 p-4 rounded-2xl text-[11px] overflow-auto max-h-96 whitespace-pre-wrap leading-relaxed shadow-inner">
                  {JSON.stringify(parsedData, null, 2)}
                </pre>
              ) : (
                <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                  {parsedData.map((q, idx) => (
                    <div
                      key={idx}
                      className="bg-white p-3 rounded-xl border border-slate-100 flex items-start justify-between gap-3 text-xs"
                    >
                      <div className="flex items-start gap-2 min-w-0">
                        <span className="font-black text-indigo-600 bg-indigo-50 px-2 py-0.5 rounded-lg shrink-0">
                          #{idx + 1}
                        </span>
                        <span
                          className="text-slate-700 font-semibold line-clamp-2"
                          dangerouslySetInnerHTML={{ __html: q.content }}
                        />
                      </div>
                      <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-slate-100 text-slate-500 shrink-0">
                        {q.type === 'single' ? 'Phần I' : q.type === 'true_false' ? 'Phần II' : 'Phần III'}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      <footer className="text-center py-6 text-xs text-slate-500 mt-12 font-medium">
        Hệ thống học tập thông minh • Phát triển bởi <strong className="text-slate-700">Thầy Trần Văn Liệu</strong> • <span className="text-blue-600 font-bold">Lớp Học Thêm Thăng Tiến</span> 🌟
      </footer>
    </div>
  )
}