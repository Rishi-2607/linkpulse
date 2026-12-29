import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'LinkPulse — Free Open-Source LinkedIn Tech Post Scheduler',
  description:
    'Discover legal public tech trends, generate crisp LinkedIn posts and branded visuals, review posted history, and schedule auto or manual publishing at $0/month.',
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-[#f8fafc] text-[#0f172a] antialiased selection:bg-[#2563eb] selection:text-white">
        {children}
      </body>
    </html>
  );
}
