import React, { useState } from "react";
import { useAuth } from "../context/AuthContext";
import {
  LogIn,
  ShieldAlert,
  Eye,
  EyeOff,
  Mail,
  ArrowLeft,
  CheckCircle2,
} from "lucide-react";

const getAuthErrorMessage = (err: unknown, fallback: string): string => {
  const errObj = err as { message?: string; code?: string } | null;
  const errMsg = String(errObj?.message || "");
  if (errObj?.code === "auth/popup-closed-by-user") {
    return "Sign-in popup was closed before completing.";
  }
  if (errObj?.code === "auth/popup-blocked") {
    return "Sign-in popup was blocked by your browser. Please allow popups.";
  }
  if (errObj?.code === "auth/invalid-email") {
    return "Please enter a valid email address.";
  }
  if (errObj?.code === "auth/too-many-requests") {
    return "Too many attempts. Please wait a moment and try again.";
  }
  if (
    errMsg.includes("referer") ||
    errMsg.includes("blocked") ||
    errObj?.code === "auth/requests-from-referer-are-blocked"
  ) {
    return `Firebase API Key blocked requests from ${window.location.origin}. Allow this origin in Google Cloud Console.`;
  }
  return errObj?.message || fallback;
};

const Login: React.FC = () => {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [isResetMode, setIsResetMode] = useState(false);
  const [error, setError] = useState("");
  const [successMessage, setSuccessMessage] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const { login, loginWithGoogle, resetUserPassword } = useAuth();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setSuccessMessage("");
    setIsSubmitting(true);
    try {
      await login(email, password);
    } catch (err: unknown) {
      console.error("Login Error:", err);
      const errObj = err as { code?: string; message?: string } | null;
      const msg = String(errObj?.message || "");
      if (
        msg.includes("referer") ||
        msg.includes("blocked") ||
        errObj?.code === "auth/requests-from-referer-are-blocked"
      ) {
        setError(getAuthErrorMessage(err, "Sign-in blocked."));
      } else {
        setError("Invalid credentials. Please use your registered email and password.");
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setError("");
    setSuccessMessage("");
    setIsSubmitting(true);
    try {
      await loginWithGoogle();
    } catch (err: unknown) {
      console.error("Google Sign-In Error:", err);
      setError(getAuthErrorMessage(err, "Google Sign-In failed. Please try again."));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handlePasswordReset = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setError("Please enter your email address.");
      return;
    }

    setError("");
    setSuccessMessage("");
    setIsSubmitting(true);
    try {
      await resetUserPassword(trimmedEmail);
      setSuccessMessage(
        `If an account exists for ${trimmedEmail}, a password reset link has been sent. Please check your inbox and spam folder.`
      );
    } catch (err: unknown) {
      const errObj = err as { code?: string } | null;
      if (errObj?.code === "auth/user-not-found") {
        setSuccessMessage(
          `If an account exists for ${trimmedEmail}, a password reset link has been sent. Please check your inbox and spam folder.`
        );
      } else {
        console.error("Password Reset Error:", err);
        setError(
          getAuthErrorMessage(err, "Failed to send password reset email. Please try again.")
        );
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const switchMode = (reset: boolean) => {
    setIsResetMode(reset);
    setError("");
    setSuccessMessage("");
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-blue-900 px-4 py-8">
      <div className="max-w-sm w-full bg-white p-6 sm:p-8 rounded-2xl shadow-xl border border-blue-100">
        {/* Header / Ozer Platform Branding */}
        <div className="text-center">
          <div className="mx-auto h-16 w-16 rounded-2xl bg-white p-1.5 flex items-center justify-center mb-3 shadow-md ring-1 ring-slate-200 overflow-hidden">
            <img
              src="/ozer-logo.png"
              alt="Ozer Logo"
              className="w-full h-full object-contain"
            />
          </div>
          <h2 className="text-xl font-bold text-slate-900 tracking-tight">
            Property Management System
          </h2>
          <p className="text-xs text-slate-500 font-medium mt-0.5">
            {isResetMode
              ? "Recover Your Account Password"
              : "Sign in to your organization workspace"}
          </p>
        </div>

        {isResetMode ? (
          <form className="mt-5 space-y-4" onSubmit={handlePasswordReset}>
            {error && (
              <div className="bg-red-50 border border-red-200 text-red-700 px-3 py-2 rounded-xl flex items-center gap-2 text-xs font-medium">
                <ShieldAlert size={15} className="shrink-0 text-red-500" />
                <span>{error}</span>
              </div>
            )}

            {successMessage && (
              <div className="bg-emerald-50 border border-emerald-200 text-emerald-700 px-3 py-2.5 rounded-xl flex items-start gap-2 text-xs font-medium">
                <CheckCircle2 size={15} className="shrink-0 text-emerald-600 mt-0.5" />
                <span>{successMessage}</span>
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Registered Email Address
              </label>
              <input
                type="email"
                required
                className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:border-blue-600 focus:ring-2 focus:ring-blue-100 outline-none transition-all text-sm text-slate-800"
                placeholder="name@company.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
              <p className="text-[11px] text-slate-400 mt-1.5">
                We will email you a secure link to set a new password.
              </p>
            </div>

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full flex items-center justify-center gap-2 py-2.5 px-4 text-sm font-semibold rounded-xl text-white bg-blue-900 hover:bg-blue-800 disabled:opacity-60 focus:outline-none shadow-md transition-all active:scale-[0.99]"
            >
              <Mail size={16} />
              {isSubmitting ? "Sending Link..." : "Send Reset Link"}
            </button>

            <button
              type="button"
              onClick={() => switchMode(false)}
              className="w-full flex items-center justify-center gap-1.5 py-2 text-xs font-semibold text-slate-600 hover:text-blue-900 transition-colors"
            >
              <ArrowLeft size={14} />
              Back to Sign In
            </button>
          </form>
        ) : (
          <>
            {/* Sign-In Form */}
            <form className="mt-5 space-y-4" onSubmit={handleSubmit}>
              {error && (
                <div className="bg-red-50 border border-red-200 text-red-700 px-3 py-2 rounded-xl flex items-center gap-2 text-xs font-medium">
                  <ShieldAlert size={15} className="shrink-0 text-red-500" />
                  <span>{error}</span>
                </div>
              )}

              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Email Address
                  </label>
                  <input
                    type="email"
                    required
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:border-blue-600 focus:ring-2 focus:ring-blue-100 outline-none transition-all text-sm text-slate-800"
                    placeholder="name@company.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-semibold text-slate-600">
                      Password
                    </label>
                    <button
                      type="button"
                      onClick={() => switchMode(true)}
                      className="text-xs font-semibold text-blue-700 hover:text-blue-900 hover:underline transition-colors"
                    >
                      Forgot password?
                    </button>
                  </div>
                  <div className="relative">
                    <input
                      type={showPassword ? "text" : "password"}
                      required
                      className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:border-blue-600 focus:ring-2 focus:ring-blue-100 outline-none transition-all text-sm text-slate-800 pr-10"
                      placeholder="••••••••"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      aria-label={showPassword ? "Hide password" : "Show password"}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 transition-colors"
                    >
                      {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                    </button>
                  </div>
                </div>
              </div>

              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full flex items-center justify-center gap-2 py-2.5 px-4 text-sm font-semibold rounded-xl text-white bg-blue-900 hover:bg-blue-800 disabled:opacity-60 focus:outline-none shadow-md transition-all active:scale-[0.99]"
              >
                <LogIn size={16} />
                {isSubmitting ? "Signing In..." : "Sign In"}
              </button>
            </form>

            {/* Divider */}
            <div className="relative my-4">
              <div className="absolute inset-0 flex items-center">
                <span className="w-full border-t border-slate-200"></span>
              </div>
              <div className="relative flex justify-center text-[11px]">
                <span className="bg-white px-3 text-slate-400 font-medium">Or</span>
              </div>
            </div>

            {/* Google Sign-In */}
            <button
              onClick={handleGoogleSignIn}
              disabled={isSubmitting}
              type="button"
              className="w-full flex items-center justify-center gap-2.5 py-2.5 px-4 bg-white border border-slate-200 rounded-xl text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60 transition-all shadow-sm active:scale-[0.99]"
            >
              <img
                src="https://www.gstatic.com/firebasejs/ui/2.0.0/images/auth/google.svg"
                className="w-4 h-4"
                alt="Google"
              />
              Sign in with Google
            </button>
          </>
        )}

        <p className="text-[11px] text-slate-400 font-medium text-center mt-5">
          Authorized Staff Only
        </p>
      </div>
    </div>
  );
};

export default Login;
