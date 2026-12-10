import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Plus — AI Pull Request Dashboard",
  description:
    "Developer-focused pull request tracking and AI-assisted code review summaries for GitHub.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark h-full antialiased">
      <body className="min-h-full bg-[#09090b] text-zinc-100 selection:bg-violet-500/30 selection:text-violet-100">
        {children}
      </body>
    </html>
  );
}
