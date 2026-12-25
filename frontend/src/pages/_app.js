/**
 * Resilify AI — Next.js Custom App (v2)
 * Wraps pages with the shared Layout (Navbar, MobileDrawer, CommandPalette)
 * and keeps `<meta name="theme-color">` synced with the active Dark/Light theme.
 */
import "../styles/globals.css";
import Head from "next/head";
import Layout from "../components/Layout";
import { useAppStore } from "../store/useAppStore";

export default function App({ Component, pageProps }) {
  const theme = useAppStore((s) => s.theme);
  const themeColor = theme === "light" ? "#F3F6F9" : "#0B0F17";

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
