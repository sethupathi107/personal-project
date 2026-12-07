import React, { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Search, FolderKanban, FileCode2, LayoutTemplate, Compass, Loader2 } from "lucide-react";
import { useApp } from "../context/AppContext";
import { TEMPLATES } from "./StartOptions";
import { sharingApi } from "../services/sharingApi";
import "../layout/GlobalSearch.css";

const PAGES = [
  ["Dashboard", "/dashboard"],
  ["Create Project", "/create-project"],
  ["My Projects", "/projects"],
  ["Shared Projects", "/shared-projects"],
  ["Use Template", "/templates"],
  ["GitHub Integration", "/github"],
  ["Vercel Deployment", "/vercel"],
  ["Backend Integration", "/backend-integration"],
  ["Deployment History", "/deployments"],
  ["Settings", "/settings"],
  ["Help & Support", "/help"]
];

const GROUPS = [
  ["project", "Projects", FolderKanban],
  ["file", "Files", FileCode2],
  ["template", "Templates", LayoutTemplate],
  ["page", "Pages", Compass]
];

const matches = (q, ...values) => values.some(value => String(value || "").toLowerCase().includes(q));

export default function GlobalSearch() {
  const { projects } = useApp();
  const navigate = useNavigate();
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [files, setFiles] = useState([]);
  const [loadingFiles, setLoadingFiles] = useState(false);
  const inputRef = useRef(null);
  const boxRef = useRef(null);

  const q = query.trim().toLowerCase();

  // File paths come from the backend (permission-scoped), debounced.
  useEffect(() => {
    if (q.length < 2) { setFiles([]); return undefined; }
    let current = true;
    setLoadingFiles(true);
    const timer = window.setTimeout(async () => {
      try {
        const response = await sharingApi.searchFiles(q);
        if (current) setFiles(response?.data?.files || []);
      } catch {
        if (current) setFiles([]);
      } finally {
        if (current) setLoadingFiles(false);
      }
    }, 250);
    return () => { current = false; window.clearTimeout(timer); };
  }, [q]);

  const results = useMemo(() => {
    if (!q) return [];
    const projectHits = (projects || [])
      .filter(p => matches(q, p.name, p.description))
      .slice(0, 6)
      .map(p => ({ type: "project", key: `p${p.id}`, label: p.name, hint: p.role && p.role !== "OWNER" ? `Shared · ${p.role.toLowerCase()}` : p.status, to: `/projects/${p.id}` }));
    const fileHits = files.slice(0, 8).map(f => ({
      type: "file", key: `f${f.fileId}`, label: f.filePath, hint: f.projectName, to: `/projects/${f.projectId}/workspace`
    }));
    const templateHits = TEMPLATES
      .filter(t => matches(q, t.name, t.description, ...(t.stack || [])))
      .slice(0, 4)
      .map(t => ({ type: "template", key: `t${t.id}`, label: t.name, hint: (t.stack || []).join(" · "), to: "/templates" }));
    const pageHits = PAGES
      .filter(([label]) => matches(q, label))
      .map(([label, to]) => ({ type: "page", key: `g${to}`, label, hint: to, to }));
    return [...projectHits, ...fileHits, ...templateHits, ...pageHits];
  }, [q, projects, files]);

  useEffect(() => { setActive(0); }, [q]);

  // Ctrl/Cmd+K focuses the search; clicking outside closes it.
  useEffect(() => {
    const onKey = event => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        inputRef.current?.focus();
        setOpen(true);
      }
    };
    const onClick = event => { if (boxRef.current && !boxRef.current.contains(event.target)) setOpen(false); };
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onClick);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onClick);
    };
  }, []);

  function go(item) {
    if (!item) return;
    setOpen(false);
    setQuery("");
    inputRef.current?.blur();
    navigate(item.to);
  }

  function onKeyDown(event) {
    if (event.key === "ArrowDown") { event.preventDefault(); setOpen(true); setActive(i => Math.min(i + 1, results.length - 1)); }
    else if (event.key === "ArrowUp") { event.preventDefault(); setActive(i => Math.max(i - 1, 0)); }
    else if (event.key === "Enter") { event.preventDefault(); go(results[active]); }
    else if (event.key === "Escape") { setOpen(false); inputRef.current?.blur(); }
  }

  const isMac = typeof navigator !== "undefined" && /Mac/i.test(navigator.platform);
  const showPanel = open && q.length > 0;

  return (
    <div className="top-search global-search" ref={boxRef}>
      <Search size={15} />
      <input
        ref={inputRef}
        value={query}
        onChange={event => { setQuery(event.target.value); setOpen(true); }}
        onFocus={() => setOpen(true)}
        onKeyDown={onKeyDown}
        placeholder="Search projects, files, templates, or pages…"
        role="combobox"
        aria-expanded={showPanel}
        aria-controls="global-search-results"
        aria-activedescendant={showPanel && results[active] ? `gs-${results[active].key}` : undefined}
        aria-label="Global search"
      />
      {loadingFiles ? <Loader2 size={14} className="spin" /> : <kbd>{isMac ? "⌘ K" : "Ctrl K"}</kbd>}

      {showPanel && (
        <div className="global-search-panel" id="global-search-results" role="listbox">
          {results.length === 0 ? (
            <p className="global-search-empty">{loadingFiles ? "Searching…" : `No results for “${query.trim()}”.`}</p>
          ) : GROUPS.map(([type, title, Icon]) => {
            const items = results.filter(item => item.type === type);
            if (!items.length) return null;
            return (
              <div key={type} className="global-search-group">
                <small>{title}</small>
                {items.map(item => {
                  const index = results.indexOf(item);
                  return (
                    <button
                      type="button"
                      key={item.key}
                      id={`gs-${item.key}`}
                      role="option"
                      aria-selected={index === active}
                      className={index === active ? "active" : ""}
                      onMouseEnter={() => setActive(index)}
                      onMouseDown={event => event.preventDefault()}
                      onClick={() => go(item)}
                    >
                      <Icon size={15} />
                      <span><b>{item.label}</b>{item.hint && <em>{item.hint}</em>}</span>
                    </button>
                  );
                })}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
