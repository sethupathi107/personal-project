
import React, { useEffect, useState } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import {
  Code2,
  Eye,
  EyeOff,
  Sparkles,
  Cloud,
  CheckCircle2,
  MailCheck,
  Loader2
} from "lucide-react";
import { authApi } from "../services/api";
import { useApp } from "../context/AppContext";
import PasswordStrength, { passwordPolicyError } from "../components/PasswordStrength";
import TwoFactorForm from "../components/TwoFactorForm";

export default function Auth({ register = false }) {
  const { setUser, notify } = useApp();

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [show, setShow] = useState(false);
  const [loading, setLoading] = useState(false);
  // Email awaiting verification (after sign-up, or a blocked login).
  const [pendingEmail, setPendingEmail] = useState("");
  const [registered, setRegistered] = useState(false);
  const [resending, setResending] = useState(false);

  const navigate = useNavigate();
  const [params] = useSearchParams();
  const location = useLocation();
  // Pending 2FA challenge after a correct password.
  const [challenge, setChallenge] = useState(null);
  const [providers, setProviders] = useState({ github: false, google: false });

  useEffect(() => {
    authApi.oauthProviders().then(result => setProviders(result || {})).catch(() => {});
  }, []);

  useEffect(() => {
    setRegistered(false);
    // " " = show the resend box with an email input (arrived from an expired verification link).
    setPendingEmail(!register && params.get("resend") ? " " : "");
    if (!register && location.state?.email) setEmail(location.state.email);
  }, [register, params, location.state]);

  async function resendVerification() {
    const target = (pendingEmail.trim() || email).trim();
    if (!target) {
      notify("Enter your email address first.", "warning");
      return;
    }
    setResending(true);
    try {
      const result = await authApi.resendVerification(target);
      notify(result?.message || "Verification email sent.", "success");
    } catch (error) {
      notify(error.response?.data?.message || "Unable to resend the verification email.", "error");
    } finally {
      setResending(false);
    }
  }

  async function submit(e) {
    e.preventDefault();

    if (register) {
      if (!name.trim()) return notify("Please enter your full name.", "warning");
      const policy = passwordPolicyError(password);
      if (policy) return notify(policy, "warning");
      if (password !== confirm) return notify("Passwords do not match.", "error");
    }

    setLoading(true);

    try {
      if (register) {
        const result = await authApi.register({ name: name.trim(), email: email.trim(), password });
        localStorage.setItem("ca_onboarding_registered_email", email.trim().toLowerCase());
        if (result?.verificationRequired === false) {
          // Email verification is off: go straight to sign in with the email filled in.
          notify(result.message || "Account created. You can now sign in.", "success");
          navigate("/login", { state: { email: email.trim() } });
          return;
        }
        setPendingEmail(email.trim());
        setRegistered(true);
        notify(result?.message || "Account created. Check your inbox to verify your email.", "success");
        return;
      }

      const response = await authApi.login({ email: email.trim(), password });

      if (response?.twoFactorRequired) {
        setChallenge(response.challengeToken);
        return;
      }

      completeLogin(response);
    } catch (error) {
      if (error.response?.data?.errorCode === "ERR_EMAIL_NOT_VERIFIED") {
        setPendingEmail(email.trim());
      }
      notify(
        error.response?.data?.message ||
        "Authentication failed. Check your details.",
        "error"
      );
    } finally {
      setLoading(false);
    }
  }

  function completeLogin(response) {
    const token = typeof response === "string"
      ? response
      : response?.token || response?.data?.token || response?.data;

    if (!token || typeof token !== "string") {
      notify("Authentication token was not returned by the server.", "error");
      return;
    }

    localStorage.setItem("ca_token", token);
    const normalizedEmail = email.trim().toLowerCase();
    const current = { name: normalizedEmail.split("@")[0], email: normalizedEmail };
    // First login after sign-up + verification shows the onboarding dialog once.
    if (localStorage.getItem("ca_onboarding_registered_email") === normalizedEmail) {
      sessionStorage.setItem("ca_onboarding_pending_email", normalizedEmail);
      localStorage.removeItem("ca_onboarding_registered_email");
    } else {
      sessionStorage.removeItem("ca_onboarding_pending_email");
    }
    localStorage.setItem("ca_user", JSON.stringify(current));
    setUser(current);

    navigate("/dashboard");
    notify("Login successful!", "success");
  }

  return (
    <div className="auth-screen">
      <Link className="auth-brand" to="/">
        <i><Code2 size={18} /></i>
        <b>Code Architect</b>
      </Link>

      <section className="auth-promo">
        <span className="pill">
          <Sparkles size={13} /> AI-Powered Development Platform
        </span>

        <h1>
          Build. Test. Deploy.
          <br />
          <em>Applications with AI</em>
        </h1>

        <p>
          Turn your ideas into production-ready applications with AI — from
          planning and code generation to deployment, all in one platform.
        </p>

        <div className="promo-illustration">
          <i><Code2 /></i>
          <span><Sparkles size={14} /> AI Code Generation</span>
          <span><Cloud size={14} /> Deployment Ready</span>
        </div>

        <div className="hero-checks">
          <span><CheckCircle2 /> Generate Code</span>
          <span><CheckCircle2 /> Test Automatically</span>
        </div>
      </section>

      <section className="auth-card">
        <div className="auth-tabs">
          <Link className={!register ? "active" : ""} to="/login">
            Login
          </Link>
          <Link className={register ? "active" : ""} to="/register">
            Sign Up
          </Link>
        </div>

        {challenge ? (
          <TwoFactorForm
            challengeToken={challenge}
            onToken={token => { setChallenge(null); completeLogin(token); }}
            onCancel={() => setChallenge(null)}
          />
        ) : registered ? (
          <div className="auth-verify-panel">
            <div className="recovery-icon success"><MailCheck size={26} /></div>
            <h1>Verify your email</h1>
            <p>
              We sent a verification link to <b>{pendingEmail}</b>. Open it to activate your
              account — the link expires in 24 hours.
            </p>
            <button className="button primary full-width" type="button" onClick={resendVerification} disabled={resending}>
              {resending ? <Loader2 size={15} className="spin" /> : null}
              {resending ? "Sending…" : "Resend verification email"}
            </button>
            <p className="auth-switch">
              Already verified? <Link to="/login">Login</Link>
            </p>
          </div>
        ) : (<>
        <h1>{register ? "Create Your Account" : "Welcome Back!"}</h1>

        <p>
          {register
            ? "Sign up to start building applications."
            : "Login to your Code Architect account."}
        </p>

        {!register && pendingEmail && (
          <div className="auth-inline-notice">
            <MailCheck size={16} />
            <div>
              <b>Email not verified</b>
              <span>Check your inbox for the verification link, or send a new one.</span>
              {!pendingEmail.trim() && (
                <input type="email" placeholder="Your account email" value={email} onChange={e => setEmail(e.target.value)} />
              )}
            </div>
            <button type="button" onClick={resendVerification} disabled={resending}>
              {resending ? "Sending…" : "Resend"}
            </button>
          </div>
        )}

        <form onSubmit={submit}>
          {register && (
            <label>
              Full Name
              <input
                required
                value={name}
                onChange={e => setName(e.target.value)}
                placeholder="Enter your full name"
              />
            </label>
          )}

          <label>
            Email Address
            <input
              type="email"
              required
              value={email}
              onChange={e => setEmail(e.target.value)}
              placeholder="Enter your email"
            />
          </label>

          <label>
            Password
            <div className="password-field">
              <input
                type={show ? "text" : "password"}
                minLength="8"
                required
                value={password}
                onChange={e => setPassword(e.target.value)}
                placeholder={register ? "At least 8 characters, a letter and a number" : "Enter your password"}
                autoComplete={register ? "new-password" : "current-password"}
              />

              <button type="button" onClick={() => setShow(v => !v)}>
                {show ? <EyeOff /> : <Eye />}
              </button>
            </div>
          </label>

          {register && <PasswordStrength value={password} />}

          {register && (
            <label>
              Confirm Password
              <input
                type="password"
                required
                value={confirm}
                onChange={e => setConfirm(e.target.value)}
                placeholder="Confirm your password"
              />
            </label>
          )}

          {!register && (
            <div className="auth-options">
              <label><input type="checkbox" /> Remember me</label>
              <Link to="/forgot-password">Forgot password?</Link>
            </div>
          )}

          <button
            className="button primary full-width"
            type="submit"
            disabled={loading}
          >
            {loading ? "Please wait…" : register ? "Sign Up" : "Login"}
            <span>→</span>
          </button>
        </form>

        <div className="auth-separator">Or continue with</div>

        <div className="social-row">
          {[["github", "◉ GitHub"], ["google", "G Google"]].map(([provider, label]) => (
            <button
              key={provider}
              className="social-button"
              type="button"
              disabled={!providers[provider]}
              title={providers[provider] ? `Continue with ${provider}` : "Not configured on this server"}
              onClick={() => window.location.assign(authApi.oauthStartUrl(provider))}
            >
              {label}
            </button>
          ))}
        </div>

        <p className="auth-switch">
          {register
            ? "Already have an account?"
            : "Don't have an account?"}
          {" "}
          <Link to={register ? "/login" : "/register"}>
            {register ? "Login" : "Sign Up"}
          </Link>
        </p>
        </>)}
      </section>
    </div>
  );
}
