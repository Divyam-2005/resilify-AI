/**
 * Resilify AI — Next.js Custom Document (v2)
 * Loads Plus Jakarta Sans, Inter, and JetBrains Mono and runs a zero-flash
 * synchronous theme bootstrap defaulting first-time visitors to Dark Mode (#07090F).
 */
import { Html, Head, Main, NextScript } from "next/document";

const THEME_BOOTSTRAP_SCRIPT = `(function(){try{var s=window.localStorage.getItem('resilify_theme');var t=(s==='light'||s==='dark')?s:'dark';document.documentElement.setAttribute('data-theme',t);document.documentElement.style.colorScheme=t;}catch(e){document.documentElement.setAttribute('data-theme','dark');document.documentElement.style.colorScheme='dark';}})();`;

export default function Document() {
  return (
    <Html lang="en" data-theme="dark" suppressHydrationWarning>
      <Head>
        <link rel="icon" type="image/svg+xml" href="/favicon.svg" />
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
