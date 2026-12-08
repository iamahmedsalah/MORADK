import type { Metadata } from 'next';
import type { ReactNode } from 'react';

import '@fontsource/cairo/arabic-400.css';
import '@fontsource/cairo/arabic-600.css';
import '@fontsource/cairo/arabic-700.css';
import '@fontsource/cairo/arabic-800.css';
import '@fontsource/cairo/latin-600.css';
import './portal.css';

export const metadata: Metadata = {
  title: 'مورادك | بوابة العمليات',
  description: 'إدارة الطلبات والعروض ومراجعة المنشآت',
};

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="ar" dir="rtl">
      <body>{children}</body>
    </html>
  );
}
