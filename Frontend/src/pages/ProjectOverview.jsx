
import React, { useEffect, useState } from "react";
import { Link, useParams, useNavigate } from "react-router-dom";
import {
  ArrowLeft,
  Pencil,
  Save,
  X,
  Download,
  Github,
  Rocket,
  Code2,
  ExternalLink,
  Loader2,
  CheckCircle2,
  Globe,
  FileCode2,
  LayoutTemplate
} from "lucide-react";

import { getProjectStatusLabel } from "../constants/projectStatus";
import PageHeader from "../components/PageHeader";
import { useApp } from "../context/AppContext";
import { projectApi, credentialApi } from "../services/api";
import PushDeployButton, { GitVercelIcon } from "../components/PushDeploy";
import SharePanel from "../components/SharePanel";
import SaveTemplateDialog from "../components/SaveTemplateDialog";

export default function ProjectOverview() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { projects, setProjects, notify } = useApp();

  const project = projects.find(
    item => String(item.id) === String(id)
  );

  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);

  const [credentials, setCredentials] = useState({
    github: false,
    vercel: false
  });


  const [downloading, setDownloading] = useState(false);
  const [savingTemplate, setSavingTemplate] = useState(false);
  const [fileCount, setFileCount] = useState(0);

  useEffect(() => {
    if (!project) return;

    setName(project.name || "");
    setDescription(project.description || "");
  }, [project?.id, project?.name, project?.description]);

  useEffect(() => {
    if (!project) return;

    let active = true;

    async function loadPageData() {
      try {
        const [fileResponse, credentialResponse] =
          await Promise.all([
            projectApi.listFiles(id),
            credentialApi.status()
          ]);

        if (!active) return;

        const fileResult =
          fileResponse?.data?.data ??
          fileResponse?.data ??
          fileResponse;

        const files = Array.isArray(fileResult)
          ? fileResult
          : fileResult?.files || [];

        setFileCount(files.length);

        const credentialResult =
          credentialResponse?.data?.data ??
          credentialResponse?.data ??
          credentialResponse;

        setCredentials({
          github: Boolean(credentialResult?.github),
          vercel: Boolean(credentialResult?.vercel)
        });
      } catch (error) {
        console.error(
          "Unable to load project information:",
          error
        );
      }
    }

    loadPageData();

    return () => {
      active = false;
    };
  }, [id, project?.id]);

  function getResponseData(response) {
    return response?.data?.data ?? response?.data ?? response;
  }

  function getErrorMessage(error, fallback) {
    return (
      error.response?.data?.message ||
      error.response?.data?.error ||
      error.message ||
      fallback
    );
  }

  function createSlug(value) {
    return (value || "")
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "");
  }

  // Navigation only. No GitHub API call or push happens here.
  function pushToGitHub() {
    navigate(`/github/manage/${id}`);
  }

  // Navigation only. No Vercel API call or deployment happens here.
  function deployToVercel() {
    navigate(`/vercel/manage/${id}`);
  }

  if (!project) {
    return (
      <section className="panel">
        <h3>Project not found</h3>
        <p>
          This project may have been deleted or is unavailable.
        </p>

        <Link className="button primary" to="/projects">
          Back to My Projects
        </Link>
      </section>
    );
  }

  async function saveDetails() {
    if (!name.trim()) {
      notify("Project name is required.");
      return;
    }

    setSaving(true);

    try {
      const response = await projectApi.update(id, {
        name: name.trim(),
        description: description.trim()
      });

      const result = getResponseData(response);

      setProjects(previous =>
        previous.map(item =>
          String(item.id) === String(id)
            ? {
                ...item,
                ...result,
                name: name.trim(),
                description: description.trim()
              }
            : item
        )
      );

      setEditing(false);
      notify("Project details updated successfully.");
    } catch (error) {
      notify(
        getErrorMessage(
          error,
          "Unable to update project details."
        )
      );
    } finally {
      setSaving(false);
    }
  }

  function cancelEditing() {
    setName(project.name || "");
    setDescription(project.description || "");
    setEditing(false);
  }

  async function downloadZip() {
    setDownloading(true);

    try {
      const response = await projectApi.downloadZip(id);

      const blob = new Blob([response.data], {
        type: "application/zip"
      });

      const url = window.URL.createObjectURL(blob);
      const anchor = document.createElement("a");

      anchor.href = url;
      anchor.download = `${createSlug(project.name) || "project"}.zip`;

      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();

      window.URL.revokeObjectURL(url);

      notify("Project ZIP downloaded successfully.");
    } catch (error) {
      notify(
        getErrorMessage(
          error,
          "Unable to download project ZIP."
        )
      );
    } finally {
      setDownloading(false);
    }
  }

  const projectSlug = createSlug(project.name);
  // Collaborators can open the workspace; owner-only actions are hidden.
  const isOwner = !project.role || project.role === "OWNER";

  return (
    <>
      <PageHeader
        title="Project Management"
        description="Manage your project, source code and deployment."
        action={
          <Link className="button secondary" to="/projects">
            <ArrowLeft size={15} />
            My Projects
          </Link>
        }
      />

      <div className="project-overview-page">
        <section className="panel po-project-header">
          <div className="po-project-title">
            <div className="po-project-icon">
              <Code2 size={25} />
            </div>

            <div className="po-project-fields">
              {editing ? (
                <>
                  <input
                    className="po-name-input"
                    value={name}
                    onChange={event =>
                      setName(event.target.value)
                    }
                    placeholder="Project name"
                  />

                  <textarea
                    className="po-description-input"
                    value={description}
                    onChange={event =>
                      setDescription(event.target.value)
                    }
                    placeholder="Project description"
                    rows={2}
                  />
                </>
              ) : (
                <>
                  <h2>{project.name}</h2>
                  <p>
                    {project.description ||
                      "No project description added."}
                  </p>
                </>
              )}

              <span className="po-project-status">
                <CheckCircle2 size={13} />
                {getProjectStatusLabel(project.status)}
              </span>
            </div>

            <div className="po-title-actions">
              {!isOwner && <span className="po-shared-badge">Shared · {project.role === "EDITOR" ? "Editor" : "Viewer"}</span>}
              {editing ? (
                <>
                  <button
                    className="button secondary"
                    onClick={cancelEditing}
                    disabled={saving}
                  >
                    <X size={14} />
                    Cancel
                  </button>

                  <button
                    className="button primary"
                    onClick={saveDetails}
                    disabled={saving}
                  >
                    {saving ? (
                      <Loader2
                        size={14}
                        className="po-spin"
                      />
                    ) : (
                      <Save size={14} />
                    )}
                    {saving ? "Saving..." : "Save"}
                  </button>
                </>
              ) : isOwner && (
                <button
                  className="button secondary"
                  onClick={() => setEditing(true)}
                >
                  <Pencil size={14} />
                  Edit
                </button>
              )}
            </div>
          </div>

          <div className="po-project-meta">
            <span>
              <FileCode2 size={14} />
              {fileCount} generated files
            </span>

            <span>
              <Globe size={14} />
              {getProjectStatusLabel(project.status)}
            </span>

            {project.githubUrl && (
              <a
                href={project.githubUrl}
                target="_blank"
                rel="noreferrer"
              >
                <Github size={14} />
                GitHub repository
              </a>
            )}

            {project.liveUrl && (
              <a
                href={project.liveUrl}
                target="_blank"
                rel="noreferrer"
              >
                <ExternalLink size={14} />
                Live application
              </a>
            )}
          </div>

          <div className="po-workspace-link">
            <Link
              className="button primary"
              to={`/projects/${id}/workspace`}
            >
              <Code2 size={15} />
              Open Code Workspace
            </Link>
            <button
              type="button"
              className="button secondary"
              onClick={() => setSavingTemplate(true)}
              disabled={fileCount === 0}
              title={fileCount === 0 ? "Generate files before saving a template" : "Save this project as a reusable template"}
            >
              <LayoutTemplate size={15} />
              Save as template
            </button>
          </div>
        </section>

        {isOwner && <section className="po-section">
          <div className="po-section-heading">
            <h3>Project Actions</h3>
            <p>
              Download, connect and publish your application.
            </p>
          </div>

          <div className="po-action-grid">
            {/* DOWNLOAD ZIP */}
            <article className="panel po-action-card">
              <div className="po-action-icon download">
                <Download size={22} />
              </div>

              <h3>Download ZIP</h3>

              <p>
                Download all generated source files in one ZIP archive.
              </p>

              <button
                className="button primary"
                onClick={downloadZip}
                disabled={downloading || fileCount === 0}
              >
                {downloading ? (
                  <Loader2
                    size={14}
                    className="po-spin"
                  />
                ) : (
                  <Download size={14} />
                )}

                {downloading
                  ? "Preparing..."
                  : "Download Project"}
              </button>
            </article>

            {/* GITHUB */}
            <article className="panel po-action-card">
              <div className="po-action-icon github">
                <Github size={22} />
              </div>

              <h3>Push to GitHub</h3>

              <p>
                Open GitHub management to configure and push your
                project{" "}
                <strong>
                  {projectSlug || "project-name"}
                </strong>.
              </p>

              <p className="po-credential-status">
                {credentials.github
                  ? "GitHub credentials connected"
                  : "GitHub credentials not configured"}
              </p>

              <div className="po-action-buttons">
                <button
                  type="button"
                  className="button primary po-manage-git-action"
                  onClick={pushToGitHub}
                >
                  <Github size={14} />
                  {project.githubUrl
                    ? "Manage Git"
                    : "Push to GitHub"}
                </button>

                {project.githubUrl && (
                  <a
                    className="button secondary po-view-action"
                    href={project.githubUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <ExternalLink size={14} />
                    View Repository
                  </a>
                )}
              </div>

              {!credentials.github && (
                <Link
                  to="/settings?highlight=github"
                  className="po-settings-link"
                >
                  Configure GitHub in Settings
                </Link>
              )}
            </article>

            {/* VERCEL */}
            <article className="panel po-action-card">
              <div className="po-action-icon vercel">
                <Rocket size={22} />
              </div>

              <h3>Deploy to Vercel</h3>

              <p>
                Open Vercel management to configure and deploy your
                application{" "}
                <strong>
                  {projectSlug || "project-name"}
                </strong>.
              </p>

              <p className="po-credential-status">
                {credentials.vercel
                  ? "Vercel credentials connected"
                  : "Vercel credentials not configured"}
              </p>

              <div className="po-action-buttons">
                <button
                  type="button"
                  className="button primary"
                  onClick={deployToVercel}
                >
                  <Rocket size={14} />
                  {project.liveUrl
                    ? "Manage Deployment"
                    : "Deploy to Vercel"}
                </button>

                {project.liveUrl && (
                  <a
                    className="button secondary po-view-action"
                    href={project.liveUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <ExternalLink size={14} />
                    View Deployment
                  </a>
                )}
              </div>

              {!credentials.vercel && (
                <Link
                  to="/settings?highlight=vercel"
                  className="po-settings-link"
                >
                  Configure Vercel in Settings
                </Link>
              )}
            </article>

            {/* PUSH & DEPLOY (replaces Live Preview) */}
            <article className="panel po-action-card po-push-deploy-card">
              <div className="po-action-icon push-deploy">
                <GitVercelIcon size={20} />
              </div>

              <h3>Push & Deploy</h3>

              <p>
                Push to the default GitHub branch and deploy it to Vercel in one step.
              </p>

              <p className="po-credential-status">
                {credentials.github && credentials.vercel
                  ? "GitHub and Vercel connected"
                  : "Requires GitHub and Vercel tokens"}
              </p>

              <div className="po-action-buttons">
                <PushDeployButton project={project} />

                {project.liveUrl && (
                  <a
                    className="button secondary po-view-action"
                    href={project.liveUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <ExternalLink size={14} />
                    Open Live Site
                  </a>
                )}
              </div>
            </article>
          </div>
        </section>}

        <SharePanel project={project} />
      </div>

      {savingTemplate && (
        <SaveTemplateDialog project={project} onClose={() => setSavingTemplate(false)} />
      )}
    </>
  );
}
