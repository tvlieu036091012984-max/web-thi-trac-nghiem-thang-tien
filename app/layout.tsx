import type { Metadata } from "next";
import { Nunito } from "next/font/google";
import "./globals.css";

const nunito = Nunito({
  variable: "--font-nunito",
  subsets: ["vietnamese", "latin"],
  weight: ["500", "700", "800", "900"],
  display: "swap",
});

export const metadata: Metadata = {
  title: "Lớp Học Thăng Tiến — Hệ Thống Kiểm Tra Trực Tuyến",
  description: "Hệ thống thi trắc nghiệm trực tuyến môn KHTN • Thầy Trần Văn Liệu • Lớp Học Thêm Thăng Tiến",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="vi"
      className={`${nunito.variable} h-full antialiased scroll-smooth`}
    >
      <body className="min-h-full flex flex-col font-sans text-slate-800 bg-[#f6f8ff]">
        {children}
      </body>
    </html>
  );
}
