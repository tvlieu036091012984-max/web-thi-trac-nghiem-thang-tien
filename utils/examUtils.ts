export interface PartScoringConfig {
  mode: 'equal' | 'by_part'
  part1: number
  part2: number
  part3: number
  part2Partial: boolean
}

export interface ExamConfig {
  timeLimit: number
  openTime?: string | null
  closeTime?: string | null
  shuffle?: boolean
  shuffleQuestions?: boolean
  shuffleOptions?: boolean
  showScoreAfter?: boolean
  scoring?: PartScoringConfig
}

export interface ExamRecord {
  id: string
  title: string
  config: ExamConfig
  exam_password?: string | null
  created_at?: string
  created_by?: string | null
}

export interface TrueFalseOption {
  text: string
  correct: boolean
}

export interface QuestionRecord {
  id: string
  exam_id?: string
  part: 1 | 2 | 3
  type: 'single' | 'true_false' | 'drag_drop'
  content: string
  options: any[]
  correct_answer: any
  dropzones?: string[]
}

export interface ShuffledSingleOption {
  origIdx: number
  text: string
}

export interface ShuffledTrueFalseOption {
  origIdx: number
  text: string
  correct: boolean
}

export interface PreparedDropItem {
  dz: string
  lineText: string
}

export interface PreparedQuestion extends QuestionRecord {
  displayOptions?: ShuffledSingleOption[] | ShuffledTrueFalseOption[]
  displayDragWords?: string[]
  displayDropItems?: PreparedDropItem[]
}

export interface ScoreBreakdownItem {
  count: number
  earned: number
  max: number
}

export interface ScoreResult {
  finalScore: number
  totalCorrectQuestions: number
  totalQuestions: number
  breakdown: {
    part1: ScoreBreakdownItem
    part2: ScoreBreakdownItem
    part3: ScoreBreakdownItem
  }
}

export const DEFAULT_SCORING_CONFIG: PartScoringConfig = {
  mode: 'equal',
  part1: 5,
  part2: 3,
  part3: 2,
  part2Partial: false,
}

/**
 * Thuật toán Fisher-Yates trộn ngẫu nhiên công bằng (không làm thay đổi mảng gốc)
 */
export function fisherYatesShuffle<T>(items: T[]): T[] {
  const arr = [...items]
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[arr[i], arr[j]] = [arr[j], arr[i]]
  }
  return arr
}

function stripHtmlToPlainText(html: string): string {
  return (html || '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()
}

/**
 * Kiểm tra xem đáp án có nhắc trực tiếp tới chữ cái A, B, C, D hay "ý trên" không.
 * Nếu có (VD: "Cả A và B đều đúng"), không nên đảo các đáp án của câu đó để tránh sai nghĩa.
 */
function hasExplicitLetterReference(options: string[]): boolean {
  const refRegex =
    /\b(cả\s*[a-d]\s*(và|,|&)\s*[a-d]|đáp\s*án\s*[a-d]\s*(và|,)\s*[a-d]|câu\s*[a-d]\s*(và|,)\s*[a-d]|[a-d]\s*và\s*[a-d]\s*đều)\b/i
  return options.some((opt) => refRegex.test(stripHtmlToPlainText(opt)))
}

/**
 * Kiểm tra xem đáp án có phải dạng "Tất cả các đáp án trên" để ghim xuống cuối cùng.
 */
function isAllOfTheAboveOption(optHtml: string): boolean {
  const text = stripHtmlToPlainText(optHtml)
  return /^(cả\s*(3|ba|4|bốn|hai|2)\s*(đáp\s*án|phương\s*án|ý)|tất\s*cả\s*(các\s*)?(đáp\s*án|phương\s*án|ý|đều)|không\s*có\s*(đáp\s*án|phương\s*án)\s*nào)/i.test(
    text
  )
}

/**
 * Gỡ bỏ tiền tố "Câu 1.", "Câu 12:" ở đầu nội dung để đánh lại số thứ tự tự động sau khi đảo
 */
export function stripQuestionNumberPrefix(html: string): string {
  if (!html) return ''
  return html.replace(/^\s*(?:<[^>]+>\s*)*Câu\s+\d+\s*[:.]\s*/i, '').trim()
}

/**
 * Gỡ bỏ tiền tố "a)", "b." ở đầu ý Đúng/Sai để đánh lại nhãn a), b), c), d) sau khi đảo
 */
export function stripSubOptionPrefix(html: string): string {
  if (!html) return ''
  return html.replace(/^\s*[a-dA-D]\s*[.)]\s*/, '').trim()
}

/**
 * Tách nội dung câu kéo thả thành danh sách các ô điền (kèm text tương ứng)
 */
export function buildDropItems(q: QuestionRecord): PreparedDropItem[] {
  const rawContent = q.content || ''
  const lines = rawContent
    .split('\n')
    .map((l: string) => l.trim())
    .filter((l: string) => l.length > 0)

  return (q.dropzones || []).map((dz: string, idx: number) => {
    let lineText = lines[idx]
      ? lines[idx].replace(/_____|\[[^\]]+\]/g, '').trim()
      : `Ý ${idx + 1}`
    lineText = lineText.replace(/^[0-9]+\.\s*/, '')
    return { dz, lineText }
  })
}

/**
 * Chuẩn bị danh sách câu hỏi cho phiên làm bài:
 * - Giữ nguyên cấu trúc Phần I -> Phần II -> Phần III
 * - Đảo câu hỏi trong từng phần nếu bật shuffleQuestions
 * - Đảo đáp án Phần I, ý Đúng/Sai Phần II, từ khóa & dòng kéo thả Phần III nếu bật shuffleOptions
 * - Bảo toàn chỉ số gốc (origIdx / dz) để chấm điểm và lưu answers_log chính xác 100%
 */
export function prepareExamQuestions(
  rawQuestions: QuestionRecord[],
  config?: ExamConfig
): PreparedQuestion[] {
  const shouldShuffleQuestions = Boolean(config?.shuffleQuestions ?? config?.shuffle ?? false)
  const shouldShuffleOptions = Boolean(config?.shuffleOptions ?? config?.shuffle ?? false)

  const part1 = rawQuestions.filter((q) => q.type === 'single')
  const part2 = rawQuestions.filter((q) => q.type === 'true_false')
  const part3 = rawQuestions.filter((q) => q.type === 'drag_drop')

  const orderedParts = [
    ...(shouldShuffleQuestions ? fisherYatesShuffle(part1) : part1),
    ...(shouldShuffleQuestions ? fisherYatesShuffle(part2) : part2),
    ...(shouldShuffleQuestions ? fisherYatesShuffle(part3) : part3),
  ]

  return orderedParts.map((q): PreparedQuestion => {
    if (q.type === 'single') {
      const opts = Array.isArray(q.options) ? q.options : []
      const indexed: ShuffledSingleOption[] = opts.map((text, origIdx) => ({ origIdx, text }))

      if (!shouldShuffleOptions || indexed.length <= 1 || hasExplicitLetterReference(opts)) {
        return { ...q, displayOptions: indexed }
      }

      const pinned = indexed.filter((item) => isAllOfTheAboveOption(item.text))
      const movable = indexed.filter((item) => !isAllOfTheAboveOption(item.text))
      return {
        ...q,
        displayOptions: [...fisherYatesShuffle(movable), ...pinned],
      }
    }

    if (q.type === 'true_false') {
      const opts = Array.isArray(q.options) ? q.options : []
      const indexed: ShuffledTrueFalseOption[] = opts.map((opt: TrueFalseOption, origIdx: number) => ({
        origIdx,
        text: opt.text,
        correct: Boolean(opt.correct),
      }))
      return {
        ...q,
        displayOptions: shouldShuffleOptions && indexed.length > 1 ? fisherYatesShuffle(indexed) : indexed,
      }
    }

    // drag_drop
    const words = Array.isArray(q.options) ? q.options : []
    const dropItems = buildDropItems(q)
    const rawLines = (q.content || '')
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l.length > 0)

    // Chỉ đảo thứ tự các dòng kéo thả khi mỗi dòng ứng với 1 ô thả độc lập
    const canShuffleDropItems =
      shouldShuffleOptions && dropItems.length > 1 && rawLines.length === dropItems.length

    return {
      ...q,
      displayDragWords: shouldShuffleOptions && words.length > 1 ? fisherYatesShuffle(words) : [...words],
      displayDropItems: canShuffleDropItems ? fisherYatesShuffle(dropItems) : dropItems,
    }
  })
}

/**
 * Gợi ý điểm mặc định cho từng phần sao cho tổng luôn đúng bằng 10 điểm
 */
export function suggestPartScores(part1Count: number, part2Count: number, part3Count: number): {
  part1: number
  part2: number
  part3: number
} {
  const total = part1Count + part2Count + part3Count
  if (total === 0) return { part1: 0, part2: 0, part3: 0 }

  // Tính tỷ lệ tự nhiên theo số câu, làm tròn đến 0.25 và điều chỉnh phần có nhiều câu nhất để tổng = 10
  const raw1 = part1Count > 0 ? Math.round(((part1Count / total) * 10) * 4) / 4 : 0
  const raw2 = part2Count > 0 ? Math.round(((part2Count / total) * 10) * 4) / 4 : 0
  const raw3 = part3Count > 0 ? Math.round(((part3Count / total) * 10) * 4) / 4 : 0

  let p1 = raw1
  let p2 = raw2
  let p3 = raw3
  const diff = Number((10 - (p1 + p2 + p3)).toFixed(2))

  if (diff !== 0) {
    if (part1Count >= part2Count && part1Count >= part3Count) p1 = Number((p1 + diff).toFixed(2))
    else if (part2Count >= part1Count && part2Count >= part3Count) p2 = Number((p2 + diff).toFixed(2))
    else p3 = Number((p3 + diff).toFixed(2))
  }

  return { part1: Math.max(0, p1), part2: Math.max(0, p2), part3: Math.max(0, p3) }
}

/**
 * Tính điểm chi tiết theo cấu hình đề (luôn tự chuẩn hóa tổng thang điểm tối đa về đúng 10 điểm)
 */
export function calculateExamScore(
  questions: QuestionRecord[],
  answers: Record<string, any>,
  config?: ExamConfig
): ScoreResult {
  const totalQuestions = questions.length
  const emptyBreakdown = {
    part1: { count: 0, earned: 0, max: 0 },
    part2: { count: 0, earned: 0, max: 0 },
    part3: { count: 0, earned: 0, max: 0 },
  }

  if (totalQuestions === 0) {
    return { finalScore: 0, totalCorrectQuestions: 0, totalQuestions: 0, breakdown: emptyBreakdown }
  }

  const scoring = config?.scoring
  const isByPart = scoring?.mode === 'by_part'
  const part2Partial = Boolean(scoring?.part2Partial)

  const p1Questions = questions.filter((q) => q.type === 'single')
  const p2Questions = questions.filter((q) => q.type === 'true_false')
  const p3Questions = questions.filter((q) => q.type === 'drag_drop')

  // Xác định tổng điểm tối đa của từng phần (chỉ tính phần có câu hỏi)
  let rawMax1 = 0
  let rawMax2 = 0
  let rawMax3 = 0

  if (isByPart && scoring) {
    rawMax1 = p1Questions.length > 0 ? Math.max(0, Number(scoring.part1) || 0) : 0
    rawMax2 = p2Questions.length > 0 ? Math.max(0, Number(scoring.part2) || 0) : 0
    rawMax3 = p3Questions.length > 0 ? Math.max(0, Number(scoring.part3) || 0) : 0
  }

  const configuredSum = rawMax1 + rawMax2 + rawMax3

  // Nếu ở chế độ equal hoặc tổng cấu hình = 0 -> chia đều 10 điểm theo số câu
  const usePartWeights = isByPart && configuredSum > 0
  const max1 = usePartWeights ? (rawMax1 / configuredSum) * 10 : (p1Questions.length / totalQuestions) * 10
  const max2 = usePartWeights ? (rawMax2 / configuredSum) * 10 : (p2Questions.length / totalQuestions) * 10
  const max3 = usePartWeights ? (rawMax3 / configuredSum) * 10 : (p3Questions.length / totalQuestions) * 10

  const perQ1 = p1Questions.length > 0 ? max1 / p1Questions.length : 0
  const perQ2 = p2Questions.length > 0 ? max2 / p2Questions.length : 0
  const perQ3 = p3Questions.length > 0 ? max3 / p3Questions.length : 0

  let earned1 = 0
  let earned2 = 0
  let earned3 = 0
  let totalCorrectQuestions = 0

  p1Questions.forEach((q) => {
    if (answers[q.id] === q.correct_answer) {
      earned1 += perQ1
      totalCorrectQuestions += 1
    }
  })

  p2Questions.forEach((q) => {
    const opts = Array.isArray(q.options) ? q.options : []
    if (opts.length === 0) return

    let tfCorrectCount = 0
    opts.forEach((opt: TrueFalseOption, idx: number) => {
      if (answers[`${q.id}_${idx}`] === opt.correct) {
        tfCorrectCount += 1
      }
    })

    if (tfCorrectCount === opts.length) {
      earned2 += perQ2
      totalCorrectQuestions += 1
    } else if (part2Partial && tfCorrectCount > 0) {
      let ratio = tfCorrectCount / opts.length
      if (opts.length === 4) {
        const moetTable: Record<number, number> = { 1: 0.1, 2: 0.25, 3: 0.5, 4: 1 }
        ratio = moetTable[tfCorrectCount] ?? 0
      }
      earned2 += perQ2 * ratio
    }
  })

  p3Questions.forEach((q) => {
    const dropzones = Array.isArray(q.dropzones) ? q.dropzones : []
    if (!q.correct_answer || dropzones.length === 0) return

    let correctDrops = 0
    dropzones.forEach((dz: string) => {
      if (answers[`${q.id}_${dz}`] === q.correct_answer[dz]) {
        correctDrops += 1
      }
    })

    if (correctDrops === dropzones.length) {
      earned3 += perQ3
      totalCorrectQuestions += 1
    }
  })

  const rawTotal = earned1 + earned2 + earned3
  const finalScore = Number(Math.min(10, rawTotal).toFixed(2))

  return {
    finalScore,
    totalCorrectQuestions,
    totalQuestions,
    breakdown: {
      part1: { count: p1Questions.length, earned: Number(earned1.toFixed(2)), max: Number(max1.toFixed(2)) },
      part2: { count: p2Questions.length, earned: Number(earned2.toFixed(2)), max: Number(max2.toFixed(2)) },
      part3: { count: p3Questions.length, earned: Number(earned3.toFixed(2)), max: Number(max3.toFixed(2)) },
    },
  }
}

/**
 * Đếm số câu đã hoàn thành ít nhất một phần để cảnh báo học sinh trước khi nộp bài
 */
export function countAnsweredQuestions(
  questions: QuestionRecord[],
  answers: Record<string, any>
): number {
  let answered = 0
  questions.forEach((q) => {
    if (q.type === 'single') {
      if (answers[q.id] !== undefined && answers[q.id] !== null) answered += 1
    } else if (q.type === 'true_false') {
      const opts = Array.isArray(q.options) ? q.options : []
      const allDone =
        opts.length > 0 &&
        opts.every((_: any, idx: number) => answers[`${q.id}_${idx}`] === true || answers[`${q.id}_${idx}`] === false)
      if (allDone) answered += 1
    } else if (q.type === 'drag_drop') {
      const dropzones = Array.isArray(q.dropzones) ? q.dropzones : []
      const allFilled = dropzones.length > 0 && dropzones.every((dz) => Boolean(answers[`${q.id}_${dz}`]))
      if (allFilled) answered += 1
    }
  })
  return answered
}
