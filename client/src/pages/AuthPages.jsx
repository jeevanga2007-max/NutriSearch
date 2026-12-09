import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { motion } from "framer-motion";
import SoftAurora from "@/components/SoftAurora";
import FoodScanningIllustration from "@/components/FoodScanningIllustration";
import LoginScanDashboardIllustration from "@/components/LoginScanDashboardIllustration";
import { API_BASE, apiUrl, authRequest } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { useTheme } from "@/context/ThemeContext";
import { useReducedMotionPref } from "@/components/MotionPrimitives";

function AuthSplitLayout({ title, subtitle, illustration, children }) {
  const { theme } = useTheme();
  return (
    <main>
      <section className="auth-page">
        <div className="page-container">
          <div className="auth-split-shell">
            <div className="auth-visual-panel">
              <div className="hero-aurora-bg" aria-hidden="true">
                <SoftAurora
                  color1={theme === "dark" ? "#3DAA68" : "#238B50"}
                  color2={theme === "dark" ? "#196F3D" : "#2DDE8A"}
                  lightMode={theme === "light"}
                  opacity={theme === "dark" ? 0.36 : 0.22}
                  speed={0.4}
                  enableMouseInteraction={false}
                  clickPulse={false}
                />
              </div>
              <div className="auth-visual-content">
                <span className="badge">
                  <span className="badge-dot" aria-hidden="true">✓</span>
                  NutriSearch Label Check
                </span>
                <h2>{title}</h2>
                <p>{subtitle}</p>
              </div>
              {illustration || <FoodScanningIllustration />}
              <div className="auth-label-stamps" aria-hidden="true">
                <span className="nutri-badge nutri-a">A</span>
                <span className="nutri-badge nutri-b">B</span>
                <span className="nutri-badge nutri-c">C</span>
                <span className="nutri-badge nutri-d">D</span>
                <span className="nutri-badge nutri-e">E</span>
              </div>
            </div>
            <div>{children}</div>
          </div>
        </div>
      </section>
    </main>
  );
}

function GoogleSignInBlock({ mode, onSuccess, onError }) {
  const containerRef = useRef(null);
  const onSuccessRef = useRef(onSuccess);
  const onErrorRef = useRef(onError);
  const [hasClientId, setHasClientId] = useState(false);

  useEffect(() => {
    onSuccessRef.current = onSuccess;
    onErrorRef.current = onError;
  }, [onSuccess, onError]);

  useEffect(() => {
    let cancelled = false;
    let existingScript = null;
    let onLoadHandler = null;
    let onErrHandler = null;

    fetch(apiUrl("/api/auth/config"), { cache: "no-store" })
      .then(async (r) => {
        const contentType = String(r.headers.get("content-type") || "").toLowerCase();
        if (!r.ok || !contentType.includes("application/json")) {
          throw new Error(
            !API_BASE && !import.meta.env.DEV
              ? "API server is not configured (set VITE_API_BASE in your frontend deployment)."
              : "Could not load sign-in settings from the API server."
          );
        }
        return r.json();
      })
      .then((config) => {
        if (cancelled || !config.googleClientId || !containerRef.current) return;
        setHasClientId(true);
        const renderBtn = () => {
          if (cancelled || !window.google?.accounts?.id || !containerRef.current) return;
          window.google.accounts.id.initialize({
            client_id: config.googleClientId,
            callback: async (response) => {
              try {
                await authRequest("/api/auth/google", { credential: response.credential });
                onSuccessRef.current();
              } catch (err) {
                onErrorRef.current(err.message);
              }
            }
          });
          containerRef.current.replaceChildren();
          window.google.accounts.id.renderButton(containerRef.current, {
            theme: "outline",
            size: "large",
            text: mode === "signup" ? "signup_with" : "continue_with",
            shape: "rectangular",
            width: Math.max(220, Math.min(340, containerRef.current.clientWidth || 320))
          });
        };

        if (window.google?.accounts?.id) {
          renderBtn();
        } else {
          existingScript = document.querySelector('script[src="https://accounts.google.com/gsi/client"]');
          onLoadHandler = renderBtn;
          onErrHandler = () => {
            if (!cancelled) onErrorRef.current("Google sign-in could not load. Please try again.");
          };
          if (existingScript) {
            existingScript.addEventListener("load", onLoadHandler);
            existingScript.addEventListener("error", onErrHandler);
          } else {
            const script = document.createElement("script");
            script.src = "https://accounts.google.com/gsi/client";
            script.async = true;
            script.defer = true;
            script.addEventListener("load", onLoadHandler);
            script.addEventListener("error", onErrHandler);
            document.head.appendChild(script);
            existingScript = script;
          }
        }
      })
      .catch((err) => {
        if (!cancelled) {
          onErrorRef.current(
            err && err.message ? err.message : "Could not load sign-in settings."
          );
        }
      });

    return () => {
      cancelled = true;
      if (existingScript && onLoadHandler) {
        existingScript.removeEventListener("load", onLoadHandler);
      }
      if (existingScript && onErrHandler) {
        existingScript.removeEventListener("error", onErrHandler);
      }
    };
  }, [mode]);

  return (
    <>
      {hasClientId && (
        <div className="divider">
          <span>or</span>
        </div>
      )}
      <div id="googleSignIn" ref={containerRef} />
    </>
  );
}

export function LoginPage() {
  const { user, refreshUser } = useAuth();
  const navigate = useNavigate();
  const reduced = useReducedMotionPref();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [msg, setMsg] = useState({ text: "", ok: false });

  useEffect(() => {
    document.title = "Log in — NutriSearch";
    if (user) navigate("/profile.html");
  }, [user, navigate]);

  async function handleSubmit(e) {
    e.preventDefault();
    setMsg({ text: "", ok: false });
    setSubmitting(true);
    try {
      await authRequest("/api/auth/login", { email, password });
      await refreshUser();
      navigate("/profile.html");
    } catch (err) {
      setMsg({ text: err.message, ok: false });
      setSubmitting(false);
    }
  }

  return (
    <AuthSplitLayout
      title="Welcome back to clearer food labels"
      subtitle="Log in to see personalized ingredient assessments, manage your dietary preferences, and save products."
      illustration={<LoginScanDashboardIllustration />}
    >
      <motion.form
        className="auth-card"
        id="loginForm"
        onSubmit={handleSubmit}
        animate={msg.text && !msg.ok && !reduced ? { x: [0, -6, 6, -4, 4, 0] } : undefined}
        transition={{ duration: 0.35 }}
      >
        <div className="auth-brand">
          <div className="auth-icon" aria-hidden="true">🥗</div>
          <h1>Log in</h1>
          <p>Sign in to your NutriSearch account</p>
        </div>

        <div className="form-field">
          <label htmlFor="email">Email</label>
          <div className="input-box">
            <span aria-hidden="true">✉</span>
            <input type="email" id="email" required autoComplete="email" placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
        </div>

        <div className="form-field">
          <label htmlFor="password">Password</label>
          <div className="input-box">
            <span aria-hidden="true">🔒</span>
            <input type={showPw ? "text" : "password"} id="password" required autoComplete="current-password" placeholder="Your password" value={password} onChange={(e) => setPassword(e.target.value)} />
            <button type="button" className="eye-btn" data-toggle-password aria-label={showPw ? "Hide password" : "Show password"} aria-pressed={showPw} onClick={() => setShowPw((v) => !v)}>👁</button>
          </div>
          <div style={{ textAlign: "right", marginTop: 4 }}>
            <Link to="/forgot-password.html" className="link-green" style={{ fontSize: 10 }}>
              Forgot password?
            </Link>
          </div>
        </div>

        {msg.text && (
          <p id="authMessage" className={`auth-message${msg.ok ? " is-success" : ""}`} role="alert">
            {msg.text}
          </p>
        )}

        <button type="submit" className="btn-primary full" disabled={submitting}>
          {submitting ? "Logging in..." : "Log in"}
        </button>

        <GoogleSignInBlock
          mode="login"
          onSuccess={async () => {
            await refreshUser();
            navigate("/profile.html");
          }}
          onError={(errText) => setMsg({ text: errText, ok: false })}
        />

        <p className="auth-switch">
          Don't have an account? <Link to="/signup.html" className="link-green">Sign up</Link>
        </p>
      </motion.form>
    </AuthSplitLayout>
  );
}

export function SignupPage() {
  const { user, refreshUser } = useAuth();
  const navigate = useNavigate();
  const reduced = useReducedMotionPref();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [msg, setMsg] = useState({ text: "", ok: false });

  useEffect(() => {
    document.title = "Sign up — NutriSearch";
    if (user) navigate("/profile.html");
  }, [user, navigate]);

  async function handleSubmit(e) {
    e.preventDefault();
    setMsg({ text: "", ok: false });
    if (password !== confirm) {
      setMsg({ text: "Passwords do not match.", ok: false });
      return;
    }
    setSubmitting(true);
    try {
      await authRequest("/api/auth/signup", { name, email, password });
      await refreshUser();
      navigate("/profile.html");
    } catch (err) {
      setMsg({ text: err.message, ok: false });
      setSubmitting(false);
    }
  }

  return (
    <AuthSplitLayout
      title="Start reading labels with confidence"
      subtitle="Create a free NutriSearch account to set dietary preferences, allergies, and daily nutrition targets."
    >
      <motion.form
        className="auth-card"
        id="signupForm"
        onSubmit={handleSubmit}
        animate={msg.text && !msg.ok && !reduced ? { x: [0, -6, 6, -4, 4, 0] } : undefined}
        transition={{ duration: 0.35 }}
      >
        <div className="auth-brand">
          <div className="auth-icon" aria-hidden="true">🌱</div>
          <h1>Create account</h1>
          <p>Free for students and families</p>
        </div>

        <div className="form-field">
          <label htmlFor="name">Full name</label>
          <div className="input-box">
            <span aria-hidden="true">👤</span>
            <input type="text" id="name" required placeholder="Your full name" value={name} onChange={(e) => setName(e.target.value)} />
          </div>
        </div>

        <div className="form-field">
          <label htmlFor="email">Email</label>
          <div className="input-box">
            <span aria-hidden="true">✉</span>
            <input type="email" id="email" required autoComplete="email" placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
        </div>

        <div className="form-field">
          <label htmlFor="password">Password</label>
          <div className="input-box">
            <span aria-hidden="true">🔒</span>
            <input type={showPw ? "text" : "password"} id="password" required minLength={8} autoComplete="new-password" placeholder="At least 8 characters" value={password} onChange={(e) => setPassword(e.target.value)} />
            <button type="button" className="eye-btn" data-toggle-password aria-label={showPw ? "Hide password" : "Show password"} aria-pressed={showPw} onClick={() => setShowPw((v) => !v)}>👁</button>
          </div>
        </div>

        <div className="form-field">
          <label htmlFor="confirm">Confirm password</label>
          <div className="input-box">
            <span aria-hidden="true">🔒</span>
            <input type="password" id="confirm" required minLength={8} autoComplete="new-password" placeholder="Re-enter password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
          </div>
        </div>

        {msg.text && (
          <p id="authMessage" className={`auth-message${msg.ok ? " is-success" : ""}`} role="alert">
            {msg.text}
          </p>
        )}

        <button type="submit" className="btn-primary full" disabled={submitting}>
          {submitting ? "Creating account..." : "Create account"}
        </button>

        <GoogleSignInBlock
          mode="signup"
          onSuccess={async () => {
            await refreshUser();
            navigate("/profile.html");
          }}
          onError={(errText) => setMsg({ text: errText, ok: false })}
        />

        <p className="ai-note" role="note" style={{ marginTop: 10 }}>
          Privacy: We store your name, email, salted password hash, and optional food preferences only for your NutriSearch account.
        </p>

        <p className="auth-switch">
          Already have an account? <Link to="/login.html" className="link-green">Log in</Link>
        </p>
      </motion.form>
    </AuthSplitLayout>
  );
}

export function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [msg, setMsg] = useState({ text: "", ok: false, resetUrl: "", showSignup: false });

  useEffect(() => {
    document.title = "Forgot password — NutriSearch";
  }, []);

  async function handleSubmit(e) {
    e.preventDefault();
    setMsg({ text: "", ok: false, resetUrl: "", showSignup: false });
    setSubmitting(true);
    try {
      const data = await authRequest("/api/auth/forgot-password", { email });
      setMsg({ text: data.message, ok: true, resetUrl: data.resetUrl || "", showSignup: false });
    } catch (err) {
      setMsg({
        text: err.message,
        ok: false,
        resetUrl: "",
        showSignup: err.message.includes("User Doesn't Exist")
      });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthSplitLayout
      title="Reset your password"
      subtitle="Enter your email address and we will send you a secure link to choose a new password."
    >
      <form className="auth-card" id="forgotPasswordForm" onSubmit={handleSubmit}>
        <div className="auth-brand">
          <div className="auth-icon" aria-hidden="true">🔑</div>
          <h1>Forgot password</h1>
          <p>We'll send a reset link to your email</p>
        </div>

        <div className="form-field">
          <label htmlFor="email">Email</label>
          <div className="input-box">
            <span aria-hidden="true">✉</span>
            <input type="email" id="email" required placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
        </div>

        {msg.text && (
          <p id="authMessage" className={`auth-message${msg.ok ? " is-success" : ""}`} role="alert">
            {msg.text}{" "}
            {msg.resetUrl && (
              <a href={msg.resetUrl} className="link-green">Open reset link</a>
            )}
            {msg.showSignup && (
              <Link to="/signup.html" className="link-green">Create account</Link>
            )}
          </p>
        )}

        <button type="submit" className="btn-primary full" disabled={submitting}>
          {submitting ? "Sending..." : "Send reset link"}
        </button>

        <p className="auth-switch">
          Remembered it? <Link to="/login.html" className="link-green">Back to log in</Link>
        </p>
      </form>
    </AuthSplitLayout>
  );
}

export function ResetPasswordPage() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get("token") || "";
  const navigate = useNavigate();
  const redirectTimerRef = useRef(null);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [msg, setMsg] = useState({
    text: token ? "" : "Reset token is missing. Please request a new reset link.",
    ok: false
  });

  useEffect(() => {
    document.title = "Reset password — NutriSearch";
    return () => {
      if (redirectTimerRef.current) clearTimeout(redirectTimerRef.current);
    };
  }, []);

  async function handleSubmit(e) {
    e.preventDefault();
    if (!token) {
      setMsg({ text: "Reset token is missing. Please request a new reset link.", ok: false });
      return;
    }
    setMsg({ text: "", ok: false });
    if (password !== confirm) {
      setMsg({ text: "Passwords do not match.", ok: false });
      return;
    }
    setSubmitting(true);
    try {
      const data = await authRequest("/api/auth/reset-password", { token, password });
      setMsg({ text: `${data.message} Redirecting to log in...`, ok: true });
      redirectTimerRef.current = setTimeout(() => navigate("/login.html"), 1500);
    } catch (err) {
      setMsg({ text: err.message, ok: false });
      setSubmitting(false);
    }
  }

  return (
    <AuthSplitLayout
      title="Choose a new password"
      subtitle="Pick a strong password of at least 8 characters to secure your NutriSearch account."
    >
      <form className="auth-card" id="resetPasswordForm" onSubmit={handleSubmit}>
        <div className="auth-brand">
          <div className="auth-icon" aria-hidden="true">🔒</div>
          <h1>Reset password</h1>
          <p>Enter your new password below</p>
        </div>

        <div className="form-field">
          <label htmlFor="password">New password</label>
          <div className="input-box">
            <span aria-hidden="true">🔒</span>
            <input type="password" id="password" required minLength={8} placeholder="At least 8 characters" value={password} onChange={(e) => setPassword(e.target.value)} />
          </div>
        </div>

        <div className="form-field">
          <label htmlFor="confirm">Confirm password</label>
          <div className="input-box">
            <span aria-hidden="true">🔒</span>
            <input type="password" id="confirm" required minLength={8} placeholder="Re-enter password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
          </div>
        </div>

        {msg.text && (
          <p id="authMessage" className={`auth-message${msg.ok ? " is-success" : ""}`} role="alert">
            {msg.text}
          </p>
        )}

        <button type="submit" className="btn-primary full" disabled={!token || submitting}>
          {submitting ? "Updating..." : "Update password"}
        </button>
      </form>
    </AuthSplitLayout>
  );
}
