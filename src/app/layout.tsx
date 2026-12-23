import type { Metadata, Viewport } from 'next';
import './globals.css';
import { AuthProvider } from '@/lib/auth';
import { ToastProvider } from '@/components/ui';
import { PwaRegister } from '@/components/pwa';

export const metadata: Metadata = {
  title: 'SLS Workforce Management',
  description: 'Recruitment, deployment and workforce management for Supreme Labour Suppliers Private Limited',
  robots: { index: false, follow: false },
  applicationName: 'SLS Workforce',
  appleWebApp: { capable: true, title: 'SLS Workforce', statusBarStyle: 'black-translucent' },
  icons: { icon: '/icon.png', apple: '/icons/apple-touch-icon.png' },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#2a0838',
  viewportFit: 'cover',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <AuthProvider>
          <ToastProvider>{children}</ToastProvider>
          <PwaRegister />
        </AuthProvider>
      </body>
    </html>
  );
}
