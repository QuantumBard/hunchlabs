import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { WorkspaceProvider } from '@/hooks/use-workspace';
import './globals.css';

export const metadata: Metadata = {
  title: 'HunchLabs — Set pre-order value for whole-order dispatch & Assured Batch Capital',
  description:
    'Set up pre-order value for whole-order dispatch so every seller secures Assured Batch Capital before starting their first batch of product.',
};

const THEME_INIT_SCRIPT = `(function(){try{var t=localStorage.getItem('hunchlabs-theme');var r=document.documentElement;if(t==='light'){r.classList.add('light');r.classList.remove('dark');}else{r.classList.add('dark');r.classList.remove('light');}}catch(e){}})();`;

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className="dark scroll-smooth" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
        <link
          rel="preconnect"
          href="https://fonts.googleapis.com"
        />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700&display=swap"
        />
      </head>
      <body className="bg-dark-surface text-dark-on-surface font-body antialiased selection:bg-signal-red selection:text-cloud">
        <WorkspaceProvider>{children}</WorkspaceProvider>
      </body>
    </html>
  );
}
