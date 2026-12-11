-- ============================================================================
-- TỐI ƯU SUPABASE FREE TIER — ĐỢT 2 (LỚP HỌC THĂNG TIẾN)
-- Dán vào Supabase Dashboard -> SQL Editor -> bấm Run
-- ============================================================================

-- ----------------------------------------------------------------------------
-- PHẦN 1: TẠO INDEX TĂNG TỐC & TẠO BUCKET LƯU ẢNH WEBP (CHẠY NGAY ĐƯỢC LUÔN)
-- ----------------------------------------------------------------------------

-- 1.0. Bổ sung cột thời gian nộp bài cho bảng submissions (nếu chưa có)
ALTER TABLE public.submissions
  ADD COLUMN IF NOT EXISTS created_at timestamptz DEFAULT now();

-- 1.1. Index giúp tải câu hỏi theo mã đề cực nhanh
CREATE INDEX IF NOT EXISTS idx_questions_exam_id
  ON public.questions (exam_id, part);

-- 1.2. Index giúp tải Bảng Vàng Vinh Danh & lọc điểm theo đề tức thì
CREATE INDEX IF NOT EXISTS idx_submissions_exam_score
  ON public.submissions (exam_id, score DESC, created_at ASC);

-- 1.3. Tạo bucket Storage công khai 'exam-images' để lưu ảnh WebP thay vì nhúng Base64 vào DB
INSERT INTO storage.buckets (id, name, public)
VALUES ('exam-images', 'exam-images', true)
ON CONFLICT (id) DO UPDATE SET public = true;

-- Cho phép mọi trình duyệt đọc ảnh đề thi từ bucket 'exam-images' qua CDN
DROP POLICY IF EXISTS "Public read exam-images" ON storage.objects;
CREATE POLICY "Public read exam-images"
  ON storage.objects FOR SELECT
  USING (bucket_id = 'exam-images');

-- Cho phép upload ảnh vào bucket 'exam-images' (chỉ khi chưa dùng Service Role Key;
-- nếu đã cấu hình SUPABASE_SERVICE_ROLE_KEY trên Vercel, bạn có thể xóa policy INSERT này)
DROP POLICY IF EXISTS "Allow upload exam-images" ON storage.objects;
CREATE POLICY "Allow upload exam-images"
  ON storage.objects FOR INSERT
  WITH CHECK (bucket_id = 'exam-images');


-- ----------------------------------------------------------------------------
-- PHẦN 2 (TÙY CHỌN BẢO MẬT TỐI ĐA): KHÓA CHẶT TRUY CẬP TRỰC TIẾP BẰNG RLS
-- ⚠️ LƯU Ý QUAN TRỌNG:
-- CHỈ chạy đoạn dưới đây SAU KHI bạn đã thêm biến `SUPABASE_SERVICE_ROLE_KEY`
-- vào Vercel -> Settings -> Environment Variables (cho cả Production & Preview)
-- và đã redeploy xong!
-- Khi bật đoạn này, toàn bộ truy vấn từ trình duyệt (anon key) sẽ bị chặn,
-- chỉ Server API của Vercel (dùng Service Role Key) mới đọc/ghi được database.
-- ----------------------------------------------------------------------------

/*
ALTER TABLE public.teachers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.exams ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.questions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.submissions ENABLE ROW LEVEL SECURITY;

-- Xóa các policy mở công khai cũ (nếu có) để khóa chặt tuyệt đối
-- Service Role Key của Server API luôn tự động vượt qua RLS an toàn.
*/
