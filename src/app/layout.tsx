import type { Metadata } from 'next';
import { Plus_Jakarta_Sans, JetBrains_Mono, Press_Start_2P } from 'next/font/google';
// ...
import './globals.css';

const jakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  variable: '--font-jakarta',
  weight: ['400', '500', '600', '700', '800'],
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  variable: '--font-mono',
  weight: ['400', '600', '700', '800'],
});

const pixelFont = Press_Start_2P({
  subsets: ['latin'],
  weight: '400',
});

export const metadata: Metadata = {
  title: 'VIT-Prep 2.0 | MIC Study Resource & Exam Vault',
  description:
    'Centralized PYQ & Notes archive for VIT students, maintained by Microsoft Innovations Club.',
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
      className={`${jakarta.variable} ${jetbrainsMono.variable}`}
      style={{ ['--font-pixel-active' as string]: pixelFont.style.fontFamily }}
    >
      <body className="font-sans antialiased">{children}</body>
    </html>
  );
}