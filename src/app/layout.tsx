import type { Metadata } from "next";
import "./globals.css";
import { Navbar } from "@/components/Navbar";

export const metadata: Metadata = {
  title: "LabFlow — 校园课题组与课程项目协作知识平台",
  description:
    "《Internet应用开发》（2026秋）作业 1 现代全栈动态网站：Next.js 16 + TypeScript + Prisma 6 + SQLite",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-CN">
      <body className="flex min-h-screen flex-col bg-slate-50 text-slate-900">
        <Navbar />
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6">{children}</main>
        <footer className="border-t border-slate-200 bg-white py-5 text-center text-xs text-slate-500">
          <div className="mx-auto max-w-6xl px-4">
            LabFlow Web · 《Internet应用开发》（23306046）课程全栈实践 · Next.js 16 + Prisma +
            SQLite · MIT License
          </div>
        </footer>
      </body>
    </html>
  );
}
