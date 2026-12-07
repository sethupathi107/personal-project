
import React, { useEffect, useRef, useState } from "react";
import {
  UserRound,
  Pencil,
  Check,
  X,
  Mail,
  ShieldCheck,
  Sparkles,
  Github,
  Triangle,
  Eye,
  EyeOff,
  Camera,
  LockKeyhole,
  RefreshCw,
  Gauge,
  KeyRound,
  Server
} from "lucide-react";
import { useSearchParams } from "react-router-dom";
import PasswordStrength, { passwordPolicyError } from "../components/PasswordStrength";
import { TwoFactorSettings, AlertSettings, AiUsageCard, LinkedAccounts } from "../components/AccountExtras";

import PageHeader from "../components/PageHeader";
import { useApp } from "../context/AppContext";
import { profileApi, credentialApi } from "../services/api";

const initialCredentials = {
  geminiKey: "",
  githubToken: "",
  vercelToken: "",
  renderApiKey: ""
};

function IntegrationCard({
  title,
  description,
  icon: Icon,
  connected,
  editing,
  onEdit,
  highlighted,
  children
}) {
  return (
    <section className={`account-card ${highlighted ? "account-highlight" : ""}`} id={`settings-${title.split(" ").pop().toLowerCase()}`}>
      <div className="account-card-header">
        <div className="account-integration-icon">
          <Icon size={21} />
        </div>

        <div className="account-card-title">
          <h3>{title}</h3>
          <p>{description}</p>
        </div>

        <span className={connected ? "connection-status connected" : "connection-status"}>
          <i />
          {connected ? "Configured" : "Not configured"}
        </span>

        {!editing && (
          <button
            className="icon-edit-button"
            onClick={onEdit}
            title={`Edit ${title}`}
            aria-label={`Edit ${title}`}
          >
            <Pencil size={16} />
          </button>
        )}
      </div>

      {children}
    </section>
  );
}

export default function Settings() {
  const { user, setUser, notify, clearLimitNotice } = useApp();
  const [params] = useSearchParams();
  const highlight = params.get("highlight");

  const [aiTokens, setAiTokens] = useState("");
  const [savingTokens, setSavingTokens] = useState(false);
  const [emailVerified, setEmailVerified] = useState(true);
  const [accountInfo, setAccountInfo] = useState({});

  const [passwordForm, setPasswordForm] = useState({ current: "", next: "", confirm: "" });
  const [savingPassword, setSavingPassword] = useState(false);
  const [showPasswords, setShowPasswords] = useState(false);

  const [loading, setLoading] = useState(true);
  const [savingProfile, setSavingProfile] = useState(false);
  const [savingCredentials, setSavingCredentials] = useState(false);

  const [profile, setProfile] = useState({
    name: user?.name || "",
    email: user?.email || ""
  });

  const [profileDraft, setProfileDraft] = useState({
    name: user?.name || ""
  });

  const [profileEditing, setProfileEditing] = useState(false);

  const [profilePicture, setProfilePicture] = useState(
    localStorage.getItem("ca_profile_picture") || ""
  );

  const [credentials, setCredentials] = useState(initialCredentials);
  const [connectionStatus, setConnectionStatus] = useState({
    gemini: false,
    github: false,
    vercel: false,
    render: false
  });

  const [editingIntegration, setEditingIntegration] = useState(null);
  const [visibleFields, setVisibleFields] = useState({});
  const fileInputRef = useRef(null);

  useEffect(() => {
    let active = true;

    async function loadSettings() {
      setLoading(true);

      try {
        const [profileResult, credentialResult] = await Promise.all([
          profileApi.get(),
          credentialApi.status()
        ]);

        if (!active) return;

        const loadedProfile = {
          name: profileResult?.name || user?.name || "",
          email: profileResult?.email || user?.email || ""
        };

        setProfile(loadedProfile);
        setProfileDraft({ name: loadedProfile.name });
        setAiTokens(profileResult?.aiMaxOutputTokens ? String(profileResult.aiMaxOutputTokens) : "");
        setEmailVerified(profileResult?.emailVerified !== false);
        setAccountInfo(profileResult || {});

        // Supports common status property names returned by the backend.
        setConnectionStatus({
          gemini: Boolean(
            credentialResult?.geminiConnected ??
            credentialResult?.geminiConfigured ??
            credentialResult?.gemini
          ),
          github: Boolean(
            credentialResult?.githubConnected ??
            credentialResult?.githubConfigured ??
            credentialResult?.github
          ),
          vercel: Boolean(
            credentialResult?.vercelConnected ??
            credentialResult?.vercelConfigured ??
            credentialResult?.vercel
          ),
          render: Boolean(credentialResult?.render)
        });
      } catch (error) {
        console.error("Settings loading failed:", error);
        notify("Unable to load all account settings.");
      } finally {
        if (active) setLoading(false);
      }
    }

    loadSettings();

    return () => {
      active = false;
    };
  }, []);

  // Arrived from the AI limit notice: scroll to and highlight the field to change.
  useEffect(() => {
    if (loading || !highlight) return;
    if (highlight === "gemini") setEditingIntegration("gemini");
    const target = document.getElementById(highlight === "tokens" ? "settings-ai-tokens" : `settings-${highlight}`);
    target?.scrollIntoView({ behavior: "smooth", block: "center" });
    target?.querySelector("input")?.focus({ preventScroll: true });
  }, [loading, highlight]);

  const saveAiTokens = async event => {
    event.preventDefault();
    const value = aiTokens.trim() === "" ? 0 : Number(aiTokens);
    if (value !== 0 && (!Number.isInteger(value) || value < 2048 || value > 65536)) {
      notify("AI output token limit must be a whole number between 2,048 and 65,536.", "warning");
      return;
    }
    try {
      setSavingTokens(true);
      await profileApi.update({ aiMaxOutputTokens: value });
      clearLimitNotice(["ERR_AI_TOKEN_LIMIT"]);
      notify(value ? "AI output token limit saved." : "AI output token limit reset to default.", "success");
    } catch (error) {
      notify(error.response?.data?.message || "Unable to save the AI output token limit.", "error");
    } finally {
      setSavingTokens(false);
    }
  };

  const changePassword = async event => {
    event.preventDefault();
    const { current, next, confirm } = passwordForm;
    if (!current) return notify("Enter your current password.", "warning");
    const policy = passwordPolicyError(next);
    if (policy) return notify(policy, "warning");
    if (next !== confirm) return notify("New passwords do not match.", "error");
    if (next === current) return notify("New password must be different from the current password.", "warning");

    try {
      setSavingPassword(true);
      const result = await profileApi.changePassword({ currentPassword: current, newPassword: next });
      // Other sessions are revoked server-side; keep this one with the fresh token.
      if (result?.token) localStorage.setItem("ca_token", result.token);
      setPasswordForm({ current: "", next: "", confirm: "" });
      notify(result?.message || "Password changed successfully.", "success");
    } catch (error) {
      notify(error.response?.data?.message || "Unable to change password.", "error");
    } finally {
      setSavingPassword(false);
    }
  };

  const updateProfileDraft = value => {
    setProfileDraft(current => ({
      ...current,
      ...value
    }));
  };

  const saveProfile = async () => {
    if (!profileDraft.name.trim()) {
      notify("Please enter your full name.");
      return;
    }

    try {
      setSavingProfile(true);

      const result = await profileApi.update({
        name: profileDraft.name.trim()
      });

      const updatedProfile = {
        name: result?.name || profileDraft.name.trim(),
        email: result?.email || profile.email
      };

      setProfile(updatedProfile);
      setProfileDraft({ name: updatedProfile.name });

      const updatedUser = {
        ...(user || {}),
        ...updatedProfile
      };

      setUser(updatedUser);
      localStorage.setItem("ca_user", JSON.stringify(updatedUser));

      setProfileEditing(false);
      notify("Profile updated successfully.");
    } catch (error) {
      console.error("Profile update failed:", error);
      notify(
        error.response?.data?.message || "Unable to update profile."
      );
    } finally {
      setSavingProfile(false);
    }
  };

  const cancelProfileEdit = () => {
    setProfileDraft({ name: profile.name });
    setProfileEditing(false);
  };

  const handlePictureChange = event => {
    const file = event.target.files?.[0];

    if (!file) return;

    if (!file.type.startsWith("image/")) {
      notify("Please select an image file.");
      return;
    }

    if (file.size > 2 * 1024 * 1024) {
      notify("Profile picture must be smaller than 2 MB.");
      return;
    }

    const reader = new FileReader();

    reader.onload = () => {
      const image = reader.result;

      setProfilePicture(image);
      localStorage.setItem("ca_profile_picture", image);
      notify("Profile picture updated in this browser.");
    };

    reader.readAsDataURL(file);
    event.target.value = "";
  };

  const openIntegrationEditor = integration => {
    setCredentials(initialCredentials);
    setEditingIntegration(integration);
    setVisibleFields({});
  };

  const cancelIntegrationEdit = () => {
    setCredentials(initialCredentials);
    setEditingIntegration(null);
    setVisibleFields({});
  };

  const saveIntegration = async () => {
    const hasValue =
      (editingIntegration === "gemini" && credentials.geminiKey.trim()) ||
      (editingIntegration === "github" && credentials.githubToken.trim()) ||
      (editingIntegration === "vercel" && credentials.vercelToken.trim()) ||
      (editingIntegration === "render" && credentials.renderApiKey.trim());

    if (!hasValue) {
      notify("Enter a token before saving.");
      return;
    }

    const payload = {};

    if (editingIntegration === "gemini") {
      payload.geminiKey = credentials.geminiKey.trim();
    }

    if (editingIntegration === "github") {
      payload.githubToken = credentials.githubToken.trim();
    }

    if (editingIntegration === "vercel") {
      payload.vercelToken = credentials.vercelToken.trim();
    }

    if (editingIntegration === "render") {
      payload.renderApiKey = credentials.renderApiKey.trim();
    }

    try {
      setSavingCredentials(true);

      await credentialApi.save(payload);

      const result = await credentialApi.status();

      setConnectionStatus({
        gemini: Boolean(
          result?.geminiConnected ?? result?.geminiConfigured ?? result?.gemini
        ),
        github: Boolean(
          result?.githubConnected ?? result?.githubConfigured ?? result?.github
        ),
        vercel: Boolean(
          result?.vercelConnected ?? result?.vercelConfigured ?? result?.vercel
        ),
        render: Boolean(result?.render)
      });

      if (editingIntegration === "gemini") clearLimitNotice(["ERR_AI_QUOTA", "ERR_AI_KEY"]);
      setCredentials(initialCredentials);
      setEditingIntegration(null);
      notify("Integration credential saved securely.", "success");
    } catch (error) {
      console.error("Credential update failed:", error);
      notify(
        error.response?.data?.message ||
        "Unable to save integration credential."
      );
    } finally {
      setSavingCredentials(false);
    }
  };

  const toggleVisibility = field => {
    setVisibleFields(current => ({
      ...current,
      [field]: !current[field]
    }));
  };

  const renderCredentialEditor = (integration, field, placeholder) => {
    if (editingIntegration !== integration) return null;

    return (
      <div className="integration-editor">
        <label className="account-label" htmlFor={field}>
          Access token
        </label>

        <div className="credential-input-wrap">
          <LockKeyhole size={16} />

          <input
            id={field}
            type={visibleFields[field] ? "text" : "password"}
            value={credentials[field]}
            onChange={event =>
              setCredentials(current => ({
                ...current,
                [field]: event.target.value
              }))
            }
            placeholder={placeholder}
            autoComplete="new-password"
          />

          <button
            type="button"
            className="credential-visibility"
            onClick={() => toggleVisibility(field)}
            aria-label={visibleFields[field] ? "Hide token" : "Show token"}
          >
            {visibleFields[field] ? <EyeOff size={16} /> : <Eye size={16} />}
          </button>
        </div>

        <p className="account-help">
          Your token is stored encrypted by the backend. It will not be displayed again.
        </p>

        <div className="account-actions">
          <button
            className="button secondary"
            onClick={cancelIntegrationEdit}
            disabled={savingCredentials}
          >
            Cancel
          </button>

          <button
            className="button primary"
            onClick={saveIntegration}
            disabled={savingCredentials}
          >
            <Check size={14} />
            {savingCredentials ? "Saving..." : "Save token"}
          </button>
        </div>
      </div>
    );
  };

  return (
    <>
      <PageHeader
        title="Account Settings"
        description="Manage your personal information, security and connected services."
      />

      <div className="account-settings">
        <div className="account-settings-intro">
          <div>
            <span className="account-eyebrow">ACCOUNT MANAGEMENT</span>
            <h2>Personal details & integrations</h2>
            <p>Review your account information and manage your connected developer tools.</p>
          </div>

          <div className="account-security-note">
            <ShieldCheck size={18} />
            <span>
              <b>Your account is protected</b>
              <small>Integration credentials are encrypted by the backend.</small>
            </span>
          </div>
        </div>

        {loading ? (
          <div className="account-loading">
            <RefreshCw size={18} className="account-spin" />
            Loading account settings...
          </div>
        ) : (
          <>
            <section className="account-card">
              <div className="account-section-heading">
                <div>
                  <span className="account-eyebrow">YOUR ACCOUNT</span>
                  <h3>Personal information</h3>
                  <p>Manage the details associated with your Code Architect account.</p>
                </div>

                {!profileEditing && (
                  <button
                    className="account-edit-button"
                    onClick={() => setProfileEditing(true)}
                  >
                    <Pencil size={14} />
                    Edit profile
                  </button>
                )}
              </div>

              <div className="account-profile">
                <div className="account-avatar-wrap">
                  {profilePicture ? (
                    <img src={profilePicture} alt="Profile" className="account-avatar" />
                  ) : (
                    <div className="account-avatar account-avatar-placeholder">
                      <UserRound size={30} />
                    </div>
                  )}

                  <button
                    className="account-camera-button"
                    onClick={() => fileInputRef.current?.click()}
                    title="Change profile picture"
                    aria-label="Change profile picture"
                  >
                    <Camera size={14} />
                  </button>

                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    hidden
                    onChange={handlePictureChange}
                  />
                </div>

                <div className="account-profile-summary">
                  <h3>{profile.name || "Your name"}</h3>
                  <p>{profile.email || "No email address"}</p>
                  <span className="account-member-label">
                    <ShieldCheck size={12} />
                    Code Architect account
                  </span>
                </div>
              </div>

              <div className="account-fields">
                <div className="account-field">
                  <label className="account-label">Full name</label>

                  {profileEditing ? (
                    <input
                      className="account-input"
                      value={profileDraft.name}
                      onChange={event =>
                        updateProfileDraft({ name: event.target.value })
                      }
                      placeholder="Enter your full name"
                    />
                  ) : (
                    <div className="account-readonly-value">
                      {profile.name || "Not provided"}
                    </div>
                  )}
                </div>

                <div className="account-field">
                  <label className="account-label">Email address</label>
                  <div className="account-readonly-value account-email-value">
                    <Mail size={15} />
                    {profile.email || "Not available"}
                    <span>{emailVerified ? "Verified account email" : "Email not verified"}</span>
                  </div>
                </div>
              </div>

              {profileEditing && (
                <div className="account-actions">
                  <button
                    className="button secondary"
                    onClick={cancelProfileEdit}
                    disabled={savingProfile}
                  >
                    <X size={14} />
                    Cancel
                  </button>

                  <button
                    className="button primary"
                    onClick={saveProfile}
                    disabled={savingProfile}
                  >
                    <Check size={14} />
                    {savingProfile ? "Saving..." : "Save changes"}
                  </button>
                </div>
              )}
            </section>

            <div className="account-section-title">
              <div>
                <span className="account-eyebrow">DEVELOPER SERVICES</span>
                <h2>Connected integrations</h2>
                <p>Manage the API credentials used by your development workflow.</p>
              </div>
            </div>

            <div className="account-integrations">
              <IntegrationCard
                title="Google Gemini"
                description="AI-powered code generation and assistance."
                icon={Sparkles}
                connected={connectionStatus.gemini}
                editing={editingIntegration === "gemini"}
                onEdit={() => openIntegrationEditor("gemini")}
                highlighted={highlight === "gemini"}
              >
                {editingIntegration === "gemini" ? (
                  renderCredentialEditor(
                    "gemini",
                    "geminiKey",
                    "Enter your Gemini API key"
                  )
                ) : (
                  <div className="account-token-summary">
                    <LockKeyhole size={15} />
                    <span>
                      {connectionStatus.gemini
                        ? "API key securely stored"
                        : "No API key configured"}
                    </span>
                  </div>
                )}

                <form
                  id="settings-ai-tokens"
                  className={`ai-token-field ${highlight === "tokens" ? "account-highlight" : ""}`}
                  onSubmit={saveAiTokens}
                >
                  <label className="account-label" htmlFor="ai-token-input">AI output token limit</label>
                  <div className="ai-token-row">
                    <div className="credential-input-wrap">
                      <Gauge size={16} />
                      <input
                        id="ai-token-input"
                        type="number"
                        min={2048}
                        max={65536}
                        step={1024}
                        value={aiTokens}
                        onChange={event => setAiTokens(event.target.value)}
                        placeholder="Default (auto)"
                      />
                    </div>
                    <button className="button primary" disabled={savingTokens}>
                      <Check size={14} />
                      {savingTokens ? "Saving..." : "Save"}
                    </button>
                  </div>
                  <p className="account-help">Raise this if AI responses get cut off. Leave empty for the default.</p>
                </form>
              </IntegrationCard>

              <IntegrationCard
                title="GitHub"
                description="Connect repositories and push generated projects."
                icon={Github}
                connected={connectionStatus.github}
                editing={editingIntegration === "github"}
                onEdit={() => openIntegrationEditor("github")}
                highlighted={highlight === "github"}
              >
                {editingIntegration === "github" ? (
                  renderCredentialEditor(
                    "github",
                    "githubToken",
                    "Enter your GitHub personal access token"
                  )
                ) : (
                  <div className="account-token-summary">
                    <LockKeyhole size={15} />
                    <span>
                      {connectionStatus.github
                        ? "Personal access token securely stored"
                        : "No GitHub token configured"}
                    </span>
                  </div>
                )}
              </IntegrationCard>

              <IntegrationCard
                title="Vercel"
                description="Deploy your generated applications to Vercel."
                icon={Triangle}
                connected={connectionStatus.vercel}
                editing={editingIntegration === "vercel"}
                onEdit={() => openIntegrationEditor("vercel")}
                highlighted={highlight === "vercel"}
              >
                {editingIntegration === "vercel" ? (
                  renderCredentialEditor(
                    "vercel",
                    "vercelToken",
                    "Enter your Vercel access token"
                  )
                ) : (
                  <div className="account-token-summary">
                    <LockKeyhole size={15} />
                    <span>
                      {connectionStatus.vercel
                        ? "Access token securely stored"
                        : "No Vercel token configured"}
                    </span>
                  </div>
                )}
              </IntegrationCard>

              <IntegrationCard
                title="Render"
                description="Manage Spring Boot backends hosted on Render."
                icon={Server}
                connected={connectionStatus.render}
                editing={editingIntegration === "render"}
                onEdit={() => openIntegrationEditor("render")}
                highlighted={highlight === "render"}
              >
                {editingIntegration === "render" ? (
                  renderCredentialEditor(
                    "render",
                    "renderApiKey",
                    "Enter your Render API key"
                  )
                ) : (
                  <div className="account-token-summary">
                    <LockKeyhole size={15} />
                    <span>
                      {connectionStatus.render
                        ? "API key securely stored"
                        : "No Render API key configured"}
                    </span>
                  </div>
                )}
              </IntegrationCard>
            </div>

            <AiUsageCard />

            <div className="account-section-title">
              <div>
                <span className="account-eyebrow">NOTIFICATIONS</span>
                <h2>Alerts</h2>
                <p>Choose how you hear about deployments.</p>
              </div>
            </div>

            <AlertSettings emailEnabled={accountInfo.deployEmailAlerts} slackConfigured={accountInfo.slackConfigured} />

            <div className="account-section-title">
              <div>
                <span className="account-eyebrow">SECURITY</span>
                <h2>Change password</h2>
                <p>Changing your password signs you out of every other device.</p>
              </div>
            </div>

            <form className="account-card password-card" onSubmit={changePassword}>
              <div className="password-grid">
                <label className="account-field">
                  <span className="account-label">Current password</span>
                  <div className="credential-input-wrap">
                    <LockKeyhole size={16} />
                    <input
                      type={showPasswords ? "text" : "password"}
                      value={passwordForm.current}
                      onChange={event => setPasswordForm(f => ({ ...f, current: event.target.value }))}
                      autoComplete="current-password"
                    />
                  </div>
                </label>
                <label className="account-field">
                  <span className="account-label">New password</span>
                  <div className="credential-input-wrap">
                    <KeyRound size={16} />
                    <input
                      type={showPasswords ? "text" : "password"}
                      value={passwordForm.next}
                      onChange={event => setPasswordForm(f => ({ ...f, next: event.target.value }))}
                      autoComplete="new-password"
                    />
                  </div>
                  <PasswordStrength value={passwordForm.next} />
                </label>
                <label className="account-field">
                  <span className="account-label">Confirm new password</span>
                  <div className="credential-input-wrap">
                    <KeyRound size={16} />
                    <input
                      type={showPasswords ? "text" : "password"}
                      value={passwordForm.confirm}
                      onChange={event => setPasswordForm(f => ({ ...f, confirm: event.target.value }))}
                      autoComplete="new-password"
                    />
                  </div>
                </label>
              </div>
              <div className="account-actions">
                <button type="button" className="button secondary" onClick={() => setShowPasswords(v => !v)}>
                  {showPasswords ? <EyeOff size={14} /> : <Eye size={14} />}
                  {showPasswords ? "Hide" : "Show"}
                </button>
                <button className="button primary" disabled={savingPassword}>
                  <Check size={14} />
                  {savingPassword ? "Updating..." : "Update password"}
                </button>
              </div>
            </form>

            <TwoFactorSettings enabled={accountInfo.twoFactorEnabled} />
            <LinkedAccounts githubLinked={accountInfo.githubLinked} googleLinked={accountInfo.googleLinked} />

            <div className="account-footer-note">
              <ShieldCheck size={17} />
              <span>
                <b>Credential security</b>
                <small>
                  Tokens are sent over your authenticated API connection and encrypted
                  before being stored. Never share your access tokens with anyone.
                </small>
              </span>
            </div>
          </>
        )}
      </div>
    </>
  );
}
