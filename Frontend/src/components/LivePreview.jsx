import React, { useMemo, useState } from "react";
import { RefreshCw, X, ExternalLink, MonitorPlay } from "lucide-react";

/*
 * Runs a project's web frontend inside a sandboxed iframe, with no build server.
 * - Static sites: local <link>/<script> files are inlined.
 * - React/Vite (JS/JSX/TS/TSX): sources are transpiled in the iframe with Babel
 *   standalone, wired together with an import map, and npm packages load from esm.sh.
 * The iframe has no allow-same-origin, so project code cannot read this app's
 * storage or token, even for imported repositories.
 * shortcut: no Vue/Svelte/Angular, CSS modules or Node APIs; deploy for a full build.
 */

const norm = path => String(path || "").replace(/\\/g, "/").replace(/^\/+/, "");

function pickIndex(files) {
  const htmls = files.filter(f => /(^|\/)index\.html$/i.test(f.path));
  const score = f => (/type=["']module["']/.test(f.content) ? 0 : 10)
    + (/(^|\/)(public|dist|build)\//i.test(f.path) ? 20 : 0)
    + f.path.split("/").length;
  return htmls.sort((a, b) => score(a) - score(b))[0] || null;
}

// The runtime that executes inside the iframe. Kept as a plain string.
const RUNTIME = String.raw`
(function () {
  var data = JSON.parse(document.getElementById("ca-files").textContent);
  var files = data.files, root = data.root, entry = data.entry;
  var EXT = ["", ".jsx", ".js", ".tsx", ".ts", "/index.jsx", "/index.js", "/index.tsx", "/index.ts"];
  function show(msg) {
    var el = document.getElementById("ca-error");
    el.style.display = "block";
    el.textContent = msg;
  }
  // The iframe has an opaque origin: real storage throws, so give apps in-memory storage.
  function memoryStorage() {
    var d = {};
    return { getItem: function (k) { return k in d ? d[k] : null; }, setItem: function (k, v) { d[k] = String(v); },
      removeItem: function (k) { delete d[k]; }, clear: function () { d = {}; }, key: function (i) { return Object.keys(d)[i] || null; },
      get length() { return Object.keys(d).length; } };
  }
  ["localStorage", "sessionStorage"].forEach(function (name) {
    try { window[name].getItem("x"); } catch (e) { Object.defineProperty(window, name, { value: memoryStorage(), configurable: true }); }
  });
  var missing = [];
  window.addEventListener("error", function (e) { show(String(e.message || e.error)); });
  window.addEventListener("unhandledrejection", function (e) { show(String(e.reason && (e.reason.stack || e.reason.message) || e.reason)); });

  function resolve(from, spec) {
    var base = from.split("/"); base.pop();
    var parts = spec.charAt(0) === "/" ? (root ? root.split("/") : []) : base;
    spec.replace(/^\//, "").split("/").forEach(function (p) {
      if (p === "..") parts.pop(); else if (p && p !== ".") parts.push(p);
    });
    var target = parts.join("/");
    for (var i = 0; i < EXT.length; i++) if (files[target + EXT[i]] !== undefined) return target + EXT[i];
    return null;
  }
  // Use the versions the project's package.json declares.
  var pkg = {};
  try { pkg = JSON.parse(files[(root ? root + "/" : "") + "package.json"] || "{}"); } catch (e) {}
  var deps = Object.assign({}, pkg.devDependencies, pkg.dependencies);
  function version(name) {
    var m = String(deps[name] || "").match(/\d+(\.\d+){0,2}/);
    return m ? "@" + m[0] : "";
  }
  var REACT = "https://esm.sh/react" + (version("react") || "@18.3.1"), DOM = "https://esm.sh/react-dom" + (version("react-dom") || "@18.3.1");
  var imports = {
    "react": REACT, "react/jsx-runtime": REACT + "/jsx-runtime", "react/jsx-dev-runtime": REACT + "/jsx-dev-runtime",
    "react-dom": DOM, "react-dom/client": DOM + "/client"
  };
  function bare(spec) {
    if (imports[spec]) return spec;
    var seg = spec.split("/"), name = spec.charAt(0) === "@" ? seg.slice(0, 2).join("/") : seg[0];
    var url = "https://esm.sh/" + name + version(name) + spec.slice(name.length);
    if (/\.css$/i.test(spec)) {
      // CSS from packages: load as a stylesheet, import as an empty module.
      var link = document.createElement("link"); link.rel = "stylesheet"; link.href = url; document.head.appendChild(link);
      imports[spec] = "data:text/javascript,export default {}";
      return spec;
    }
    url += "?external=react,react-dom";
    if (name === "react-router-dom" || name === "react-router") {
      // about:srcdoc has no usable URL or history, so browser routers render nothing. Swap in memory routers.
      imports[spec] = URL.createObjectURL(new Blob([
        "export * from " + JSON.stringify(url) + ";\n" +
        "export { MemoryRouter as BrowserRouter, MemoryRouter as HashRouter, createMemoryRouter as createBrowserRouter, createMemoryRouter as createHashRouter } from " + JSON.stringify(url) + ";"
      ], { type: "text/javascript" }));
    } else {
      imports[spec] = url;
    }
    return spec;
  }
  function moduleFor(path) {
    var src = files[path];
    if (/\.css$/i.test(path)) {
      return "const s=document.createElement('style');s.textContent=" + JSON.stringify(src) + ";document.head.appendChild(s);export default {};";
    }
    if (/\.json$/i.test(path)) return "export default " + src + ";";
    if (!/\.(jsx?|tsx?|mjs)$/i.test(path)) return "export default " + JSON.stringify(path.split("/").pop()) + ";";
    var code = Babel.transform(src, {
      filename: path,
      presets: [["react", { runtime: "automatic" }], ["typescript", { isTSX: true, allExtensions: true }]]
    }).code;
    code = code.replace(/import\.meta\.env/g, "window.__CA_ENV__");
    return code.replace(/(\bfrom\s*|\bimport\s*\(?\s*)(["'])([^"']+)\2/g, function (m, pre, q, spec) {
      if (/^(https?:|data:|blob:)/.test(spec)) return m;
      if (spec.charAt(0) === "." || spec.charAt(0) === "/") {
        var hit = resolve(path, spec);
        if (!hit) missing.push(spec + "  (imported by " + path + ")");
        return hit ? pre + q + "@app/" + hit + q : pre + q + "data:text/javascript,export default {}" + q;
      }
      return pre + q + bare(spec) + q;
    });
  }
  try {
    window.__CA_ENV__ = { MODE: "development", DEV: true, PROD: false, BASE_URL: "/" };
    var done = {}, queue = [entry];
    while (queue.length) {
      var p = queue.shift();
      if (done[p] !== undefined) continue;
      var js = moduleFor(p);
      done[p] = URL.createObjectURL(new Blob([js], { type: "text/javascript" }));
      js.replace(/["']@app\/([^"']+)["']/g, function (m, dep) { if (done[dep] === undefined) queue.push(dep); return m; });
    }
    Object.keys(done).forEach(function (p) { imports["@app/" + p] = done[p]; });
    if (missing.length) show("Missing project files — the app may not render until they exist:\n" + missing.join("\n"));
    var map = document.createElement("script");
    map.type = "importmap";
    map.textContent = JSON.stringify({ imports: imports });
    document.head.appendChild(map);
    var start = document.createElement("script");
    start.type = "module";
    start.textContent = "import '@app/" + entry + "';";
    document.body.appendChild(start);
  } catch (e) {
    show(e && (e.stack || e.message) || String(e));
  }
})();`;

function buildDocument(rawFiles) {
  const files = rawFiles.map(f => ({ path: norm(f.filePath || f.path), content: f.fileContent ?? f.content ?? "" }));
  const index = pickIndex(files);
  if (!index) return { error: "No index.html found. Live preview needs a web frontend with an index.html." };

  const root = index.path.includes("/") ? index.path.slice(0, index.path.lastIndexOf("/")) : "";
  const byPath = Object.fromEntries(files.map(f => [f.path, f.content]));
  const inRoot = href => norm((root ? root + "/" : "") + String(href).replace(/^\.?\//, ""));
  const isLocal = href => href && !/^(https?:)?\/\//i.test(href) && !href.startsWith("data:");

  let html = index.content;
  // Inline local stylesheets.
  html = html.replace(/<link\b[^>]*rel=["']stylesheet["'][^>]*>/gi, tag => {
    const href = (tag.match(/href=["']([^"']+)["']/i) || [])[1];
    const css = isLocal(href) ? byPath[inRoot(href)] : undefined;
    return css === undefined ? tag : `<style>${css}</style>`;
  });

  // Find a module entry; classic local scripts are inlined.
  let entry = null;
  html = html.replace(/<script\b([^>]*)src=["']([^"']+)["']([^>]*)><\/script>/gi, (tag, pre, src, post) => {
    if (!isLocal(src)) return tag;
    const path = inRoot(src);
    if (/type=["']module["']/i.test(pre + post)) {
      if (byPath[path] !== undefined) { entry = path; return ""; }
      return tag;
    }
    return byPath[path] === undefined ? tag : `<script>${byPath[path].replace(/<\/script/gi, "<\\/script")}</script>`;
  });

  const payload = JSON.stringify({ files: byPath, root, entry }).replace(/</g, "\\u003c");
  const shell = `<div id="ca-error" style="display:none;position:fixed;inset:auto 8px 8px 8px;z-index:2147483647;max-height:45%;overflow:auto;background:#1f1020;color:#ffb4c0;font:12px/1.5 ui-monospace,monospace;padding:10px 12px;border-radius:8px;white-space:pre-wrap"></div>`;
  const runtime = entry
    ? `<script type="application/json" id="ca-files">${payload}</script>
       <script src="https://unpkg.com/@babel/standalone@7.26.4/babel.min.js"></script>
       <script>${RUNTIME}</script>`
    : "";

  const doc = /<\/body>/i.test(html)
    ? html.replace(/<\/body>/i, `${shell}${runtime}</body>`)
    : `${html}${shell}${runtime}`;
  return { doc, entry, indexPath: index.path };
}

export default function LivePreview({ files, liveUrl, onClose }) {
  const [nonce, setNonce] = useState(0);
  const [mode, setMode] = useState("workspace");
  const built = useMemo(() => buildDocument(files || []), [files, nonce]);

  return (
    <aside className="live-preview">
      <header>
        <MonitorPlay size={16} />
        <b>Live preview</b>
        <div className="live-preview-tabs" role="tablist">
          <button type="button" className={mode === "workspace" ? "active" : ""} onClick={() => setMode("workspace")}>Workspace</button>
          <button type="button" className={mode === "deployed" ? "active" : ""} onClick={() => setMode("deployed")} disabled={!liveUrl}>Deployed</button>
        </div>
        <button type="button" className="ws-icon-button" onClick={() => setNonce(n => n + 1)} title="Reload preview"><RefreshCw size={14} /></button>
        {mode === "deployed" && liveUrl && (
          <a className="ws-icon-button" href={liveUrl} target="_blank" rel="noopener noreferrer" title="Open in new tab"><ExternalLink size={14} /></a>
        )}
        <button type="button" className="ws-icon-button" onClick={onClose} title="Close preview"><X size={15} /></button>
      </header>

      {mode === "deployed" ? (
        <iframe title="Deployed site" src={liveUrl} sandbox="allow-scripts allow-forms allow-popups" />
      ) : built.error ? (
        <div className="live-preview-empty">{built.error}</div>
      ) : (
        <>
          <small className="live-preview-meta">
            {built.indexPath}{built.entry ? ` → ${built.entry}` : " (static)"} · saved files only · API calls need the backend running
          </small>
          {/* No allow-same-origin: project code runs in an opaque origin. */}
          <iframe key={nonce} title="Workspace preview" srcDoc={built.doc} sandbox="allow-scripts allow-forms allow-modals allow-popups" />
        </>
      )}
    </aside>
  );
}
