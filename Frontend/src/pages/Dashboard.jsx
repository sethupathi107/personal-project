
import { credentialApi, profileApi } from "../services/api";
import "./DashboardOnboarding.css";
import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  PROJECT_STATUS,
  normalizeProjectStatus,
  getProjectStatusLabel
} from "../constants/projectStatus";
import {
  Plus,
  Sparkles,
  Github,
  Triangle,
  ArrowUpRight,
  FolderKanban,
  Activity,
  Code2,
  Rocket,
  User,
  Eye,
  EyeOff,
  ShieldCheck,
  Upload,
  X
} from "lucide-react";
import PageHeader from "../components/PageHeader";
import { useApp } from "../context/AppContext";

export default function Dashboard() {
  const { user, projects = [] } = useApp();

  // Integration status
  const [integrationStatus, setIntegrationStatus] = useState({
    gemini: false,
    github: false,
    vercel: false
  });

  const [loadingIntegrations, setLoadingIntegrations] = useState(true);

  useEffect(() => {
    let active = true;

    const loadIntegrationStatus = async () => {
      try {
        const result = await credentialApi.status();

        if (!active) return;

        setIntegrationStatus({
          gemini: Boolean(
            result?.geminiConnected ??
            result?.geminiConfigured ??
            result?.gemini
          ),
          github: Boolean(
            result?.githubConnected ??
            result?.githubConfigured ??
            result?.github
          ),
          vercel: Boolean(
            result?.vercelConnected ??
            result?.vercelConfigured ??
            result?.vercel
          )
        });
      } catch (error) {
        console.error(
          "Failed to load integration status:",
          error
        );
      } finally {
        if (active) {
          setLoadingIntegrations(false);
        }
      }
    };

    loadIntegrationStatus();

    return () => {
      active = false;
    };
  }, []);

  // Show onboarding only when Auth.jsx marks a successful registration.
  // Re-check on mount and whenever the authenticated email becomes available.
  const [showSetup, setShowSetup] = useState(() => {
    const pendingEmail = sessionStorage.getItem("ca_onboarding_pending_email");
    const storedUser = JSON.parse(localStorage.getItem("ca_user") || "null");
    return Boolean(
      pendingEmail &&
      storedUser?.email &&
      pendingEmail === storedUser.email.trim().toLowerCase()
    );
  });

  useEffect(() => {
    const pendingEmail = sessionStorage.getItem("ca_onboarding_pending_email");
    const currentEmail = user?.email?.trim().toLowerCase();

    setShowSetup(Boolean(pendingEmail && currentEmail && pendingEmail === currentEmail));
  }, [user?.email]);

  const [showKeys, setShowKeys] = useState({});
  const [profileImage, setProfileImage] = useState(null);
  const [savingSetup, setSavingSetup] = useState(false);

  const [form, setForm] = useState({
    fullName: user?.name || "",
    geminiKey: "",
    githubToken: "",
    vercelToken: ""
  });

  const [message, setMessage] = useState("");

  // The profile (real name) loads after mount; don't let the setup form keep the email-prefix placeholder.
  useEffect(() => {
    if (user?.name) setForm(prev => ({ ...prev, fullName: user.name }));
  }, [user?.name]);

  // Update form fields
  const updateField = (e) => {
    setForm({
      ...form,
      [e.target.name]: e.target.value
    });
  };

  // Show/hide API tokens
  const toggleVisibility = (field) => {
    setShowKeys(prev => ({
      ...prev,
      [field]: !prev[field]
    }));
  };

  // Complete workspace setup
  const completeSetup = async (e) => {
    e.preventDefault();

    // Only the name is required; each integration can be connected later in Settings.
    const requiredFields = [
      ["fullName", "full name"]
    ];

    const missingField = requiredFields.find(
      ([field]) => !String(form[field] ?? "").trim()
    );

    if (missingField) {
      const [field, label] = missingField;
      setMessage(`Please enter your ${label}. This field is required.`);

      // Focus the first missing field so the user can complete it immediately.
      const missingInput = document.querySelector(
        `.onboarding-modal [name="${field}"]`
      );
      missingInput?.focus();
      return;
    }

    setSavingSetup(true);
    setMessage("");

    try {
      const credentials = {
        geminiKey: form.geminiKey.trim(),
        githubToken: form.githubToken.trim(),
        vercelToken: form.vercelToken.trim()
      };

      await profileApi.update({ name: form.fullName.trim() });
      if (credentials.geminiKey || credentials.githubToken || credentials.vercelToken) {
        await credentialApi.save(credentials);
      }

      const updatedUser = {
        ...user,
        name: form.fullName.trim()
      };

      localStorage.setItem(
        "ca_user",
        JSON.stringify(updatedUser)
      );

      // Consume the one-time registration marker only after setup is saved.
      sessionStorage.removeItem("ca_onboarding_pending_email");

      setForm(prev => ({
        ...prev,
        geminiKey: "",
        githubToken: "",
        vercelToken: ""
      }));

      setShowSetup(false);
      window.location.reload();

    } catch (error) {
      console.error("Onboarding error:", error);

      setMessage(
        error.response?.data?.message ||
        "Unable to save your credentials. Please check your backend and try again."
      );

    } finally {
      setSavingSetup(false);
    }
  };

  

  // Sort projects by newest creation date
  const recentProjects = [...projects].sort((a, b) => {
    const dateA = Date.parse(
      a.createdAt || a.updatedAt || ""
    ) || 0;

    const dateB = Date.parse(
      b.createdAt || b.updatedAt || ""
    ) || 0;

    return (
      dateB - dateA ||
      Number(b.id || 0) - Number(a.id || 0)
    );
  });

  // Successfully generated projects
  
const completedProjects = projects.filter(project => {

    const status = normalizeProjectStatus(project.status);

    return [
        PROJECT_STATUS.GENERATED,
        PROJECT_STATUS.PUSHED,
        PROJECT_STATUS.DEPLOYED
    ].includes(status);

}).length;


  // Projects successfully pushed to GitHub
  const githubPushedProjects = projects.filter(project =>
    project.githubStatus === "PUSHED" ||
    Boolean(String(project.githubUrl || project.github_url || "").trim())
  ).length;

  // Live deployments
  const liveDeployments = projects.filter(project =>
    Boolean(String(project.liveUrl || project.live_url || "").trim())
  ).length;

  // Dashboard statistics
  const stats = [
    [
      FolderKanban,
      "Total Projects",
      projects.length,
      "All your projects"
    ],
    [
      Code2,
      "Completed Projects",
      completedProjects,
      "Successfully completed"
    ],
    [
      Github,
      "GitHub Pushed",
      githubPushedProjects,
      "Projects with GitHub repositories"
    ],
    [
      Rocket,
      "Live Deployments",
      liveDeployments,
      "Projects with live URLs"
    ]
  ];

  // Credential input field
  const credentialField = (
    label,
    name,
    placeholder
  ) => (
    <div className="onboarding-field">
      <label htmlFor={`onboarding-${name}`}>
        {label} <small>(optional)</small>
      </label>

      <div className="onboarding-password">
        <input
          type={showKeys[name] ? "text" : "password"}
          id={`onboarding-${name}`}
          name={name}
          value={form[name]}
          onChange={updateField}
          placeholder={placeholder}
          autoComplete="off"
        />

        <button
          type="button"
          onClick={() => toggleVisibility(name)}
          aria-label="Toggle token visibility"
        >
          {showKeys[name]
            ? <EyeOff size={17} />
            : <Eye size={17} />
          }
        </button>
      </div>
    </div>
  );

  return (
    <>
      {/* Dashboard Header */}
      <PageHeader
        title={`Welcome back, ${
          user?.name?.split(" ")[0] || "User"
        }`}
        description="What are we building today?"
        action={
          <span className="status-pill">
            <i /> Workspace Active
          </span>
        }
      />

      {/* Dashboard Hero */}
      <section className="dashboard-hero">
        <div>
          <small>YOUR AI DEVELOPMENT PARTNER</small>

          <h2>Your next idea starts here.</h2>

          <p>
            Generate, test and deploy applications with AI.
          </p>

          <Link
            className="button light"
            to="/create-project"
          >
            <Sparkles size={15} />
            Create New Project
            <ArrowUpRight size={14} />
          </Link>
        </div>

        <div className="hero-rocket">
          <div className="orbit" />
          <Code2 size={75} />
          <Rocket size={35} />
          <Sparkles />
        </div>
      </section>

      {/* Dashboard Statistics */}
      <div className="stats-grid">
        {stats.map(([Icon, title, value, desc]) => (
          <div className="stat-card" key={title}>
            <div className="stat-label">
              <Icon size={16} />
              <span>{title}</span>
            </div>

            <h2>{value}</h2>

            <small>{desc}</small>
          </div>
        ))}
      </div>

      {/* Dashboard Content */}
      <div className="dashboard-grid">

        {/* Recent Projects */}
        <section className="panel recent-panel">
          <div className="panel-heading">
            <div>
              <h3>Recent Projects</h3>

              <p>
                Continue working on your latest applications
              </p>
            </div>

            <Link to="/projects">
              View All <ArrowUpRight size={13} />
            </Link>
          </div>

          {recentProjects.length > 0 ? (
            recentProjects.slice(0, 4).map((p, i) => (
              <Link
                className="project-row"
                to={`/projects/${p.id}/workspace`}
                key={p.id}
              >
                <i className={`project-icon color-${i % 3}`}>
                  <Code2 size={17} />
                </i>

                <span>
                  <b>{p.name}</b>

                  <small>
                    {p.description ||
                      "Full-stack application"}
                  </small>
                </span>

                <label className="badge green">
                  {getProjectStatusLabel(p.status)}
                </label>

                <ArrowUpRight size={14} />
              </Link>
            ))
          ) : (
            <p>
              No projects yet. Create your first project
              to get started.
            </p>
          )}
        </section>

        {/* Right Column */}
        <div className="right-column">

          {/* Quick Actions
          <section className="panel">
            <div className="panel-heading">
              <h3>
                <Sparkles size={15} />
                Quick Actions
              </h3>
            </div>

            <div className="quick-actions">
              {[
                [Plus, "Create Project", "/create-project"],
                [Code2, "Use Template", "/create-project"],
                [Github, "Connect GitHub", "/github"],
                [Triangle, "Deploy to Vercel", "/vercel"]
              ].map(([Icon, title, url]) => (
                <Link to={url} key={title}>
                  <Icon size={19} />
                  <b>{title}</b>
                </Link>
              ))}
            </div>
          </section> */}

          {/* Integration Status */}
          <section className="panel">
            <div className="panel-heading">
              <h3>
                <Activity size={15} />
                Integration Status
              </h3>

              <Link to="/settings">
                Manage
              </Link>
            </div>

            {[
              {
                name: "Gemini",
                description: "AI code generation",
                icon: Sparkles,
                connected: integrationStatus.gemini,
                url: "/settings"
              },
              {
                name: "GitHub",
                description: "Source control",
                icon: Github,
                connected: integrationStatus.github,
                url: "/github"
              },
              {
                name: "Vercel",
                description: "Application deployment",
                icon: Triangle,
                connected: integrationStatus.vercel,
                url: "/vercel"
              }
            ].map(item => {
              const Icon = item.icon;

              return (
                <div
                  className="integration-row"
                  key={item.name}
                >
                  <Icon size={19} />

                  <span>
                    <b>{item.name}</b>
                    <small>{item.description}</small>
                  </span>

                  <label
                    className={`badge ${
                      item.connected ? "green" : ""
                    }`}
                  >
                    {loadingIntegrations
                      ? "Checking..."
                      : item.connected
                        ? "Configured"
                        : "Not connected"
                    }
                  </label>

                  <Link to={item.url}>›</Link>
                </div>
              );
            })}
          </section>
        </div>
      </div>

      {/* Workspace Onboarding */}
      {showSetup && (
        <div className="onboarding-overlay">
          <form className="onboarding-modal onboarding-modal-pro" onSubmit={completeSetup}>
            <aside className="onboarding-brand-panel">
              <div className="onboarding-brand">
                <span className="onboarding-brand-icon"><Code2 size={22} /></span>
                <strong>Code Architect</strong>
              </div>

              <div className="onboarding-brand-copy">
                <span className="onboarding-kicker">YOUR DEVELOPMENT WORKSPACE</span>
                <h2>Set Up Your <em>Workspace</em></h2>
                <p>Connect your essential tools to unlock the full power of Code Architect.</p>
              </div>

              <div className="onboarding-illustration" aria-hidden="true">
                <div className="onboarding-orbit" />
                <div className="onboarding-laptop"><Code2 size={54} /></div>
                <span className="onboarding-float onboarding-float-gemini"><Sparkles size={24} /></span>
                <span className="onboarding-float onboarding-float-github"><Github size={25} /></span>
                <span className="onboarding-float onboarding-float-vercel"><Triangle size={23} /></span>
              </div>

              <ul className="onboarding-benefits">
                <li><ShieldCheck size={17} /> Generate code with Gemini</li>
                <li><ShieldCheck size={17} /> Push and manage code on GitHub</li>
                <li><ShieldCheck size={17} /> Deploy applications on Vercel</li>
              </ul>
            </aside>

            <section className="onboarding-form-panel">
              <header className="onboarding-form-heading">
                <div className="onboarding-form-symbol"><Rocket size={25} /></div>
                <div>
                  <span className="onboarding-kicker">ONE-TIME SETUP</span>
                  <h1>Complete Workspace Setup</h1>
                  <p>Add your name to continue. Integrations are optional — you can connect them later in Settings.</p>
                </div>
              </header>

              <div className="onboarding-profile-row">
                <label className="onboarding-avatar-upload" htmlFor="onboarding-profile-picture">
                  {profileImage ? <img src={profileImage} alt="Profile preview" /> : <User size={35} />}
                  <span><Upload size={13} /></span>
                </label>
                <input
                  className="onboarding-file-input"
                  id="onboarding-profile-picture"
                  type="file"
                  accept="image/*"
                  onChange={e => {
                    const file = e.target.files?.[0];
                    if (file) setProfileImage(URL.createObjectURL(file));
                  }}
                />
                <div className="onboarding-profile-field">
                  <label htmlFor="onboarding-fullName">Full Name <span>*</span></label>
                  <input
                    id="onboarding-fullName"
                    name="fullName"
                    value={form.fullName}
                    onChange={updateField}
                    placeholder="Enter your full name"
                    autoComplete="name"
                    required
                  />
                  <small>Profile photo is optional</small>
                </div>
              </div>

              <div className="onboarding-integration-card onboarding-gemini-card">
                <div className="onboarding-integration-info">
                  <span className="onboarding-integration-icon"><Sparkles size={23} /></span>
                  <div><h3>Gemini Integration</h3><p>Connect your Gemini API key for AI project generation.</p></div>
                </div>
                <div className="onboarding-integration-input">
                  {credentialField("Gemini API Key", "geminiKey", "Enter your Gemini API key")}
                </div>
              </div>

              <div className="onboarding-integration-card">
                <div className="onboarding-integration-info">
                  <span className="onboarding-integration-icon github"><Github size={23} /></span>
                  <div><h3>GitHub Integration</h3><p>Connect GitHub to create and push repositories.</p></div>
                </div>
                <div className="onboarding-integration-input">
                  {credentialField("GitHub Personal Access Token", "githubToken", "Enter your GitHub token")}
                </div>
              </div>

              <div className="onboarding-integration-card">
                <div className="onboarding-integration-info">
                  <span className="onboarding-integration-icon vercel"><Triangle size={23} /></span>
                  <div><h3>Vercel Integration</h3><p>Connect Vercel to deploy your applications.</p></div>
                </div>
                <div className="onboarding-integration-input">
                  {credentialField("Vercel Access Token", "vercelToken", "Enter your Vercel token")}
                </div>
              </div>

              <div className="onboarding-security">
                <ShieldCheck size={20} />
                <span>Your integration credentials are stored securely through the backend and reused across your projects.</span>
              </div>

              {message && <p className="onboarding-message" role="alert">{message}</p>}

              <button
                className="onboarding-skip"
                type="button"
                onClick={() => {
                  sessionStorage.removeItem("ca_onboarding_pending_email");
                  setShowSetup(false);
                }}
              >
                Skip for now
              </button>

              <button className="onboarding-submit" type="submit" disabled={savingSetup}>
                {savingSetup ? "Saving Workspace..." : "Complete Workspace Setup"}
                {!savingSetup && <ArrowUpRight size={18} />}
              </button>
            </section>
          </form>
        </div>
      )}
    </>
  );
}
