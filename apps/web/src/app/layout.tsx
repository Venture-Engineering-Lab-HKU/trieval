import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import { AppShell } from "@/components/layout/app-shell";

// Shared font owner; the landing surface opts in through globals.css.
// Inter is DESIGN.md's fallback for the unbundled Wise Sans face.
const inter = Inter({ subsets: ["latin"], display: "swap", variable: "--font-brand-sans", preload: false });

export const metadata: Metadata = {
  title: "TriEval",
  description: "AI and human evaluation workspace for evidence-backed decisions",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className={`${inter.variable} antialiased`}>
        <AppShell>{children}</AppShell>
      </body>
    </html>
  );
}
