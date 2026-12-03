import React, { useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import { useAuth } from "../context/UserContext";

const GoogleIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
    <path
      fill="#4285F4"
      d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
    />
    <path
      fill="#34A853"
      d="M12 24c3.3 0 6.08-1.09 8.1-2.96l-3.88-3.05c-1.08.72-2.45 1.16-4.22 1.16-3.24 0-5.99-2.19-6.97-5.14H1.03v3.14C3.04 21.14 7.21 24 12 24Z"
    />
    <path
      fill="#FBBC05"
      d="M5.03 14.01c-.25-.74-.39-1.54-.39-2.36 0-.82.14-1.62.39-2.36V6.15H1.03C.37 7.47 0 8.95 0 10.65s.37 3.18 1.03 4.5l4-1.14Z"
    />
    <path
      fill="#EA4335"
      d="M12 4.75c1.8 0 3.41.62 4.68 1.84l3.51-3.51C18.07 1.19 15.3 0 12 0 7.21 0 3.04 2.86 1.03 6.15l4 3.14C6.01 6.94 8.76 4.75 12 4.75Z"
    />
  </svg>
);

export default function SignUp() {
  const { register, signInWithGoogle, isSupabaseConfigured } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const navigate = useNavigate();

  const handleGoogleSignUp = async () => {
    setError("");
    setGoogleLoading(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      setError(err.message || "Google sign up failed.");
      setGoogleLoading(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setNotice("");

    if (!firstName.trim()) {
      setError("Please enter your first name.");
      return;
    }

    if (!lastName.trim()) {
      setError("Please enter your last name.");
      return;
    }

    if (!email.trim()) {
      setError("Please enter your email.");
      return;
    }

    if (!password) {
      setError("Please enter a password.");
      return;
    }

    if (password.length < 6) {
      setError("Password must be at least 6 characters long.");
      return;
    }

    setLoading(true);

    try {
      const data = await register(email.trim(), password, firstName.trim(), lastName.trim());
      if (data?.session) {
        navigate("/dashboard", { replace: true });
      } else {
        setNotice("Account created. Check your email to confirm your address, then sign in.");
      }
    } catch (err) {
      setError(err.message || "Sign up failed. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="d-flex align-items-center justify-content-center px-3 py-4"
      style={{ minHeight: "calc(100vh - 64px)" }}
    >
      <div className="ed-card p-4 p-md-5" style={{ width: "100%", maxWidth: 440 }}>
        <div className="mb-4">
          <div className="ed-section-label mb-1">Get started</div>
          <h1 style={{ fontSize: "22px", fontWeight: 700, margin: 0 }}>Create your account</h1>
        </div>

        {!isSupabaseConfigured && (
          <div
            className="mb-3 p-2 rounded"
            style={{
              backgroundColor: "var(--warning-soft)",
              color: "var(--warning)",
              fontSize: "12.5px",
            }}
          >
            Supabase keys missing in <code>frontend/.env</code>. Set{" "}
            <code>REACT_APP_SUPABASE_URL</code> and <code>REACT_APP_SUPABASE_PUBLISHABLE_KEY</code>.
          </div>
        )}

        {error && (
          <div
            className="mb-3 p-2 rounded"
            style={{
              backgroundColor: "var(--negative-soft)",
              color: "var(--negative)",
              fontSize: "13px",
              border: "1px solid rgba(248, 113, 113, 0.3)",
            }}
          >
            {error}
          </div>
        )}

        {notice && (
          <div
            className="mb-3 p-2 rounded"
            style={{
              backgroundColor: "var(--positive-soft)",
              color: "var(--positive)",
              fontSize: "13px",
            }}
          >
            {notice}
          </div>
        )}

        <button
          type="button"
          className="ed-btn w-100 mb-3"
          style={{ padding: "10px 14px", fontWeight: 600 }}
          onClick={handleGoogleSignUp}
          disabled={googleLoading || loading}
        >
          <GoogleIcon />
          {googleLoading ? "Redirecting to Google..." : "Continue with Google"}
        </button>

        <div className="d-flex align-items-center gap-2 my-3" style={{ color: "var(--text-muted)", fontSize: "12px" }}>
          <div className="flex-grow-1" style={{ height: 1, backgroundColor: "var(--border-subtle)" }} />
          <span>or sign up with email</span>
          <div className="flex-grow-1" style={{ height: 1, backgroundColor: "var(--border-subtle)" }} />
        </div>

        <form onSubmit={handleSubmit}>
          <div className="row g-2 mb-3">
            <div className="col-6">
              <label className="ed-label" htmlFor="signup-first">
                First name
              </label>
              <input
                id="signup-first"
                type="text"
                className="ed-input"
                placeholder="Jake"
                value={firstName}
                onChange={(e) => setFirstName(e.target.value)}
                required
              />
            </div>
            <div className="col-6">
              <label className="ed-label" htmlFor="signup-last">
                Last name
              </label>
              <input
                id="signup-last"
                type="text"
                className="ed-input"
                placeholder="Smith"
                value={lastName}
                onChange={(e) => setLastName(e.target.value)}
                required
              />
            </div>
          </div>

          <div className="mb-3">
            <label className="ed-label" htmlFor="signup-email">
              Email
            </label>
            <input
              id="signup-email"
              type="email"
              className="ed-input"
              placeholder="you@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </div>

          <div className="mb-4">
            <label className="ed-label" htmlFor="signup-password">
              Password (min 6 characters)
            </label>
            <input
              id="signup-password"
              type="password"
              className="ed-input"
              placeholder="Create a password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              minLength={6}
            />
          </div>

          <button type="submit" className="ed-btn ed-btn-primary w-100" disabled={loading || googleLoading}>
            {loading ? "Creating account..." : "Create account"}
          </button>
        </form>

        <div
          className="text-center mt-4 pt-3"
          style={{ borderTop: "1px solid var(--border-subtle)", fontSize: "13px", color: "var(--text-secondary)" }}
        >
          Already have an account?{" "}
          <Link to="/signin" style={{ color: "var(--accent)", textDecoration: "none", fontWeight: 500 }}>
            Sign in
          </Link>
        </div>
      </div>
    </div>
  );
}
