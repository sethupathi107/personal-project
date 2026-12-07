import React, { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Users, Crown, Code2, Eye, LogOut, Loader2, Settings2, RefreshCw, FolderOpen } from "lucide-react";
import PageHeader from "../components/PageHeader";
import SharePanel from "../components/SharePanel";
import { useApp } from "../context/AppContext";
import { projectApi } from "../services/api";
import { sharingApi } from "../services/sharingApi";
import { getProjectStatusLabel } from "../constants/projectStatus";
import "./SharedProjects.css";

const ROLE_LABEL = { OWNER: "Owner", EDITOR: "Editor", VIEWER: "Viewer" };

function formatDate(value) {
  if (!value) return "";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleDateString([], { dateStyle: "medium" });
}

export default function SharedProjects() {
  const { notify, setProjects } = useApp();
  const [tab, setTab] = useState("with");
  const [data, setData] = useState({ userId: null, sharedWithMe: [], sharedByMe: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [managing, setManaging] = useState(null);
  const [leaving, setLeaving] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await sharingApi.shared();
      const result = response?.data ?? response;
      setData({
        userId: result?.userId ?? null,
        sharedWithMe: Array.isArray(result?.sharedWithMe) ? result.sharedWithMe : [],
        sharedByMe: Array.isArray(result?.sharedByMe) ? result.sharedByMe : []
      });
    } catch (err) {
      setError(err.response?.data?.message || "Unable to load shared projects.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  async function leave(project) {
    if (!data.userId || !window.confirm(`Leave "${project.name}"? You will lose access.`)) return;
    setLeaving(project.id);
    try {
      await projectApi.removeMember(project.id, data.userId);
      setData(current => ({ ...current, sharedWithMe: current.sharedWithMe.filter(item => item.id !== project.id) }));
      setProjects(current => current.filter(item => String(item.id) !== String(project.id)));
      notify(`You left "${project.name}".`, "success");
    } catch (err) {
      notify(err.response?.data?.message || "Unable to leave the project.", "error");
    } finally {
      setLeaving(null);
    }
  }

  const list = tab === "with" ? data.sharedWithMe : data.sharedByMe;

  return (
    <>
      <PageHeader
        title="Shared Projects"
        description="Projects other people shared with you, and projects you shared with your team."
        action={
          <button type="button" className="button secondary" onClick={load} disabled={loading}>
            {loading ? <Loader2 size={14} className="spin" /> : <RefreshCw size={14} />} Refresh
          </button>
        }
      />

      <div className="shared-tabs" role="tablist">
        <button type="button" role="tab" aria-selected={tab === "with"} className={tab === "with" ? "active" : ""} onClick={() => setTab("with")}>
          Shared with me <span>{data.sharedWithMe.length}</span>
        </button>
        <button type="button" role="tab" aria-selected={tab === "by"} className={tab === "by" ? "active" : ""} onClick={() => setTab("by")}>
          Shared by me <span>{data.sharedByMe.length}</span>
        </button>
      </div>

      {loading ? (
        <div className="panel shared-empty"><Loader2 size={20} className="spin" /> Loading shared projects…</div>
      ) : error ? (
        <div className="panel shared-empty error">
          <b>{error}</b>
          <button type="button" className="button secondary" onClick={load}>Try again</button>
        </div>
      ) : list.length === 0 ? (
        <div className="panel shared-empty">
          <Users size={24} />
          <b>{tab === "with" ? "Nothing has been shared with you yet." : "You haven't shared any projects yet."}</b>
          <span>
            {tab === "with"
              ? "When a teammate invites you to a project, it appears here."
              : "Open one of your projects and invite teammates as editors or viewers."}
          </span>
          {tab === "by" && <Link className="button primary" to="/projects"><FolderOpen size={14} /> My Projects</Link>}
        </div>
      ) : (
        <div className="shared-grid">
          {list.map(project => (
            <article key={project.id} className="panel shared-card">
              <header>
                <div>
                  <h3><Link to={`/projects/${project.id}`}>{project.name}</Link></h3>
                  <small>{getProjectStatusLabel(project.status)}{project.createdAt ? ` · Created ${formatDate(project.createdAt)}` : ""}</small>
                </div>
                <span className={`shared-role ${String(project.role).toLowerCase()}`}>
                  {project.role === "OWNER" ? <Crown size={12} /> : project.role === "EDITOR" ? <Code2 size={12} /> : <Eye size={12} />}
                  {ROLE_LABEL[project.role] || project.role}
                </span>
              </header>

              {project.description && <p className="shared-desc">{project.description}</p>}

              {tab === "with" ? (
                <div className="shared-owner">
                  <i>{(project.owner?.name || project.owner?.email || "?").charAt(0).toUpperCase()}</i>
                  <div><b>{project.owner?.name || "Unknown owner"}</b><small>Owner · {project.owner?.email}</small></div>
                </div>
              ) : (
                <ul className="shared-members">
                  {(project.members || []).map(member => (
                    <li key={member.userId}>
                      <i>{(member.name || member.email || "?").charAt(0).toUpperCase()}</i>
                      <span><b>{member.name || member.email}</b><small>{member.email}</small></span>
                      <em>{ROLE_LABEL[member.role] || member.role}</em>
                    </li>
                  ))}
                </ul>
              )}

              <footer>
                <Link className="button secondary small" to={`/projects/${project.id}`}>Overview</Link>
                <Link className="button primary small" to={`/projects/${project.id}/workspace`}>
                  {project.role === "VIEWER" ? "View code" : "Open workspace"}
                </Link>
                {tab === "with" ? (
                  <button type="button" className="button secondary small" onClick={() => leave(project)} disabled={leaving === project.id}>
                    {leaving === project.id ? <Loader2 size={14} className="spin" /> : <LogOut size={14} />} Leave
                  </button>
                ) : (
                  <button type="button" className="button secondary small" onClick={() => setManaging(managing === project.id ? null : project.id)}>
                    <Settings2 size={14} /> {managing === project.id ? "Done" : "Manage access"}
                  </button>
                )}
              </footer>

              {tab === "by" && managing === project.id && <SharePanel project={project} />}
            </article>
          ))}
        </div>
      )}
    </>
  );
}
