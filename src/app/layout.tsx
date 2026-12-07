import type { Metadata } from "next";
import "./globals.css";
import { Navbar } from "@/components/Navbar";

export const metadata: Metadata = {
  title: {
    default: "LabFlow — 校园课题组与课程项目协作知识平台",
    template: "%s | LabFlow",
  },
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
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-lg focus:bg-indigo-600 focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-white focus:shadow-lg"
        >
          跳至正文内容
        </a>
        <Navbar />
        <main
          id="main-content"
          tabIndex={-1}
          className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 focus:outline-none sm:px-6"
        >
          {children}
        </main>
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
