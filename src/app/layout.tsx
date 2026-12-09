import type { Metadata } from "next";
import { Plus_Jakarta_Sans, Pixelify_Sans, JetBrains_Mono } from "next/font/google";
import "./globals.css";

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
  variable: "--font-jakarta",
  display: "swap",
});

const pixelHeading = Pixelify_Sans({
  subsets: ["latin"],
  weight: ["600", "700"],
  variable: "--font-pixelify",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["500", "600", "700"],
  variable: "--font-jetbrains",
  display: "swap",
});

export const metadata: Metadata = {
  title: "VIT-Prep 2.0 — Centralized Study Resource Hub | MIC Development",
  description:
    "Single, searchable, structured vault for VIT students to access module-wise notes, tutorial sheets, and verified CAT-1, CAT-2, and FAT question papers.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="en"
      data-theme="dark"
      suppressHydrationWarning
      className={`${plusJakarta.variable} ${pixelHeading.variable} ${jetbrainsMono.variable} h-full antialiased`}
    >
      <body
        className={`${plusJakarta.className} min-h-full flex flex-col bg-[var(--bg-page)] text-[var(--text-main)]`}
      >
        {children}
      </body>
    </html>
  );
}