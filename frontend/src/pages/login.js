/**
 * Resilify AI — Login Page (/login)
 * Consolidated api.js auth + Zustand session hydration + dual-theme UI.
 */
import Head from "next/head";
import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/router";
import { loginUser } from "../services/api";
import { useAppStore } from "../store/useAppStore";
import ResilifyLogo from "../components/ResilifyLogo";

export default function LoginPage() {
  const router = useRouter();
  const setAuth = useAppStore((s) => s.setAuth);
  const [form, setForm] = useState({ email: "", password: "" });
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleChange = (e) =>
    setForm((prev) => ({ ...prev, [e.target.name]: e.target.value }));

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const data = await loginUser(form);
      setAuth(data.token, data.user);
      router.push("/dashboard");
    } catch (err) {
      setError(err.message || "Login failed. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      <Head>
        <title>Sign In — Resilify AI</title>
        <meta name="description" content="Sign in to your Resilify AI operator console." />
      </Head>

      <main className="flex-1 flex items-center justify-center px-4 py-12 bg-canvas">
        <div className="w-full max-w-md">
          <div className="text-center mb-8">
            <div className="inline-flex justify-center mb-4">
              <ResilifyLogo size={42} showWordmark />
            </div>
            <h1 className="font-display text-2xl font-bold text-ink-primary">Welcome back</h1>
            <p className="text-ink-secondary text-sm mt-1">Sign in to your operator console</p>
          </div>

          <div className="glass-card p-6 sm:p-8">
            {error && (
              <div
                role="alert"
                className="mb-4 p-3 rounded-xl bg-status-error/15 border border-status-error/35 text-status-error text-sm"
              >
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4" id="login-form">
              <div>
                <label
                  htmlFor="email"
                  className="block text-xs font-semibold uppercase tracking-wider text-ink-secondary mb-1.5"
                >
                  Email Address
                </label>
                <input
                  id="email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  required
                  value={form.email}
                  onChange={handleChange}
                  className="input-field text-sm"
                  placeholder="you@company.com"
                />
              </div>

              <div>
                <label
                  htmlFor="password"
                  className="block text-xs font-semibold uppercase tracking-wider text-ink-secondary mb-1.5"
                >
                  Password
                </label>
                <input
                  id="password"
                  name="password"
                  type="password"
                  autoComplete="current-password"
                  required
                  value={form.password}
                  onChange={handleChange}
                  className="input-field text-sm"
                  placeholder="••••••••"
                />
              </div>

              <button
                id="login-submit-btn"
                type="submit"
                disabled={loading}
                className="btn-primary w-full py-2.5 mt-2 text-sm disabled:opacity-60 disabled:cursor-not-allowed"
              >
                {loading ? (
                  <span className="flex items-center justify-center gap-2">
                    <span className="w-4 h-4 border-2 border-current border-t-transparent rounded-full animate-spin" />
                    Signing in...
                  </span>
                ) : (
                  "Sign In"
                )}
              </button>
            </form>
          </div>

          <p className="text-center text-sm text-ink-secondary mt-6">
            No account?{" "}
            <Link
              href="/register"
              className="text-accent-primary hover:underline font-medium"
            >
              Create one free
            </Link>
          </p>
        </div>
      </main>
    </>
  );
}
