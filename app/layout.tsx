import type { Metadata, Viewport } from "next";
import { Noto_Sans_KR } from "next/font/google";
import "./globals.css";

const noto = Noto_Sans_KR({ subsets: ["latin"], weight: ["400", "500", "600", "700", "900"], variable: "--font-noto", display: "swap" });

export const metadata: Metadata = {
  title: "2ndLook · 세컨룩",
  description: "사진 한 번이면 끝나는 중고 의류 검수·가격 판단",
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#F2F4F6" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ko" className={noto.variable}>
      <body>{children}</body>
    </html>
  );
}
