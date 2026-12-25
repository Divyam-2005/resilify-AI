/**
 * Resilify AI — Next.js Custom Document (v2)
 * Loads Plus Jakarta Sans, Inter, and JetBrains Mono, links PWA manifest + icons,
 * and runs a zero-flash synchronous theme bootstrap defaulting first-time visitors to Dark Mode.
 */
import { Html, Head, Main, NextScript } from "next/document";

const THEME_BOOTSTRAP_SCRIPT = `(function(){try{var s=window.localStorage.getItem('resilify_theme');var t=(s==='light'||s==='dark')?s:'dark';document.documentElement.setAttribute('data-theme',t);document.documentElement.style.colorScheme=t;var m=window.sessionStorage.getItem('resilify_ai_mode');document.documentElement.setAttribute('data-ai-mode',m==='cloud'?'cloud':'local');}catch(e){document.documentElement.setAttribute('data-theme','dark');document.documentElement.style.colorScheme='dark';document.documentElement.setAttribute('data-ai-mode','local');}})();`;

export default function Document() {
  return (
    <Html lang="en" data-theme="dark" data-ai-mode="local" suppressHydrationWarning>
      <Head>
        <link rel="icon" type="image/svg+xml" href="/favicon.svg" />
        <link rel="apple-touch-icon" href="/resilify-logo.png" />
        <link rel="manifest" href="/manifest.json" />
        <meta name="application-name" content="Resilify AI" />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
        <meta name="theme-color" content="#07090F" media="(prefers-color-scheme: dark)" />
        <meta name="theme-color" content="#EEF2F6" media="(prefers-color-scheme: light)" />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500;600&family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap"
          rel="stylesheet"
        />
      </Head>
      <body className="bg-canvas text-ink-primary antialiased">
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOTSTRAP_SCRIPT }} />
        <Main />
        <NextScript />
      </body>
    </Html>
  );
}
