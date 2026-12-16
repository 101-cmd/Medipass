import type { Metadata } from 'next';
import { Inter } from 'next/font/google';
import { SessionProvider } from '@/hooks/use-session';
import { ToastProvider } from '@/components/toast';
import './globals.css';

const inter = Inter({
  subsets: ['latin'],
  display: 'swap',
  variable: '--font-inter',
});

export const metadata: Metadata = {
  title: {
    default: 'MediPass — Clinic access authorization',
    template: '%s · MediPass',
  },
  description:
    'MediPass digitizes clinic access authorization: request, approve, verify and check in with secure QR authorizations.',
  icons: {
    icon: [
      {
        url: '/icon.svg',
        type: 'image/svg+xml',
      },
    ],
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={inter.variable}>
      <body className="min-h-dvh antialiased">
        <SessionProvider>
          <ToastProvider>{children}</ToastProvider>
        </SessionProvider>
      </body>
    </html>
  );
}
