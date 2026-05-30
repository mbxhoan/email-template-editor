import './globals.css';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'AI Email Template Studio',
  description: 'Local-first email template editor, previewer, exporter and integration sync tool.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="vi">
      <body>{children}</body>
    </html>
  );
}
