import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const title = "Path Studio — visual SVG path editor";
const description =
  "Draw and edit SVG <path> data visually. Lines, quadratic and cubic Béziers, a live two-way synced d attribute, undo/redo, snapping and one-click export.";

export const metadata: Metadata = {
  metadataBase: new URL("https://svg-path-studio.vercel.app"),
  title,
  description,
  applicationName: "Path Studio",
  authors: [{ name: "Saif Allah Mostafa", url: "https://github.com/SaifMostafa0" }],
  keywords: ["SVG", "path", "Bézier", "editor", "d attribute", "vector"],
  openGraph: {
    title,
    description,
    type: "website",
    siteName: "Path Studio",
  },
  twitter: {
    card: "summary_large_image",
    title,
    description,
  },
};

export const viewport: Viewport = {
  themeColor: "#0c0d0f",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="flex min-h-full flex-col">{children}</body>
    </html>
  );
}
