import React, { useCallback, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { History, RefreshCw, ExternalLink, Loader2, X, ScrollText, Triangle, Server, AlertCircle } from "lucide-react";
import PageHeader from "../components/PageHeader";
import { useApp } from "../context/AppContext";
import { deploymentApi } from "../services/deploymentApi";
import "./GitHubPages.css";
import "./Deployments.css";

const errorText = error => error?.response?.data?.message || error?.message || "Request failed.";

// Provider status words (Vercel readyState, Render deploy status) mapped to a colour only.
export function statusTone(status) {
  const value = String(status || "").toLowerCase();
  if (["ready", "live"].includes(value)) return "ok";
  if (value.includes("fail") || ["error", "canceled", "cancelled"].includes(value)) return "fail";
  if (["deactivated"].includes(value)) return "idle";
  return value ? "run" : "idle";
}

export const when = value => {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleString();
};

const PLATFORM_ICON = { VERCEL: Triangle, RENDER: Server };

export default function Deployments() {
  const { projects, notify } = useApp();
  const [filters, setFilters] = useState({ projectId: "", platform: "", status: "", from: "", to: "" });
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [syncing, setSyncing] = useState(false);
  const [selected, setSelected] = useState(null);
  const [logs, setLogs] = useState(null); // { loading, lines, error }

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const params = Object.fromEntries(Object.entries(filters).filter(([, value]) => value));
      const result = await deploymentApi.list(params);
      setRows(Array.isArray(result) ? result : []);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setLoading(false);
    }
  }, [filters]);

  useEffect(() => { load(); }, [load]);

  async function sync() {
    setSyncing(true);
    try {
      const result = await deploymentApi.sync(filters.projectId || undefined);
      const failures = result?.errors || [];
      if (failures.length) {
        notify(failures.map(item => `${item.projectName} (${item.platform}): ${item.message}`).join(" · "), "warning");
      } else {
        notify(`Synced ${result?.synced ?? 0} provider ${result?.synced === 1 ? "source" : "sources"}.`, "success");
      }
      await load();
    } catch (err) {
      notify(errorText(err), "error");
    } finally {
      setSyncing(false);
    }
  }

  async function openLogs(record) {
    setLogs({ loading: true, lines: [] });
    try {
      const result = await deploymentApi.logs(record.id);
      setLogs({ loading: false, lines: Array.isArray(result) ? result : [] });
    } catch (err) {
      setLogs({ loading: false, lines: [], error: errorText(err) });
    }
  }

  // Rows arrive newest first, so the first row per platform is its latest deployment.
  const latest = useMemo(() => ["VERCEL", "RENDER"].map(platform => ({
    platform,
    record: rows.find(row => row.platform === platform) || null
  })), [rows]);

  const statuses = useMemo(() => [...new Set(rows.map(row => row.status).filter(Boolean))].sort(), [rows]);
  const setFilter = (key, value) => setFilters(current => ({ ...current, [key]: value }));

  return (
    <div className="github-page dep-page">
      <PageHeader
        title="Deployment History"
        description="Every Vercel and Render deployment of your projects, saved and synced from the providers."
        action={
          <button type="button" className="github-button github-button-primary" onClick={sync} disabled={syncing}>
            <RefreshCw size={15} className={syncing ? "github-spin" : ""} />
            {syncing ? "Syncing…" : "Sync from providers"}
          </button>
        }
      />

      <section className="dep-summary">
        {latest.map(({ platform, record }) => {
          const Icon = PLATFORM_ICON[platform];
          return (
            <article key={platform} className="dep-summary-card">
              <Icon size={20} />
              <div>
                <span className="github-eyebrow">{platform === "VERCEL" ? "VERCEL · FRONTEND" : "RENDER · BACKEND"}</span>
                {record ? (
                  <>
                    <b>{record.projectName}</b>
                    <small>{when(record.createdAt)}</small>
                  </>
                ) : (
                  <b>No deployments recorded</b>
                )}
              </div>
              {record && <span className={`dep-badge ${statusTone(record.status)}`}>{record.status || "unknown"}</span>}
            </article>
          );
        })}
      </section>

      <section className="github-project-section">
        <div className="dep-filters">
          <select value={filters.projectId} onChange={event => setFilter("projectId", event.target.value)} aria-label="Project">
            <option value="">All projects</option>
            {projects.map(project => <option key={project.id} value={project.id}>{project.name}</option>)}
          </select>
          <select value={filters.platform} onChange={event => setFilter("platform", event.target.value)} aria-label="Platform">
            <option value="">All platforms</option>
            <option value="VERCEL">Vercel</option>
            <option value="RENDER">Render</option>
          </select>
          <select value={filters.status} onChange={event => setFilter("status", event.target.value)} aria-label="Status">
            <option value="">All statuses</option>
            {statuses.map(status => <option key={status} value={status}>{status}</option>)}
          </select>
          <label>From <input type="date" value={filters.from} onChange={event => setFilter("from", event.target.value)} /></label>
          <label>To <input type="date" value={filters.to} onChange={event => setFilter("to", event.target.value)} /></label>
          {Object.values(filters).some(Boolean) && (
            <button type="button" className="github-button github-button-outline" onClick={() => setFilters({ projectId: "", platform: "", status: "", from: "", to: "" })}>
              Clear
            </button>
          )}
        </div>

        {loading ? (
          <div className="github-empty-state"><Loader2 size={28} className="github-spin" /><p>Loading deployments…</p></div>
        ) : error ? (
          <div className="github-empty-state"><AlertCircle size={30} /><h3>Could not load deployments</h3><p>{error}</p>
            <button type="button" className="github-button github-button-outline" onClick={load}>Retry</button></div>
        ) : rows.length === 0 ? (
          <div className="github-empty-state">
            <History size={34} />
            <h3>No deployments yet</h3>
            <p>Deploy a project to Vercel or Render, or click “Sync from providers” to import existing deployments.</p>
          </div>
        ) : (
          <div className="dep-table-wrap">
            <table className="dep-table">
              <thead>
                <tr><th>Project</th><th>Platform</th><th>Status</th><th>Branch / commit</th><th>Date</th><th /></tr>
              </thead>
              <tbody>
                {rows.map(row => {
                  const Icon = PLATFORM_ICON[row.platform] || Server;
                  return (
                    <tr key={row.id}>
                      <td><b>{row.projectName}</b>{!row.owner && row.ownerName && <small>Owner: {row.ownerName}</small>}</td>
                      <td><span className="dep-platform"><Icon size={14} />{row.platform === "VERCEL" ? "Vercel" : "Render"}</span></td>
                      <td><span className={`dep-badge ${statusTone(row.status)}`}>{row.status || "unknown"}</span></td>
                      <td>
                        {row.branch && <code>{row.branch}</code>}
                        {row.commitSha && <code>{row.commitSha.slice(0, 7)}</code>}
                        {row.commitMessage && <small>{row.commitMessage}</small>}
                        {!row.branch && !row.commitSha && "—"}
                      </td>
                      <td>{when(row.createdAt)}</td>
                      <td className="dep-actions">
                        {row.url && (
                          <a className="github-button github-button-outline" href={row.url} target="_blank" rel="noopener noreferrer">
                            <ExternalLink size={14} /> Open
                          </a>
                        )}
                        <button type="button" className="github-button github-button-outline" onClick={() => { setSelected(row); setLogs(null); }}>
                          Details
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {selected && createPortal(
        <div className="dep-drawer-backdrop" onClick={() => setSelected(null)}>
          <aside className="dep-drawer" role="dialog" aria-modal="true" aria-label="Deployment details" onClick={event => event.stopPropagation()}>
            <header>
              <h3>{selected.projectName}</h3>
              <button type="button" className="github-text-button" onClick={() => setSelected(null)} aria-label="Close"><X size={18} /></button>
            </header>
            <dl className="dep-details">
              <dt>Platform</dt><dd>{selected.platform}</dd>
              <dt>Status</dt><dd><span className={`dep-badge ${statusTone(selected.status)}`}>{selected.status || "unknown"}</span></dd>
              <dt>Deployment ID</dt><dd><code>{selected.deploymentId}</code></dd>
              <dt>URL</dt><dd>{selected.url ? <a href={selected.url} target="_blank" rel="noopener noreferrer">{selected.url}</a> : "—"}</dd>
              <dt>Branch</dt><dd>{selected.branch || "—"}</dd>
              <dt>Commit</dt><dd>{selected.commitSha ? <><code>{selected.commitSha.slice(0, 12)}</code> {selected.commitMessage}</> : "—"}</dd>
              <dt>Created</dt><dd>{when(selected.createdAt)}</dd>
              <dt>Last checked</dt><dd>{when(selected.updatedAt)}</dd>
            </dl>
            {selected.errorMessage && <div className="github-result github-result-error">{selected.errorMessage}</div>}
            <button type="button" className="github-button github-button-primary" onClick={() => openLogs(selected)} disabled={logs?.loading}>
              {logs?.loading ? <Loader2 size={15} className="github-spin" /> : <ScrollText size={15} />} Load build logs
            </button>
            {logs && !logs.loading && (
              logs.error ? <div className="github-result github-result-error">{logs.error}</div>
                : logs.lines.length === 0 ? <p className="dep-muted">The provider returned no log lines for this deployment.</p>
                  : <pre className="dep-logs">{logs.lines.map(line => line.text).join("\n")}</pre>
            )}
          </aside>
        </div>,
        document.body
      )}
    </div>
  );
}
