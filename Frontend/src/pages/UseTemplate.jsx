import React, { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { LayoutTemplate, Search, Loader2, Eye, Trash2, X, FileCode2, Layers, Sparkles } from "lucide-react";
import PageHeader from "../components/PageHeader";
import { useApp } from "../context/AppContext";
import { templateApi, templateStack, templateFeatures, toCreateProjectPrefill } from "../services/templateApi";
import "./UseTemplate.css";

const errorMessage = (error, fallback) => error.response?.data?.message || fallback;

export default function UseTemplate() {
  const { notify, setProjects } = useApp();
  const navigate = useNavigate();
  const [templates, setTemplates] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("all");
  const [source, setSource] = useState("all");
  const [preview, setPreview] = useState(null);
  const [busyId, setBusyId] = useState(null);

  async function load() {
    setLoading(true);
    setLoadError("");
    try {
      const result = await templateApi.list();
      setTemplates(Array.isArray(result) ? result : []);
    } catch (error) {
      setLoadError(errorMessage(error, "Unable to load templates."));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { load(); }, []);

  const categories = useMemo(
    () => [...new Set(templates.map(item => item.category).filter(Boolean))].sort(),
    [templates]
  );

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return templates.filter(item =>
      (category === "all" || item.category === category) &&
      (source === "all" || (source === "builtin" ? item.builtIn : !item.builtIn)) &&
      (!q || [item.name, item.description, item.features, item.category, ...templateStack(item)]
        .join(" ").toLowerCase().includes(q))
    );
  }, [templates, query, category, source]);

  async function startFromTemplate(template) {
    if (!template.fileCount) {
      // No files to copy: open Create Project prefilled, so the user reviews and generates.
      navigate("/create-project", { state: { template: toCreateProjectPrefill(template) } });
      return;
    }
    const name = window.prompt("Name for the new project", template.name);
    if (name === null) return;
    setBusyId(template.id);
    try {
      const project = await templateApi.use(template.id, name.trim() || template.name);
      setProjects(current => [project, ...current.filter(item => String(item.id) !== String(project.id))]);
      notify(`Project "${project.name}" created from template.`, "success");
      navigate(`/projects/${project.id}/workspace`);
    } catch (error) {
      notify(errorMessage(error, "Unable to create a project from this template."), "error");
    } finally {
      setBusyId(null);
    }
  }

  async function remove(template) {
    if (!window.confirm(`Delete the template "${template.name}"? Projects created from it are not affected.`)) return;
    setBusyId(template.id);
    try {
      await templateApi.remove(template.id);
      setTemplates(current => current.filter(item => item.id !== template.id));
      setPreview(null);
      notify("Template deleted.", "success");
    } catch (error) {
      notify(errorMessage(error, "Unable to delete the template."), "error");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <>
      <PageHeader
        title="Use Template"
        description="Start a new, independent project from a built-in template or one you saved."
      />

      <section className="panel tpl-toolbar">
        <label className="tpl-search">
          <Search size={16} />
          <input value={query} onChange={event => setQuery(event.target.value)} placeholder="Search templates, features or technologies" />
        </label>
        <select value={category} onChange={event => setCategory(event.target.value)} aria-label="Category">
          <option value="all">All categories</option>
          {categories.map(item => <option key={item} value={item}>{item}</option>)}
        </select>
        <div className="tpl-source" role="tablist" aria-label="Template source">
          {[["all", "All"], ["builtin", "Built-in"], ["mine", "My templates"]].map(([value, label]) => (
            <button key={value} type="button" className={source === value ? "active" : ""} onClick={() => setSource(value)}>{label}</button>
          ))}
        </div>
      </section>

      {loading ? (
        <div className="panel tpl-state"><Loader2 size={20} className="spin" /> Loading templates…</div>
      ) : loadError ? (
        <div className="panel tpl-state error">{loadError} <button className="button secondary" onClick={load}>Retry</button></div>
      ) : visible.length === 0 ? (
        <div className="panel tpl-state">
          <LayoutTemplate size={22} />
          <b>No templates match.</b>
          <span>{source === "mine" ? "Save a project as a template from its project page." : "Try other words or filters."}</span>
        </div>
      ) : (
        <div className="tpl-grid">
          {visible.map(template => (
            <article className="panel tpl-card" key={template.id}>
              <div className="tpl-card-head">
                <span className="tpl-badge">{template.category || "Custom"}</span>
                <small>{template.builtIn ? "Built-in" : "My template"}</small>
              </div>
              <h3>{template.name}</h3>
              <p>{template.description}</p>
              <div className="tpl-chips">{templateStack(template).map(item => <span key={item}>{item}</span>)}</div>
              <ul>{templateFeatures(template).slice(0, 3).map(item => <li key={item}>{item}</li>)}</ul>
              <small className="tpl-muted">
                {template.fileCount ? `${template.fileCount} files included` : "Generated with AI when you create the project"}
              </small>
              <div className="tpl-card-actions">
                <button type="button" className="button secondary" onClick={() => setPreview(template)}><Eye size={14} /> Preview</button>
                <button type="button" className="button primary" disabled={busyId === template.id} onClick={() => startFromTemplate(template)}>
                  {busyId === template.id ? <Loader2 size={14} className="spin" /> : <Sparkles size={14} />} Use Template
                </button>
              </div>
            </article>
          ))}
        </div>
      )}

      {preview && (
        <TemplatePreview
          template={preview}
          busy={busyId === preview.id}
          onClose={() => setPreview(null)}
          onUse={() => startFromTemplate(preview)}
          onDelete={() => remove(preview)}
        />
      )}
    </>
  );
}

function TemplatePreview({ template, busy, onClose, onUse, onDelete }) {
  const { notify } = useApp();
  const [files, setFiles] = useState([]);
  const [active, setActive] = useState(null);
  const [content, setContent] = useState("");
  const [loadingFile, setLoadingFile] = useState(false);

  useEffect(() => {
    if (!template.fileCount) return;
    templateApi.get(template.id)
      .then(result => setFiles(result?.files || []))
      .catch(error => notify(errorMessage(error, "Unable to load template files."), "error"));
  }, [template.id]);

  async function openFile(file) {
    setActive(file.id);
    setLoadingFile(true);
    try {
      const result = await templateApi.file(template.id, file.id);
      setContent(result?.fileContent ?? "");
    } catch (error) {
      setContent("");
      notify(errorMessage(error, "Unable to load the file."), "error");
    } finally {
      setLoadingFile(false);
    }
  }

  return (
    <div className="tpl-overlay" onClick={onClose}>
      <aside className="tpl-drawer panel" role="dialog" aria-modal="true" aria-labelledby="tpl-preview-title" onClick={event => event.stopPropagation()}>
        <header>
          <div>
            <span className="tpl-badge">{template.category || "Custom"}</span>
            <h3 id="tpl-preview-title">{template.name}</h3>
          </div>
          <button type="button" className="tpl-close" onClick={onClose} aria-label="Close"><X size={16} /></button>
        </header>

        <p>{template.description}</p>
        <dl className="tpl-details">
          <dt>Type</dt><dd>{template.projectType || "—"}</dd>
          <dt>Architecture</dt><dd>{template.architecture || "—"}</dd>
          <dt>Stack</dt><dd>{templateStack(template).join(" · ") || "—"}</dd>
          {template.sourceProjectName && <><dt>Saved from</dt><dd>{template.sourceProjectName}</dd></>}
        </dl>

        <h4><Layers size={15} /> Features</h4>
        <ul>{templateFeatures(template).map(item => <li key={item}>{item}</li>)}</ul>

        {template.fileCount > 0 && (
          <>
            <h4><FileCode2 size={15} /> Files ({files.length})</h4>
            <div className="tpl-files">
              <ul>
                {files.map(file => (
                  <li key={file.id}>
                    <button type="button" className={active === file.id ? "active" : ""} onClick={() => openFile(file)}>{file.filePath}</button>
                  </li>
                ))}
              </ul>
              <pre>{loadingFile ? "Loading…" : active ? content : "Select a file to preview its content."}</pre>
            </div>
          </>
        )}

        <div className="tpl-dialog-actions">
          {!template.builtIn && (
            <button type="button" className="button secondary" disabled={busy} onClick={onDelete}><Trash2 size={14} /> Delete</button>
          )}
          <button type="button" className="button primary" disabled={busy} onClick={onUse}>
            {busy ? <Loader2 size={14} className="spin" /> : <Sparkles size={14} />} Use Template
          </button>
        </div>
      </aside>
    </div>
  );
}
