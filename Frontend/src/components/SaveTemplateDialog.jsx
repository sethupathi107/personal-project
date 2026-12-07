import React, { useState } from "react";
import { LayoutTemplate, Loader2, X } from "lucide-react";
import { useApp } from "../context/AppContext";
import { templateApi } from "../services/templateApi";
import "../pages/UseTemplate.css";

export const TEMPLATE_CATEGORIES = ["Commerce", "Productivity", "Content", "Booking", "Analytics", "API", "Custom"];

// Saves a snapshot of the project's configuration and files as a reusable template.
export default function SaveTemplateDialog({ project, onClose }) {
  const { notify } = useApp();
  const [name, setName] = useState(`${project.name} template`);
  const [description, setDescription] = useState(project.description || "");
  const [category, setCategory] = useState("Custom");
  const [saving, setSaving] = useState(false);

  async function save(event) {
    event.preventDefault();
    if (!name.trim()) return notify("Please enter a template name.", "warning");
    setSaving(true);
    try {
      await templateApi.saveFromProject({ projectId: project.id, name: name.trim(), description: description.trim(), category });
      notify("Template saved. Find it under Use Template → My templates.", "success");
      onClose();
    } catch (error) {
      notify(error.response?.data?.message || "Unable to save the template.", "error");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="tpl-overlay" onClick={onClose}>
      <form className="tpl-dialog panel" role="dialog" aria-modal="true" aria-labelledby="tpl-save-title"
        onClick={event => event.stopPropagation()} onSubmit={save}>
        <header>
          <h3 id="tpl-save-title"><LayoutTemplate size={18} /> Save as template</h3>
          <button type="button" className="tpl-close" onClick={onClose} aria-label="Close"><X size={16} /></button>
        </header>
        <p className="tpl-muted">The template copies this project's configuration and current files. Later edits to the project do not change it.</p>
        <label>Name<input value={name} maxLength={120} onChange={event => setName(event.target.value)} /></label>
        <label>Description<textarea rows={3} value={description} onChange={event => setDescription(event.target.value)} /></label>
        <label>Category
          <select value={category} onChange={event => setCategory(event.target.value)}>
            {TEMPLATE_CATEGORIES.map(item => <option key={item}>{item}</option>)}
          </select>
        </label>
        <div className="tpl-dialog-actions">
          <button type="button" className="button secondary" onClick={onClose}>Cancel</button>
          <button className="button primary" disabled={saving}>
            {saving ? <Loader2 size={14} className="spin" /> : <LayoutTemplate size={14} />} Save template
          </button>
        </div>
      </form>
    </div>
  );
}
