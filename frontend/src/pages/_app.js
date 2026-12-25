/**
 * Resilify AI — Next.js Custom App (v2)
 * Wraps pages with the shared Layout and syncs `<meta name="theme-color">`
 * to `#07090F` (Dark) or `#EEF2F6` (Light).
 */
import "../styles/globals.css";
import Head from "next/head";
import Layout from "../components/Layout";
import { useAppStore } from "../store/useAppStore";

export default function App({ Component, pageProps }) {
  const theme = useAppStore((s) => s.theme);
  const themeColor = theme === "light" ? "#EEF2F6" : "#07090F";

  return (
    <>
      <Head>
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <meta name="theme-color" content={themeColor} />
      </Head>
      <Layout>
        <Component {...pageProps} />
      </Layout>
    </>
  );
}
