/**
 * Resilify AI — Register Page (/register)
 * New user registration with client-side validation.
 */
import Head from "next/head";
import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/router";
import axios from "axios";

export default function RegisterPage() {
  const router = useRouter();
  const [form, setForm] = useState({ name: "", email: "", password: "", confirmPassword: "" });
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleChange = (e) => setForm((f) => ({ ...f, [e.target.name]: e.target.value }));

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
      const { data } = await axios.post(
        `${process.env.NEXT_PUBLIC_API_URL}/auth/register`,
        { name: form.name, email: form.email, password: form.password }
      );
      localStorage.setItem("resilify_token", data.token);
      localStorage.setItem("resilify_user", JSON.stringify(data.user));
      router.push("/dashboard");
    } catch (err) {
      const apiErrors = err.response?.data?.errors;
      setError(
        apiErrors ? apiErrors.map((e) => e.msg).join(" — ") : err.response?.data?.message || "Registration failed."
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      <Head>
        <title>Create Account — Resilify AI</title>
        <meta name="description" content="Create your Resilify AI developer account to access the SRE incident management console." />
      </Head>
      <div className="min-h-screen bg-[#0a0f1e] flex items-center justify-center px-4">
        <div className="w-full max-w-md">
          <div className="text-center mb-8">
            <div className="inline-flex items-center gap-2 mb-4">
              <div className="w-10 h-10 rounded-xl bg-blue-600 flex items-center justify-center text-white font-bold">R</div>
              <span className="font-bold text-xl text-slate-100">Resilify AI</span>
            </div>
            <h1 className="text-2xl font-bold text-slate-100">Create your account</h1>
            <p className="text-slate-400 text-sm mt-1">Start diagnosing incidents with AI today</p>
          </div>

          <div className="glass-card p-8">
            {error && (
              <div className="mb-4 p-3 bg-red-900/30 border border-red-700/50 rounded-lg text-red-400 text-sm">
                {error}
              </div>
            )}
            <form onSubmit={handleSubmit} className="space-y-4" id="register-form">
              <div>
                <label htmlFor="name" className="block text-sm font-medium text-slate-300 mb-1.5">Full Name</label>
                <input id="name" name="name" type="text" required value={form.name} onChange={handleChange} className="input-dark" placeholder="Jane Smith" />
              </div>
              <div>
                <label htmlFor="reg-email" className="block text-sm font-medium text-slate-300 mb-1.5">Email Address</label>
                <input id="reg-email" name="email" type="email" required value={form.email} onChange={handleChange} className="input-dark" placeholder="you@company.com" />
              </div>
              <div>
                <label htmlFor="reg-password" className="block text-sm font-medium text-slate-300 mb-1.5">Password</label>
                <input id="reg-password" name="password" type="password" required value={form.password} onChange={handleChange} className="input-dark" placeholder="Min. 8 chars, mixed case + number" />
              </div>
              <div>
                <label htmlFor="confirm-password" className="block text-sm font-medium text-slate-300 mb-1.5">Confirm Password</label>
                <input id="confirm-password" name="confirmPassword" type="password" required value={form.confirmPassword} onChange={handleChange} className="input-dark" placeholder="••••••••" />
              </div>
              <button
                id="register-submit-btn"
                type="submit"
                disabled={loading}
                className="btn-primary w-full py-3 mt-2 disabled:opacity-60 disabled:cursor-not-allowed"
              >
                {loading ? (
                  <span className="flex items-center justify-center gap-2">
                    <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                    Creating account...
                  </span>
                ) : "Create Account →"}
              </button>
            </form>
          </div>
          <p className="text-center text-sm text-slate-500 mt-6">
            Already have an account?{" "}
            <Link href="/login" className="text-blue-400 hover:text-blue-300 transition-colors font-medium">Sign in</Link>
          </p>
        </div>
      </div>
    </>
  );
}
