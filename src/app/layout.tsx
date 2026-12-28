import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'LinkPulse — Free Open-Source LinkedIn Tech Post Scheduler',
  description:
    'Discover legal public tech trends, generate crisp LinkedIn posts and branded visuals, and schedule auto or manual-approval publishing at $0/month with no credit card.',
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased selection:bg-[#C1FF72] selection:text-[#090e11]">
        {children}
      </body>
    </html>
  );
}
