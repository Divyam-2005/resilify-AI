/**
 * Resilify AI — Register Page (/register)
 * Consolidated api.js auth + Zustand session hydration + dual-theme UI.
 */
import Head from "next/head";
import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/router";
import { registerUser } from "../services/api";
import { useAppStore } from "../store/useAppStore";
import ResilifyLogo from "../components/ResilifyLogo";

export default function RegisterPage() {
  const router = useRouter();
  const setAuth = useAppStore((s) => s.setAuth);
  const [form, setForm] = useState({
    name: "",
    email: "",
    password: "",
    confirmPassword: "",
  });
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleChange = (e) =>
    setForm((prev) => ({ ...prev, [e.target.name]: e.target.value }));

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");

    if (form.password !== form.confirmPassword) {
      return setError("Passwords do not match.");
    }
    if (form.password.length < 8) {
      return setError("Password must be at least 8 characters.");
    }

    setLoading(true);
    try {
      const data = await registerUser({
        name: form.name,
        email: form.email,
        password: form.password,
      });
      setAuth(data.token, data.user);
      router.push("/dashboard");
    } catch (err) {
      setError(err.message || "Registration failed.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      <Head>
        <title>Create Account — Resilify AI</title>
        <meta
          name="description"
          content="Create your Resilify AI developer account to access the SRE incident management console."
        />
      </Head>

      <main className="flex-1 flex items-center justify-center px-4 py-12 bg-canvas">
        <div className="w-full max-w-md">
          <div className="text-center mb-8">
            <div className="inline-flex justify-center mb-4">
              <ResilifyLogo size={42} showWordmark />
            </div>
            <h1 className="font-display text-2xl font-bold text-ink-primary">
              Create your account
            </h1>
            <p className="text-ink-secondary text-sm mt-1">
              Start diagnosing incidents with local AI today
            </p>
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

            <form onSubmit={handleSubmit} className="space-y-4" id="register-form">
              <div>
                <label
                  htmlFor="name"
                  className="block text-xs font-semibold uppercase tracking-wider text-ink-secondary mb-1.5"
                >
                  Full Name
                </label>
                <input
                  id="name"
                  name="name"
                  type="text"
                  required
                  value={form.name}
                  onChange={handleChange}
                  className="input-field text-sm"
                  placeholder="Jane Smith"
                />
              </div>

              <div>
                <label
                  htmlFor="reg-email"
                  className="block text-xs font-semibold uppercase tracking-wider text-ink-secondary mb-1.5"
                >
                  Email Address
                </label>
                <input
                  id="reg-email"
                  name="email"
                  type="email"
                  required
                  value={form.email}
                  onChange={handleChange}
                  className="input-field text-sm"
                  placeholder="you@company.com"
                />
              </div>

              <div>
                <label
                  htmlFor="reg-password"
                  className="block text-xs font-semibold uppercase tracking-wider text-ink-secondary mb-1.5"
                >
                  Password
                </label>
                <input
                  id="reg-password"
                  name="password"
                  type="password"
                  required
                  value={form.password}
                  onChange={handleChange}
                  className="input-field text-sm"
                  placeholder="Min. 8 chars, mixed case + number"
                />
              </div>

              <div>
                <label
                  htmlFor="confirm-password"
                  className="block text-xs font-semibold uppercase tracking-wider text-ink-secondary mb-1.5"
                >
                  Confirm Password
                </label>
                <input
                  id="confirm-password"
                  name="confirmPassword"
                  type="password"
                  required
                  value={form.confirmPassword}
                  onChange={handleChange}
                  className="input-field text-sm"
                  placeholder="••••••••"
                />
              </div>

              <button
                id="register-submit-btn"
                type="submit"
                disabled={loading}
                className="btn-primary w-full py-2.5 mt-2 text-sm disabled:opacity-60 disabled:cursor-not-allowed"
              >
                {loading ? (
                  <span className="flex items-center justify-center gap-2">
                    <span className="w-4 h-4 border-2 border-current border-t-transparent rounded-full animate-spin" />
                    Creating account...
                  </span>
                ) : (
                  "Create Account"
                )}
              </button>
            </form>
          </div>

          <p className="text-center text-sm text-ink-secondary mt-6">
            Already have an account?{" "}
            <Link href="/login" className="text-accent-primary hover:underline font-medium">
              Sign in
            </Link>
          </p>
        </div>
      </main>
    </>
  );
}
