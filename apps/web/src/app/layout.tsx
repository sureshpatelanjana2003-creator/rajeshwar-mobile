import type { Metadata, Viewport } from 'next';
import { AppProvider } from '@/context/AppContext';
import './globals.css';

export const metadata: Metadata = {
  title: 'Rajeshwar Mobile — Finance Manager',
  description: 'Rajeshwar Mobile Enterprise Finance, Daily Hisab-Kitab, Udhaar, EMI & Double-Entry Accounting',
  manifest: '/manifest.webmanifest',
  icons: {
    icon: [
      { url: '/brand/rajeshwar-icon-192.png', sizes: '192x192', type: 'image/png' },
      { url: '/brand/rajeshwar-icon-512.png', sizes: '512x512', type: 'image/png' },
      { url: '/icon.svg', type: 'image/svg+xml' },
    ],
    apple: [{ url: '/apple-touch-icon.png', sizes: '180x180', type: 'image/png' }],
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: 'Rajeshwar Mobile',
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  viewportFit: 'cover',
  themeColor: '#0B2A6B',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="hi" suppressHydrationWarning>
      <body className="min-h-screen font-sans">
        <AppProvider>{children}</AppProvider>
      </body>
    </html>
  );
}
