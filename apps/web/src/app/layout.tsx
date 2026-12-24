import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';

import { DEFAULT_DESCRIPTION, DEFAULT_TITLE, SITE_NAME, siteUrl } from './(marketing)/_lib/site';
import './globals.css';

/**
 * Site-wide metadata (Plan 03 §3.5, G12). Pages export their own `metadata` (title, description,
 * canonical) and inherit `metadataBase`, the title template and the default OG card.
 */
export const metadata: Metadata = {
  metadataBase: new URL(siteUrl()),
  applicationName: SITE_NAME,
  title: { default: DEFAULT_TITLE, template: `%s | ${SITE_NAME}` },
  description: DEFAULT_DESCRIPTION,
  openGraph: {
    type: 'website',
    siteName: SITE_NAME,
    locale: 'en_IN',
    title: DEFAULT_TITLE,
    description: DEFAULT_DESCRIPTION,
    images: [{ url: '/og', width: 1200, height: 630, alt: 'HunchLabs: all-or-nothing pre-orders for Indian makers' }],
  },
  twitter: { card: 'summary_large_image', title: DEFAULT_TITLE, description: DEFAULT_DESCRIPTION, images: ['/og'] },
  formatDetection: { telephone: false, email: false, address: false },
};

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: dark)', color: '#0b0b0d' },
    { media: '(prefers-color-scheme: light)', color: '#ffffff' },
  ],
};

const THEME_INIT_SCRIPT = `(function(){try{var t=localStorage.getItem('hunchlabs-theme');var r=document.documentElement;if(t==='light'){r.classList.add('light');r.classList.remove('dark');}else{r.classList.add('dark');r.classList.remove('light');}}catch(e){}})();`;

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en-IN" className="dark scroll-smooth" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700&display=swap"
        />
      </head>
      <body className="bg-dark-surface text-dark-on-surface font-body antialiased selection:bg-signal-red selection:text-cloud">
        {children}
      </body>
    </html>
  );
}
