import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Server, Loader2, CheckCircle2, AlertCircle, ShieldCheck, KeyRound, RefreshCw, ExternalLink,
  Rocket, Link2, Unlink, ScrollText, Trash2, Plus, FolderGit2, ArrowLeft
} from "lucide-react";
import PageHeader from "../components/PageHeader";
import { useApp } from "../context/AppContext";
import { credentialApi } from "../services/api";
import { renderApi } from "../services/deploymentApi";
import { statusTone, when } from "./Deployments";
import "./GitHubPages.css";
import "./Deployments.css";

const errorText = error => error?.response?.data?.message || error?.message || "Render request failed.";
const IN_PROGRESS = ["created", "queued", "build_in_progress", "update_in_progress", "pre_deploy_in_progress"];

export default function BackendIntegration() {
  const { projects, notify } = useApp();
  const [connected, setConnected] = useState(false);
  const [checking, setChecking] = useState(true);
  const [showKeyForm, setShowKeyForm] = useState(false);
  const [apiKey, setApiKey] = useState("");
  const [savingKey, setSavingKey] = useState(false);
  const [selectedId, setSelectedId] = useState(null);

  const loadStatus = useCallback(async () => {
    setChecking(true);
    try {
      const result = await credentialApi.status();
      setConnected(Boolean((result?.data ?? result)?.render));
    } catch {
      setConnected(false);
    } finally {
      setChecking(false);
    }
  }, []);

  useEffect(() => { loadStatus(); }, [loadStatus]);

  async function saveKey(event) {
    event.preventDefault();
    if (!apiKey.trim()) return notify("Enter your Render API key.", "warning");
    setSavingKey(true);
    try {
      await credentialApi.save({ renderApiKey: apiKey.trim() });
      setApiKey("");
      setShowKeyForm(false);
      notify("Render API key saved securely.", "success");
      await loadStatus();
    } catch (err) {
      notify(errorText(err), "error");
    } finally {
      setSavingKey(false);
    }
  }

  const selected = projects.find(project => String(project.id) === String(selectedId));

  return (
    <div className="github-page dep-page">
      <PageHeader
        title="Backend Integration"
        description="Connect your Spring Boot backends hosted on Render: status, deploys, logs and environment variables."
      />

      <section className="github-account-card">
        <div className="github-account-main">
          <div className="github-account-icon"><Server size={25} /></div>
          <div className="github-account-details">
            <span className="github-eyebrow">RENDER ACCOUNT</span>
            <h2>Render API Key</h2>
            <p>Create an API key in Render → Account Settings → API Keys. It is encrypted on the server and never shown again.</p>
            <div className="github-connection-line">
              {checking ? <><Loader2 size={14} className="github-spin" /> Checking connection...</>
                : connected ? <><CheckCircle2 size={15} /> Your Render account is connected.</>
                  : <><AlertCircle size={15} /> Render account is not connected.</>}
            </div>
          </div>
        </div>
        <div className="github-account-actions">
          {connected && (
            <div className="github-saved-token">
              <ShieldCheck size={17} />
              <div><b>API key saved securely</b><small>Your key is encrypted on the server.</small></div>
              <span>••••••••••••••••</span>
            </div>
          )}
          <div className="github-account-buttons">
            <button type="button" className="github-button github-button-primary" onClick={() => setShowKeyForm(value => !value)}>
              <KeyRound size={15} /> {connected ? "Update API Key" : "Connect Render"}
            </button>
            <button type="button" className="github-button github-button-outline" onClick={loadStatus} disabled={checking}>
              <RefreshCw size={15} className={checking ? "github-spin" : ""} /> Refresh Status
            </button>
          </div>
        </div>
        {showKeyForm && (
          <form className="github-token-form" onSubmit={saveKey}>
            <h3>{connected ? "Update Render API Key" : "Connect Your Render Account"}</h3>
            <label htmlFor="render-key">Render API Key</label>
            <input id="render-key" type="password" autoComplete="new-password" placeholder="rnd_…" value={apiKey}
              onChange={event => setApiKey(event.target.value)} required />
            <div className="github-token-actions">
              <button type="button" className="github-button github-button-outline" onClick={() => { setShowKeyForm(false); setApiKey(""); }}>Cancel</button>
              <button type="submit" className="github-button github-button-primary" disabled={savingKey}>
                {savingKey ? <><Loader2 size={15} className="github-spin" /> Saving...</> : <><ShieldCheck size={15} /> Save Key</>}
              </button>
            </div>
          </form>
        )}
      </section>

      {selected ? (
        <ServicePanel project={selected} connected={connected} onBack={() => setSelectedId(null)} />
      ) : (
        <section className="github-project-section">
          <div className="github-section-heading">
            <div>
              <span className="github-eyebrow">BACKEND SERVICES</span>
              <h2>Your Projects</h2>
              <p>Link a project to its Render web service to manage its backend.</p>
            </div>
            <div className="github-project-count"><FolderGit2 size={17} /> {projects.length} Projects</div>
          </div>
          {projects.length === 0 ? (
            <div className="github-empty-state"><FolderGit2 size={35} /><h3>No projects yet</h3><p>Create a project first.</p></div>
          ) : (
            <div className="github-project-list is-grid">
              {projects.map(project => (
                <article className="github-project-card" key={project.id}>
                  <div className="github-project-icon"><Server size={21} /></div>
                  <div className="github-project-info">
                    <div className="github-project-title">
                      <h3>{project.name || "Untitled Project"}</h3>
                      <span className={`github-status ${project.renderServiceId ? "github-status-connected" : "github-status-pending"}`}>
                        <i />{project.renderServiceId ? "Linked" : "Not linked"}
                      </span>
                    </div>
                    <p>{project.description || "No project description available."}</p>
                    <div className="github-repository-name">
                      <Link2 size={13} />
                      <span>{project.renderServiceUrl?.replace(/^https?:\/\//, "") || project.renderServiceName || "No Render service linked"}</span>
                    </div>
                    {project.role && project.role !== "OWNER" && <small className="dep-muted">Shared with you · {project.role}</small>}
                  </div>
                  <div className="github-project-actions">
                    <button type="button" className="github-button github-button-primary" onClick={() => setSelectedId(project.id)}>
                      Manage Backend
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}

function ServicePanel({ project, connected, onBack }) {
  const { notify, setProjects } = useApp();
  const [service, setService] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [services, setServices] = useState(null);
  const [choice, setChoice] = useState("");
  const [busy, setBusy] = useState("");
  const [deploys, setDeploys] = useState([]);
  const [envVars, setEnvVars] = useState(null);
  const [envForm, setEnvForm] = useState({ key: "", value: "" });
  const [logs, setLogs] = useState(null); // { title, loading, lines, error }
  const poll = useRef(null);

  const owner = service?.owner;

  const loadDeploys = useCallback(async () => {
    const result = await renderApi.deploys(project.id);
    const list = Array.isArray(result) ? result : [];
    setDeploys(list);
    return list;
  }, [project.id]);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const result = await renderApi.project(project.id);
      setService(result);
      if (result?.linked) {
        await loadDeploys();
        if (result.owner) setEnvVars(await renderApi.envVars(project.id));
      } else if (result?.owner && connected) {
        setServices(await renderApi.services());
      }
    } catch (err) {
      setError(errorText(err));
    } finally {
      setLoading(false);
    }
  }, [project.id, connected, loadDeploys]);

  useEffect(() => { load(); return () => clearTimeout(poll.current); }, [load]);

  const syncProject = updates => setProjects(current =>
    current.map(item => String(item.id) === String(project.id) ? { ...item, ...updates } : item));

  async function run(label, action) {
    setBusy(label);
    try {
      await action();
    } catch (err) {
      notify(errorText(err), "error");
    } finally {
      setBusy("");
    }
  }

  const link = () => run("link", async () => {
    const result = await renderApi.link(project.id, choice);
    syncProject({ renderServiceId: result.serviceId, renderServiceName: result.name, renderServiceUrl: result.url });
    notify(`Linked ${result.name}.`, "success");
    await load();
  });

  const unlink = () => {
    if (!window.confirm(`Unlink the Render service from ${project.name}? The service itself is not changed.`)) return;
    run("unlink", async () => {
      await renderApi.unlink(project.id);
      syncProject({ renderServiceId: null, renderServiceName: null, renderServiceUrl: null });
      setDeploys([]);
      setEnvVars(null);
      notify("Render service unlinked.", "success");
      await load();
    });
  };

  // Follow a new deploy until Render reports a final status (checks every 5 s, up to 10 min).
  const follow = (attempt = 0) => {
    clearTimeout(poll.current);
    poll.current = setTimeout(async () => {
      try {
        const list = await loadDeploys();
        if (IN_PROGRESS.includes(list[0]?.status) && attempt < 120) follow(attempt + 1);
        else if (list[0]) notify(`Render deploy finished: ${list[0].status}.`, statusTone(list[0].status) === "ok" ? "success" : "warning");
      } catch {
        if (attempt < 120) follow(attempt + 1);
      }
    }, 5000);
  };

  const deploy = () => run("deploy", async () => {
    const result = await renderApi.deploy(project.id);
    notify(result?.queued ? result.message : `Render deploy started (${result.status}).`, "success");
    await loadDeploys();
    follow();
  });

  const showLogs = (title, loader) => {
    setLogs({ title, loading: true, lines: [] });
    loader().then(
      result => setLogs({ title, loading: false, lines: Array.isArray(result) ? result : [] }),
      err => setLogs({ title, loading: false, lines: [], error: errorText(err) })
    );
  };

  const saveEnv = event => {
    event.preventDefault();
    run("env", async () => {
      setEnvVars(await renderApi.setEnvVar(project.id, envForm.key.trim(), envForm.value));
      notify(`${envForm.key.trim()} saved on Render. Deploy to apply it.`, "success");
      setEnvForm({ key: "", value: "" });
    });
  };

  const deleteEnv = key => {
    if (!window.confirm(`Delete ${key} from the Render service? This cannot be undone.`)) return;
    run(`del-${key}`, async () => {
      setEnvVars(await renderApi.deleteEnvVar(project.id, key));
      notify(`${key} deleted. Deploy to apply the change.`, "success");
    });
  };

  const latest = deploys[0];

  return (
    <section className="github-project-section">
      <button type="button" className="github-back-link github-text-button" onClick={onBack}><ArrowLeft size={15} /> All projects</button>
      <div className="github-section-heading">
        <div>
          <span className="github-eyebrow">RENDER SERVICE</span>
          <h2>{project.name}</h2>
          <p>{service?.linked ? "Linked Render web service" : "No Render service linked yet"}</p>
        </div>
        {service?.linked && (
          <div className="github-account-buttons">
            <button type="button" className="github-button github-button-outline" onClick={load} disabled={loading}>
              <RefreshCw size={15} className={loading ? "github-spin" : ""} /> Refresh
            </button>
            {owner && (
              <button type="button" className="github-button github-button-primary" onClick={deploy} disabled={busy === "deploy"}>
                {busy === "deploy" ? <Loader2 size={15} className="github-spin" /> : <Rocket size={15} />} Deploy
              </button>
            )}
          </div>
        )}
      </div>

      {loading && !service ? (
        <div className="github-empty-state"><Loader2 size={28} className="github-spin" /><p>Loading Render service…</p></div>
      ) : error ? (
        <div className="github-empty-state"><AlertCircle size={30} /><h3>Could not load the Render service</h3><p>{error}</p>
          <button type="button" className="github-button github-button-outline" onClick={load}>Retry</button></div>
      ) : !service?.linked ? (
        !owner ? (
          <div className="github-empty-state"><Server size={30} /><p>The project owner has not linked a Render service.</p></div>
        ) : !connected ? (
          <div className="github-empty-state"><KeyRound size={30} /><p>Connect your Render account above to link a service.</p></div>
        ) : (
          <div className="dep-card">
            <h3>Link a Render service</h3>
            <p className="dep-muted">
              Pick the web service that runs this project's backend. Create it in the Render dashboard first
              (Spring Boot runs on Render with the Docker runtime).
            </p>
            {services === null ? <Loader2 size={18} className="github-spin" /> : services.length === 0 ? (
              <p className="dep-muted">No services found for this API key.</p>
            ) : (
              <div className="dep-inline-form">
                <select value={choice} onChange={event => setChoice(event.target.value)} aria-label="Render service">
                  <option value="">Select a service…</option>
                  {services.map(item => (
                    <option key={item.serviceId} value={item.serviceId}>{item.name} · {item.type}{item.url ? ` · ${item.url}` : ""}</option>
                  ))}
                </select>
                <button type="button" className="github-button github-button-primary" onClick={link} disabled={!choice || busy === "link"}>
                  {busy === "link" ? <Loader2 size={15} className="github-spin" /> : <Link2 size={15} />} Link service
                </button>
              </div>
            )}
          </div>
        )
      ) : (
        <>
          <div className="dep-grid">
            <div className="dep-card">
              <h3>Service</h3>
              <dl className="dep-details">
                <dt>Name</dt><dd>{service.name}</dd>
                <dt>URL</dt><dd>{service.url ? <a href={service.url} target="_blank" rel="noopener noreferrer">{service.url}</a> : "—"}</dd>
                <dt>Status</dt>
                <dd>
                  {service.suspended === "suspended" ? <span className="dep-badge fail">suspended</span>
                    : <span className={`dep-badge ${statusTone(latest?.status)}`}>{latest?.status || "no deploys yet"}</span>}
                </dd>
                <dt>Branch</dt><dd>{service.branch || "—"}</dd>
                <dt>Repository</dt><dd>{service.repo || "—"}</dd>
                <dt>Root directory</dt><dd>{service.rootDir || "—"}</dd>
                <dt>Runtime / plan</dt><dd>{[service.runtime, service.plan, service.region].filter(Boolean).join(" · ") || "—"}</dd>
                <dt>Auto-deploy</dt><dd>{service.autoDeploy || "—"}</dd>
                <dt>Health check</dt><dd>{service.healthCheckPath || "—"}</dd>
              </dl>
              <div className="github-account-buttons">
                {service.dashboardUrl && (
                  <a className="github-button github-button-outline" href={service.dashboardUrl} target="_blank" rel="noopener noreferrer">
                    <ExternalLink size={15} /> Render dashboard
                  </a>
                )}
                {owner && (
                  <>
                    <button type="button" className="github-button github-button-outline" onClick={() => showLogs("Recent service logs (last hour)", () => renderApi.logs(project.id))}>
                      <ScrollText size={15} /> Service logs
                    </button>
                    <button type="button" className="github-button github-button-outline" onClick={unlink} disabled={busy === "unlink"}>
                      <Unlink size={15} /> Unlink
                    </button>
                  </>
                )}
              </div>
            </div>

            {owner && (
              <div className="dep-card">
                <h3>Environment variables</h3>
                <p className="dep-muted">Values are write-only: they are stored on Render and never shown here. Deploy after a change to apply it.</p>
                {envVars === null ? <Loader2 size={18} className="github-spin" /> : envVars.length === 0 ? (
                  <p className="dep-muted">No environment variables set.</p>
                ) : (
                  <ul className="dep-env-list">
                    {envVars.map(item => (
                      <li key={item.key}>
                        <code>{item.key}</code><span>{item.value}</span>
                        <button type="button" className="github-text-button" onClick={() => setEnvForm({ key: item.key, value: "" })}>Update</button>
                        <button type="button" className="github-text-button" onClick={() => deleteEnv(item.key)} disabled={busy === `del-${item.key}`} aria-label={`Delete ${item.key}`}>
                          <Trash2 size={14} />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
                <form className="dep-inline-form" onSubmit={saveEnv}>
                  <input placeholder="KEY" value={envForm.key} onChange={event => setEnvForm(form => ({ ...form, key: event.target.value }))} required aria-label="Variable name" />
                  <input type="password" autoComplete="new-password" placeholder="Value" value={envForm.value}
                    onChange={event => setEnvForm(form => ({ ...form, value: event.target.value }))} required aria-label="Variable value" />
                  <button type="submit" className="github-button github-button-primary" disabled={busy === "env"}>
                    {busy === "env" ? <Loader2 size={15} className="github-spin" /> : <Plus size={15} />} Save
                  </button>
                </form>
              </div>
            )}
          </div>

          <div className="dep-card">
            <h3>Deploy history</h3>
            {deploys.length === 0 ? <p className="dep-muted">Render has no deploys for this service yet.</p> : (
              <div className="dep-table-wrap">
                <table className="dep-table">
                  <thead><tr><th>Status</th><th>Commit</th><th>Trigger</th><th>Started</th><th>Finished</th><th /></tr></thead>
                  <tbody>
                    {deploys.map(item => (
                      <tr key={item.id}>
                        <td><span className={`dep-badge ${statusTone(item.status)}`}>{item.status}</span></td>
                        <td>{item.commitSha ? <code>{String(item.commitSha).slice(0, 7)}</code> : "—"} {item.commitMessage && <small>{item.commitMessage}</small>}</td>
                        <td>{item.trigger || "—"}</td>
                        <td>{when(item.createdAt)}</td>
                        <td>{item.finishedAt ? when(item.finishedAt) : "—"}</td>
                        <td className="dep-actions">
                          {owner && (
                            <button type="button" className="github-button github-button-outline"
                              onClick={() => showLogs(`Build logs · ${item.id}`, () => renderApi.deployLogs(project.id, item.id))}>
                              <ScrollText size={14} /> Logs
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {logs && (
            <div className="dep-card">
              <h3>{logs.title}</h3>
              {logs.loading ? <Loader2 size={18} className="github-spin" />
                : logs.error ? <div className="github-result github-result-error">{logs.error}</div>
                  : logs.lines.length === 0 ? <p className="dep-muted">Render returned no log lines for this range.</p>
                    : <pre className="dep-logs">{logs.lines.map(line => `${line.timestamp ? new Date(line.timestamp).toLocaleTimeString() + "  " : ""}${line.text}`).join("\n")}</pre>}
            </div>
          )}
        </>
      )}
    </section>
  );
}
