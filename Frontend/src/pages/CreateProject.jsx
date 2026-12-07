
import React, { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import {
  ArrowLeft,
  ArrowRight,
  Sparkles,
  Check,
  CheckCircle2,
  Code2,
  Globe,
  Smartphone,
  Server,
  Plus,
  X,
  LoaderCircle,
  AlertTriangle
} from "lucide-react";
import PageHeader from "../components/PageHeader";
import { useApp } from "../context/AppContext";
import { projectApi } from "../services/api";
import StartOptions from "../components/StartOptions";

const steps = [
  "Project Details",
  "Configuration",
  "Review & Generate",
  "Debugging",
  "Generated"
];

const types = [
  ["Web Application", Globe, "Full-stack web app"],
  ["Mobile Application", Smartphone, "Mobile-first application"],
  ["API / Backend", Server, "REST API or service"]
];

export default function CreateProject() {
  const { setProjects, notify } = useApp();
  const navigate = useNavigate();

  const [creationMode, setCreationMode] = useState(null);
  const [prompt, setPrompt] = useState("");
  const [promptAnalyzing, setPromptAnalyzing] = useState(false);
  const [promptAnalyzed, setPromptAnalyzed] = useState(false);
  const [step, setStep] = useState(0);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [features, setFeatures] = useState([
    "User authentication",
    "Dashboard"
  ]);
  const [feature, setFeature] = useState("");
  const [type, setType] = useState("Web Application");
  const [architecture, setArchitecture] = useState("Monolithic");
  const [stack, setStack] = useState([
    "React",
    "Spring Boot",
    "MySQL"
  ]);
  const location = useLocation();

  // Templates prefill the manual flow; the user reviews every step before generating.
  function applyTemplate(template) {
    setName(template.name);
    setDescription(template.description);
    setFeatures(template.features);
    setType(template.type);
    setArchitecture(template.architecture);
    setStack(template.stack);
    setStep(0);
    setCreationMode("manual");
    notify(`${template.name} template loaded. Review and adjust before generating.`, "success");
  }

  // Use Template page hands a template over in the route state.
  useEffect(() => {
    if (location.state?.template) {
      applyTemplate(location.state.template);
      navigate(location.pathname, { replace: true, state: null });
    }
  }, [location.state]);
  const [loading, setLoading] = useState(false);
  const [createdId, setCreatedId] = useState("");
  const [generationProgress, setGenerationProgress] = useState({
    status: "NOT_STARTED", stage: "waiting", message: "Waiting to start generation.",
    progress: 0, filesGenerated: 0, totalFiles: 0, completed: false
  });
  const [generationError, setGenerationError] = useState("");
  const [generationComplete, setGenerationComplete] = useState(false);
  const [assistantInput, setAssistantInput] = useState("");
  const [assistantVisible, setAssistantVisible] = useState(true);
  const [assistantLoading, setAssistantLoading] = useState(false);
  const [assistantMessages, setAssistantMessages] = useState([
    {
      role: "assistant",
      text: "Hi! Ask me for help with project ideas, features, descriptions, architecture, or technology choices. I can suggest updates for your manual configuration."
    }
  ]);
  const [assistantSuggestion, setAssistantSuggestion] = useState(null);

  const toggle = t => {
    setStack(v =>
      v.includes(t)
        ? v.filter(x => x !== t)
        : [...v, t]
    );
  };

  // Support both plain payloads and backend ApiResponse wrappers.
  const unwrap = response => {
    let value = response;

    for (let i = 0; i < 3; i += 1) {
      if (
        value &&
        !Array.isArray(value) &&
        typeof value === "object" &&
        value.data !== undefined &&
        !(
          value.filesGenerated !== undefined ||
          value.projectId !== undefined ||
          value.id !== undefined ||
          value.files !== undefined ||
          value.content !== undefined
        )
      ) {
        value = value.data;
      } else {
        break;
      }
    }

    return value;
  };

  useEffect(() => {
    if (!createdId || step !== 4 || generationComplete || generationProgress.status === "FAILED") return;
    let active = true;
    const poll = async () => {
      try {
        const response = await projectApi.generationProgress(createdId);
        const progress = unwrap(response);
        if (active && progress) {
          const backendStage = String(progress.generationStage ?? progress.stage ?? "").toUpperCase();
          const stageMap = {
            ANALYZING_REQUIREMENTS: "planning",
            PREPARING_STRUCTURE: "structure",
            PREPARING_PROJECT_STRUCTURE: "structure",
            GENERATING_SOURCE: "generating",
            GENERATING_SOURCE_CODE: "generating",
            VALIDATING_FILES: "validating",
            FINAL_VALIDATION: "validating",
            SAVING_FILES: "saving",
            COMPLETED: "completed",
            READY: "completed",
            FAILED: "failed"
          };
          setGenerationProgress(previous => ({
            ...previous,
            status: String(progress.status ?? previous.status).toUpperCase(),
            stage: stageMap[backendStage] || previous.stage,
            message: progress.generationMessage ?? progress.message ?? previous.message,
            progress: Number(progress.generationProgress ?? progress.progress ?? previous.progress ?? 0),
            filesGenerated: Number(progress.generatedFiles ?? progress.filesGenerated ?? previous.filesGenerated ?? 0),
            totalFiles: Number(progress.totalFiles ?? previous.totalFiles ?? 0),
            completed: Boolean(progress.completed ?? previous.completed),
            failed: Boolean(progress.failed ?? previous.failed)
          }));
        }
      } catch (error) {
        // The generation request remains authoritative; transient polling errors are harmless.
        console.debug("Generation progress polling failed:", error.message);
      }
    };
    poll();
    const timer = window.setInterval(poll, 1200);
    return () => { active = false; window.clearInterval(timer); };
  }, [createdId, step, generationComplete, generationProgress.status]);

  async function verifyGeneration(projectId, response) {
    const generation = unwrap(response);
    const generatedCount = Number(generation?.filesGenerated ?? 0);
    const generationStatus = String(generation?.status ?? "").toUpperCase();
    const manifest = Array.isArray(generation?.manifest) ? generation.manifest : [];
    const successfulStatuses = new Set(["READY", "GENERATED", "COMPLETED", "SUCCESS", "SUCCESSFUL"]);
    if (!successfulStatuses.has(generationStatus)) throw new Error(generationStatus ? `Generation did not complete. Current status: ${generationStatus}` : "The generation API did not return a successful status.");
    if (!Number.isFinite(generatedCount) || generatedCount < 1) throw new Error("Gemini did not return any generated files.");
    if (manifest.length !== generatedCount) throw new Error(`Generation reported ${generatedCount} files, but its manifest contains ${manifest.length}.`);
    const filesPayload = unwrap(await projectApi.listFiles(projectId));
    const files = Array.isArray(filesPayload) ? filesPayload : Array.isArray(filesPayload?.files) ? filesPayload.files : Array.isArray(filesPayload?.content) ? filesPayload.content : Array.isArray(filesPayload?.data) ? filesPayload.data : [];
    if (files.length < generatedCount) throw new Error(`Generation reported ${generatedCount} files, but only ${files.length} are available in the workspace.`);
    setGenerationProgress({ status: "GENERATED", stage: "completed", message: "All files saved and validated successfully.", progress: 100, filesGenerated: generatedCount, totalFiles: generatedCount, completed: true });
    setGenerationComplete(true);
    setGenerationError("");
    notify(`Project generated successfully: ${generatedCount} files saved and ready.`);
  }

  async function runGeneration(projectId) {
    setLoading(true);
    setGenerationError("");
    setGenerationComplete(false);
    setGenerationProgress({ status: "GENERATING", stage: "planning", message: "Preparing project generation...", progress: 5, filesGenerated: 0, totalFiles: 0, completed: false });
    try {
      const response = await projectApi.generate(projectId);
      await verifyGeneration(projectId, response);
    } catch (error) {
      console.error("Project generation failed:", error);
      const body = error.response?.data;
      const message = body?.message || body?.error?.message || (typeof body?.error === "string" ? body.error : "") || error.message || "Project generation failed.";
      setGenerationError(message);
      setGenerationProgress(previous => ({ ...previous, status: "FAILED", stage: "failed", message, completed: true }));
      // AI quota/token limits are handled by the global limit dialog before reaching here.
      notify(message, "error");
    } finally { setLoading(false); }
  }

  async function analyzeProjectPrompt() {
    if (prompt.trim().length < 20) {
      notify("Please enter a more detailed project prompt (at least 20 characters).");
      return;
    }

    setPromptAnalyzing(true);

    try {
      const response = await projectApi.analyzePrompt({
        prompt: prompt.trim()
      });

      const analysis = unwrap(response);

      if (!analysis?.projectName) {
        throw new Error("AI analysis did not return project details.");
      }

      setName(analysis.projectName);
      setDescription(analysis.description || prompt.trim());

      setFeatures(
        Array.isArray(analysis.features) && analysis.features.length
          ? [...new Set(
              analysis.features
                .map(item => String(item).trim())
                .filter(Boolean)
            )]
          : ["User authentication", "Dashboard", "CRUD operations"]
      );

      const projectType = String(
        analysis.projectType || "FULLSTACK"
      ).toUpperCase();

      setType(
        projectType === "MOBILE"
          ? "Mobile Application"
          : projectType === "BACKEND"
            ? "API / Backend"
            : "Web Application"
      );

      setArchitecture(
        String(analysis.architecture || "MONOLITHIC").toUpperCase() ===
        "MICROSERVICES"
          ? "Microservices"
          : "Monolithic"
      );

      setStack([
        analysis.frontendFramework,
        analysis.backendFramework,
        analysis.databaseType
      ].filter(value => value && String(value).trim()));

      setPromptAnalyzed(true);
      setCreationMode("ai");
      setStep(0);

      notify("Prompt analyzed. Review the generated project details.");
    } catch (error) {
      console.error("Prompt analysis failed:", error);

      notify(
        error.response?.data?.message ||
        error.message ||
        "Unable to analyze the project prompt."
      );
    } finally {
      setPromptAnalyzing(false);
    }
  }

  function applyAssistantSuggestion() {
    if (!assistantSuggestion) return;

    const suggestion = assistantSuggestion;
    if (suggestion.projectName) setName(suggestion.projectName);
    if (suggestion.description) setDescription(suggestion.description);
    if (Array.isArray(suggestion.features) && suggestion.features.length) {
      setFeatures([...new Set(suggestion.features.map(item => String(item).trim()).filter(Boolean))]);
    }

    const suggestedType = String(suggestion.projectType || "").toUpperCase();
    if (suggestedType) {
      setType(suggestedType === "MOBILE" ? "Mobile Application" : suggestedType === "BACKEND" ? "API / Backend" : "Web Application");
    }

    const suggestedArchitecture = String(suggestion.architecture || "").toUpperCase();
    if (suggestedArchitecture) setArchitecture(suggestedArchitecture === "MICROSERVICES" ? "Microservices" : "Monolithic");

    const suggestedStack = [suggestion.frontendFramework, suggestion.backendFramework, suggestion.databaseType]
      .filter(value => value && String(value).trim());
    if (suggestedStack.length) setStack([...new Set(suggestedStack)]);

    setAssistantMessages(previous => [...previous, {
      role: "assistant",
      text: "Suggested changes have been applied to your form. Review the project details and technology selections before continuing."
    }]);
    setAssistantSuggestion(null);
    notify("AI suggestions applied to manual configuration.");
  }

  async function sendAssistantMessage(message = assistantInput) {
    const question = String(message || "").trim();
    if (!question || assistantLoading) return;

    setAssistantInput("");
    setAssistantSuggestion(null);
    setAssistantMessages(previous => [...previous, { role: "user", text: question }]);
    setAssistantLoading(true);

    const contextPrompt = `You are the AI configuration assistant inside Code Architect. Help the user improve their manually configured software project. Interpret the user's request and current project context. Return suitable project details and practical recommendations using the required project analysis format. Do not claim that you changed the form; the user must choose Apply Suggestions.

CURRENT PROJECT DETAILS:
Project name: ${name || "Not set"}
Description: ${description || "Not set"}
Project type: ${type}
Architecture: ${architecture}
Current technology stack: ${stack.join(", ") || "Not selected"}
Current features: ${features.join(", ") || "Not set"}

USER REQUEST:
${question}`;

    try {
      const response = await projectApi.analyzePrompt({ prompt: contextPrompt.slice(0, 4000) });
      const suggestion = unwrap(response);
      if (!suggestion || (!suggestion.projectName && !suggestion.description && !suggestion.features)) {
        throw new Error("The AI assistant did not return usable project suggestions.");
      }

      setAssistantSuggestion(suggestion);
      const featureList = Array.isArray(suggestion.features) ? suggestion.features : [];
      const techList = [suggestion.frontendFramework, suggestion.backendFramework, suggestion.databaseType].filter(Boolean);
      const reply = [
        suggestion.description || "I prepared some project configuration suggestions.",
        featureList.length ? `Suggested features: ${featureList.join(", ")}.` : "",
        techList.length ? `Suggested stack: ${techList.join(" + ")}.` : "",
        suggestion.architecture ? `Architecture: ${suggestion.architecture}.` : "",
        "Use Apply Suggestions if you want me to update the form."
      ].filter(Boolean).join("\n\n");
      setAssistantMessages(previous => [...previous, { role: "assistant", text: reply }]);
    } catch (error) {
      const messageText = error.response?.data?.message || error.message || "Unable to contact the AI assistant.";
      setAssistantMessages(previous => [...previous, {
        role: "assistant",
        text: `I couldn't prepare suggestions: ${messageText}`
      }]);
    } finally {
      setAssistantLoading(false);
    }
  }

  async function create() {
    if (!name.trim()) {
      notify("Please enter a project name.");
      setStep(0);
      return;
    }

    setLoading(true);

    try {
      const projectResponse = await projectApi.create({
        name: name.trim(),
        description: [
          description.trim(),
          features.length
            ? `Key features: ${features.join(", ")}`
            : ""
        ].filter(Boolean).join("\n\n")
      });

      const project = unwrap(projectResponse);

      if (!project?.id) {
        throw new Error(
          "Project was created but the API did not return its ID."
        );
      }

      const frontend = stack.find(item =>
        ["React", "HTML / CSS"].includes(item)
      );

      const backend = stack.find(item =>
        [
          "Spring Boot",
          "Node.js",
          "Express",
          "Java",
          "Python",
          "Django",
          "Flask"
        ].includes(item)
      );

      const database = stack.find(item =>
        ["MySQL", "MongoDB"].includes(item)
      );

      const projectType =
        type === "Web Application"
          ? "FULLSTACK"
          : type === "Mobile Application"
            ? "MOBILE"
            : "BACKEND";

      await projectApi.saveConfig(project.id, {
        projectType,
        architecture: architecture.toUpperCase(),
        frontendFramework: frontend || "",
        backendFramework: backend || "",
        databaseType: database || ""
      });

      setProjects(previous => [project, ...previous.filter(item => String(item.id) !== String(project.id))]);
      setCreatedId(String(project.id));
      setStep(4);
      setGenerationProgress({ status: "GENERATING", stage: "planning", message: "Analyzing requirements and preparing project structure.", progress: 5, filesGenerated: 0, totalFiles: 0, completed: false });
      setGenerationError("");
      const generationResponse = await projectApi.generate(project.id);
      await verifyGeneration(project.id, generationResponse);
      setProjects(previous => [project, ...previous.filter(item => String(item.id) !== String(project.id))]);
    } catch (error) {
      console.error("Project creation or generation failed:", error);
      const responseBody = error.response?.data;
      const errorMessage = responseBody?.message || responseBody?.error?.message || (typeof responseBody?.error === "string" ? responseBody.error : "") || error.message || "Project generation failed.";
      setGenerationError(errorMessage);
      setGenerationProgress(previous => ({ ...previous, status: "FAILED", stage: "failed", message: errorMessage, completed: true }));
      notify(errorMessage, "error");
    } finally {
      setLoading(false);
    }
  }

  return (
    <>
      <PageHeader
        title={creationMode === "manual" ? "Manual Project Setup" : creationMode === "prompt" ? "AI-Assisted Project Setup" : "Create New Project"}
        description={creationMode === "manual" ? "Define your project details and choose each technology yourself." : creationMode === "prompt" ? "Describe your idea and let AI prepare the project configuration." : "Choose how you want to configure your new application."}
        action={
          <Link className="button secondary" to="/projects">
            <ArrowLeft size={14} /> My Projects
          </Link>
        }
      />

      {!creationMode && (
        <section
          className="panel creation-choice"
          style={{ padding: "clamp(24px, 4vw, 48px)", maxWidth: 1120, margin: "24px auto" }}
        >
          <div className="creation-choice-heading" style={{ textAlign: "center", maxWidth: 680, margin: "0 auto 34px" }}>
            <span
              className="creation-choice-icon"
              style={{ display: "inline-flex", width: 58, height: 58, alignItems: "center", justifyContent: "center", borderRadius: 18, background: "#f1eaff", color: "#7c3aed", marginBottom: 14 }}
            >
              <Code2 size={27} />
            </span>
            <h2 style={{ marginBottom: 10 }}>Choose your project setup method</h2>
            <p style={{ margin: 0, lineHeight: 1.7 }}>
              Start with a guided manual setup or let AI turn your idea into a project configuration. You can review everything before generating code.
            </p>
          </div>

          <div className="creation-choice-grid" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: 20 }}>
            <button
              type="button"
              className="creation-choice-card"
              onClick={() => setCreationMode("manual")}
              style={{ textAlign: "left", position: "relative", display: "flex", flexDirection: "column", gap: 14, minHeight: 300, padding: 26, border: "1px solid var(--border, #e5e1ed)", borderRadius: 18, background: "var(--card, #fff)", cursor: "pointer", transition: "transform .2s ease, border-color .2s ease" }}
            >
              <span className="choice-card-icon" style={{ display: "inline-flex", width: 52, height: 52, alignItems: "center", justifyContent: "center", borderRadius: 15, background: "#f1eaff", color: "#7c3aed" }}>
                <Code2 size={25} />
              </span>
              <span style={{ fontSize: 13, fontWeight: 700, letterSpacing: ".09em", color: "#7c3aed" }}>FULL CONTROL</span>
              <b style={{ fontSize: 21 }}>Manual Setup</b>
              <small style={{ fontSize: 15, lineHeight: 1.7, color: "var(--muted, #777)" }}>
                Build your configuration step by step. Enter project details, add features, and select your frontend, backend, database and architecture.
              </small>
              <span style={{ display: "grid", gap: 8, marginTop: 2, fontSize: 14.5, color: "var(--text, #333)" }}>
                <span><CheckCircle2 size={14} style={{ verticalAlign: "-2px", color: "#16a34a", marginRight: 7 }} />Choose every technology yourself</span>
                <span><CheckCircle2 size={14} style={{ verticalAlign: "-2px", color: "#16a34a", marginRight: 7 }} />Get optional help from the AI assistant</span>
                <span><CheckCircle2 size={14} style={{ verticalAlign: "-2px", color: "#16a34a", marginRight: 7 }} />Edit all details before generation</span>
              </span>
              <span
                className="choice-action manual-choice-action"
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 8,
                  width: "100%",
                  boxSizing: "border-box",
                  marginTop: "auto",
                  padding: "13px 16px",
                  border: "1px solid #7c3aed",
                  borderRadius: 10,
                  background: "#f3edff",
                  color: "#7c3aed",
                  fontWeight: 700
                }}
              >
                Start Manual Setup <ArrowRight size={16} />
              </span>
            </button>

            <button
              type="button"
              className="creation-choice-card recommended"
              onClick={() => setCreationMode("prompt")}
              style={{ textAlign: "left", position: "relative", display: "flex", flexDirection: "column", gap: 14, minHeight: 300, padding: 26, border: "1.5px solid #a78bfa", borderRadius: 18, background: "linear-gradient(145deg, #fff 55%, #f8f4ff 100%)", cursor: "pointer", boxShadow: "0 8px 28px rgba(124,58,237,.08)", transition: "transform .2s ease, border-color .2s ease" }}
            >
              <span className="choice-recommended" style={{ position: "absolute", top: 18, right: 18, padding: "6px 10px", borderRadius: 20, background: "#efe7ff", color: "#7c3aed", fontSize: 13, fontWeight: 700 }}>AI POWERED</span>
              <span className="choice-card-icon" style={{ display: "inline-flex", width: 52, height: 52, alignItems: "center", justifyContent: "center", borderRadius: 15, background: "#efe7ff", color: "#7c3aed" }}>
                <Sparkles size={25} />
              </span>
              <span style={{ fontSize: 13, fontWeight: 700, letterSpacing: ".09em", color: "#7c3aed" }}>QUICK START</span>
              <b style={{ fontSize: 21 }}>AI-Assisted Setup</b>
              <small style={{ fontSize: 15, lineHeight: 1.7, color: "var(--muted, #777)" }}>
                Describe your application in plain language. AI will analyze your requirements and suggest project details, features and a compatible technology stack.
              </small>
              <span style={{ display: "grid", gap: 8, marginTop: 2, fontSize: 14.5, color: "var(--text, #333)" }}>
                <span><CheckCircle2 size={14} style={{ verticalAlign: "-2px", color: "#16a34a", marginRight: 7 }} />Turn an idea into project requirements</span>
                <span><CheckCircle2 size={14} style={{ verticalAlign: "-2px", color: "#16a34a", marginRight: 7 }} />Get framework and architecture suggestions</span>
                <span><CheckCircle2 size={14} style={{ verticalAlign: "-2px", color: "#16a34a", marginRight: 7 }} />Review and edit AI recommendations</span>
              </span>
              <span className="choice-action primary" style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 8, marginTop: "auto", padding: "13px 16px", borderRadius: 10, background: "#7c3aed", color: "#fff", fontWeight: 700 }}>
                Start with AI <Sparkles size={15} />
              </span>
            </button>
          </div>
          <p style={{ textAlign: "center", margin: "24px 0 0", color: "var(--muted, #777)", fontSize: 14 }}>
            Both methods lead to the same project generation workflow.
          </p>
        </section>
      )}

      {!creationMode && (
        <StartOptions onTemplate={applyTemplate} />
      )}

      {creationMode === "prompt" && !promptAnalyzed && (
        <section className="panel prompt-entry-panel">
          <div className="section-title">
            <div>
              <h3>
                <Sparkles size={17} /> Describe Your Project with a Prompt
              </h3>

              <p>
                Tell the AI what you want to build. Be as detailed as possible.
              </p>
            </div>

            <span className="step-count">AI PROJECT PLANNING</span>
          </div>

          <div className="prompt-entry-grid">
            <div>
              <label htmlFor="project-prompt">Project Prompt</label>

              
<div className="prompt-editor">
  <div className="prompt-editor-heading">
    <span>Describe your application</span>
    <span className="prompt-ai-label">
      <Sparkles size={13} /> AI Powered
    </span>
  </div>

  <textarea
    id="project-prompt"
    className="project-prompt-input"
    rows={8}
    maxLength={4000}
    value={prompt}
    onChange={event => setPrompt(event.target.value)}
    placeholder={`I want to build a Student Management System.

The application should allow:
• Students to register and log in
• Admins to manage student records
• Students to view their profiles and marks
• Teachers to manage attendance

Preferred technologies:
React, Spring Boot and MySQL.

Generate a complete project with authentication,
dashboard, database integration and CRUD operations.`}
  />

  <div className="prompt-editor-footer">
    <span>Describe features, users and preferred technologies.</span>
    <span>{prompt.length}/4000</span>
  </div>
</div>


              <div className="prompt-input-footer">
                <small>
                  Be specific about the goal, users, features and preferred
                  technologies.
                </small>

                <span>{prompt.length}/4000</span>
              </div>

              <div className="prompt-examples">
                <b>Try an example</b>

                {[
                  "Student Management System",
                  "E-commerce Application",
                  "Task Management App"
                ].map(example => (
                  <button
                    type="button"
                    key={example}
                    onClick={() =>
                      setPrompt(
                        `Create a ${example} using React, Spring Boot and MySQL. Include user authentication, dashboard, role-based access and complete CRUD operations.`
                      )
                    }
                  >
                    {example}
                  </button>
                ))}
              </div>
            </div>

            <aside className="prompt-tips-card">
              <b>
                <Sparkles size={15} /> Prompt Tips
              </b>

              <ul>
                <li>Mention the project goal</li>
                <li>List the key features</li>
                <li>Specify preferred technologies</li>
                <li>Mention user roles, such as Admin and Student</li>
              </ul>

              <p>
                AI will analyze your prompt and suggest project details. You
                can edit everything before generation.
              </p>
            </aside>
          </div>

          <div className="wizard-footer">
            <button
              type="button"
              className="button secondary"
              onClick={() => setCreationMode(null)}
            >
              <ArrowLeft size={14} /> Back
            </button>

            <button
              type="button"
              className="button primary"
              disabled={
                promptAnalyzing || prompt.trim().length < 20
              }
              onClick={analyzeProjectPrompt}
            >
              {promptAnalyzing
                ? "Analyzing Prompt…"
                : "Analyze with AI"}

              {promptAnalyzing
                ? <LoaderCircle size={14} className="spin" />
                : <ArrowRight size={14} />}
            </button>
          </div>
        </section>
      )}

      {creationMode &&
        (creationMode === "manual" || promptAnalyzed) && (
          <>
            {promptAnalyzed && (
              <div className="prompt-analysis-banner">
                <Sparkles size={16} />

                <span>
                  <b>AI analysis complete.</b> Review the suggested details
                  and make changes before continuing.
                </span>

                <button
                  type="button"
                  onClick={() => {
                    setPromptAnalyzed(false);
                    setCreationMode("prompt");
                  }}
                >
                  Edit Prompt
                </button>
              </div>
            )}

            <div className="wizard-stepper">
              {steps.map((s, i) => (
                <div
                  key={s}
                  className={`wizard-step ${
                    i === step ? "current" : i < step ? "done" : ""
                  }`}
                >
                  <i>
                    {i < step ? <Check size={14} /> : i + 1}
                  </i>

                  <span>{s}</span>
                </div>
              ))}
            </div>

            <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: 10 }}>
              <button
                type="button"
                className="button secondary"
                onClick={() => setAssistantVisible(value => !value)}
                aria-expanded={assistantVisible}
                aria-controls="manual-configuration-assistant"
              >
                <Sparkles size={14} />
                {assistantVisible ? "Hide Assistant" : "Show Assistant"}
              </button>
            </div>

            <div
              className="wizard-layout"
              style={{ gridTemplateColumns: assistantVisible ? undefined : "minmax(0, 1fr)" }}
            >
              <section className="panel wizard-main">

                {step === 0 && (
                  <>
                    <div className="section-title">
                      <div>
                        <h3>Project Details</h3>
                        <p>
                          Tell us about the application you want to build.
                        </p>
                      </div>

                      <span className="step-count">STEP 01 / 05</span>
                    </div>

                    <label>
                      Project Name

                      <input
                        value={name}
                        onChange={e => setName(e.target.value)}
                        placeholder="e.g. Student Management System"
                        required
                      />
                    </label>

                    <label>
                      Project Description

                      <textarea
                        rows="4"
                        value={description}
                        onChange={e => setDescription(e.target.value)}
                        placeholder="Describe what your application should do…"
                      />
                    </label>

                    <label>Key Features</label>

                    <div className="feature-chip-list">
                      {features.map((f, i) => (
                        <span key={`${f}-${i}`}>
                          {f}

                          <button
                            type="button"
                            onClick={() =>
                              setFeatures(v =>
                                v.filter((_, index) => index !== i)
                              )
                            }
                          >
                            <X size={12} />
                          </button>
                        </span>
                      ))}
                    </div>

                    <div className="add-feature">
                      <input
                        value={feature}
                        onChange={e => setFeature(e.target.value)}
                        placeholder="Add a feature…"
                      />

                      <button
                        type="button"
                        className="button secondary"
                        onClick={() => {
                          if (
                            feature.trim() &&
                            !features.some(
                              item =>
                                item.toLowerCase() ===
                                feature.trim().toLowerCase()
                            )
                          ) {
                            setFeatures(v => [...v, feature.trim()]);
                            setFeature("");
                          }
                        }}
                      >
                        <Plus size={14} /> Add
                      </button>
                    </div>

                    <label>Project Type</label>

                    <div className="type-cards">
                      {types.map(([t, Icon, d]) => (
                        <button
                          type="button"
                          key={t}
                          className={
                            type === t ? "type-card selected" : "type-card"
                          }
                          onClick={() => setType(t)}
                        >
                          <Icon />
                          <b>{t}</b>
                          <small>{d}</small>
                        </button>
                      ))}
                    </div>

                    <label>Architecture Style</label>

                    <div className="radio-cards">
                      {["Monolithic", "Microservices"].map(t => (
                        <button
                          type="button"
                          key={t}
                          className={architecture === t ? "selected" : ""}
                          onClick={() => setArchitecture(t)}
                        >
                          <i>
                            {architecture === t && <Check size={12} />}
                          </i>

                          <span>
                            <b>{t}</b>

                            <small>
                              {t === "Monolithic"
                                ? "Single integrated application"
                                : "Independent services"}
                            </small>
                          </span>
                        </button>
                      ))}
                    </div>
                  </>
                )}

                {step === 1 && (
                  <>
                    <div className="section-title">
                      <div>
                        <h3>Configuration</h3>
                        <p>
                          Select your technology stack and project settings.
                        </p>
                      </div>

                      <span className="step-count">STEP 02 / 05</span>
                    </div>

                    <label>Frontend Configuration</label>

                    <div className="stack-grid">
                      {["React", "HTML / CSS"].map(t => (
                        <button
                          type="button"
                          key={t}
                          className={
                            stack.includes(t)
                              ? "stack-option selected"
                              : "stack-option"
                          }
                          onClick={() => toggle(t)}
                        >
                          <Code2 />
                          <b>{t}</b>
                          <span>
                            {stack.includes(t) ? "Selected" : "Select"}
                          </span>
                        </button>
                      ))}
                    </div>

                    <label>Backend Configuration</label>

                    <div className="stack-grid">
                      {[
                        "Spring Boot",
                        "Node.js",
                        "Express",
                        "Java",
                        "Python",
                        "Django",
                        "Flask"
                      ].map(t => (
                        <button
                          type="button"
                          key={t}
                          className={
                            stack.includes(t)
                              ? "stack-option selected"
                              : "stack-option"
                          }
                          onClick={() => toggle(t)}
                        >
                          <Server />
                          <b>{t}</b>
                          <span>
                            {stack.includes(t) ? "Selected" : "Select"}
                          </span>
                        </button>
                      ))}
                    </div>

                    <label>Database Configuration</label>

                    <div className="stack-grid">
                      {["MySQL", "MongoDB"].map(t => (
                        <button
                          type="button"
                          key={t}
                          className={
                            stack.includes(t)
                              ? "stack-option selected"
                              : "stack-option"
                          }
                          onClick={() => toggle(t)}
                        >
                          <Code2 />
                          <b>{t}</b>
                          <span>
                            {stack.includes(t) ? "Selected" : "Select"}
                          </span>
                        </button>
                      ))}
                    </div>
                  </>
                )}

                {step === 2 && (
                  <>
                    <div className="section-title">
                      <div>
                        <h3>Review & Generate</h3>
                        <p>
                          Review your project details before generating code.
                        </p>
                      </div>

                      <span className="step-count">STEP 03 / 05</span>
                    </div>

                    <div className="review-card">
                      <small>PROJECT NAME</small>
                      <h2>{name || "Untitled Project"}</h2>
                      <p>{description || "No description provided."}</p>

                      <div className="review-line">
                        <span>Project type</span>
                        <b>{type}</b>
                      </div>

                      <div className="review-line">
                        <span>Architecture</span>
                        <b>{architecture}</b>
                      </div>

                      <div className="review-line">
                        <span>Technology stack</span>
                        <b>{stack.join(" · ") || "Not selected"}</b>
                      </div>

                      <div className="review-line">
                        <span>Key features</span>
                        <b>{features.join(", ") || "None"}</b>
                      </div>
                    </div>

                    <div className="generate-note">
                      <Sparkles />

                      <span>
                        <b>AI is ready to generate your project</b>

                        <small>
                          Starter code, project structure and configuration
                          will be prepared.
                        </small>
                      </span>
                    </div>
                  </>
                )}

                {step === 3 && (
                  <>
                    <div className="section-title">
                      <div>
                        <h3>Debugging & Validation</h3>
                        <p>
                          Review pre-generation checks and project readiness.
                        </p>
                      </div>

                      <span className="step-count">STEP 04 / 05</span>
                    </div>

                    <div className="validation-list">
                      {[
                        "Project details validated",
                        "Technology stack selected",
                        "Architecture configured",
                        "Project structure ready"
                      ].map(t => (
                        <div key={t}>
                          <CheckCircle2 />

                          <span>
                            <b>{t}</b>
                            <small>Passed · No issues found</small>
                          </span>

                          <label>Passed</label>
                        </div>
                      ))}
                    </div>

                    <div className="generate-note">
                      <Sparkles />

                      <span>
                        <b>Ready for generation</b>

                        <small>
                          Click Generate Project to create your workspace.
                        </small>
                      </span>
                    </div>
                  </>
                )}

                {step === 4 && !generationComplete && (
                  <div className="generation-progress-screen">
                    <div className="section-title">
                      <div><h3>{generationError ? "Generation failed" : "Generating your project"}</h3><p>{name} · AI is preparing your application workspace.</p></div>
                      <span className="step-count">STEP 05 / 05</span>
                    </div>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "end", margin: "28px 0 10px" }}>
                      <b>Overall progress</b><strong style={{ color: generationError ? "#dc2626" : "#16a34a", fontSize: 28 }}>{generationProgress.progress || 0}%</strong>
                    </div>
                    <div style={{ height: 10, background: "var(--surface, #eeeef4)", borderRadius: 20, overflow: "hidden" }}>
                      <div style={{ height: "100%", width: `${generationProgress.progress || 0}%`, background: generationError ? "#dc2626" : "#16a34a", borderRadius: 20, transition: "width .35s ease" }} />
                    </div>
                    <div className="success-stats" style={{ marginTop: 24 }}>
                      <span><b>{generationProgress.filesGenerated || 0}</b><small>Files generated / saved</small></span>
                      <span><b>{generationProgress.totalFiles || "—"}</b><small>Total planned files</small></span>
                      <span><b>{generationError ? "Failed" : "Working"}</b><small>Generation status</small></span>
                    </div>
                    {generationError && <div className="generate-note" style={{ borderColor: "#fecaca", background: "#fff5f5" }}><AlertTriangle color="#dc2626"/><span><b>Generation could not be completed</b><small>{generationError}</small></span></div>}
                    {!generationError && <p style={{ color: "var(--muted, #777)", fontSize: 14, marginTop: 20 }}>Please keep this page open while generation is running. Progress is updated by the backend.</p>}
                    {generationError && <div className="success-actions"><button className="button secondary" onClick={() => navigate("/projects")}>My Projects</button><button className="button primary" disabled={loading} onClick={() => runGeneration(createdId)}>{loading ? "Retrying…" : "Retry Generation"} <ArrowRight size={14}/></button></div>}
                  </div>
                )}

                {step === 4 && generationComplete && (
                  <div className="success-screen">
                    <div className="success-icon">
                      <Check size={40} />
                    </div>

                    <h2>Project Created Successfully!</h2>

                    <p>
                      Your project <b>{name}</b> has been generated. Open the
                      workspace to review its files.
                    </p>

                    <div className="success-stats">
                      <span>
                        <b>{stack.length}</b>
                        <small>Technologies</small>
                      </span>

                      <span>
                        <b>{features.length}</b>
                        <small>Features</small>
                      </span>

                      <span>
                        <b>Ready</b>
                        <small>Project Status</small>
                      </span>
                    </div>

                    <div className="success-actions">
                      <Link className="button secondary" to="/projects">
                        My Projects
                      </Link>

                      <button
                        className="button primary"
                        onClick={() =>
                          navigate(`/projects/${createdId}/workspace`)
                        }
                      >
                        Open Workspace <ArrowRight size={15} />
                      </button>
                    </div>
                  </div>
                )}

                {step !== 4 && <div className="wizard-footer">
                  {step > 0 && step < 4 && (
                    <button
                      className="button secondary"
                      onClick={() => setStep(step - 1)}
                    >
                      <ArrowLeft size={14} /> Back
                    </button>
                  )}

                  {step === 0 && (
                    <span className="hint">* Required fields</span>
                  )}

                  {step < 4 && (
                    <button
                      className="button primary"
                      disabled={
                        loading ||
                        (step === 0 && !name.trim()) ||
                        (step === 3 && loading)
                      }
                      onClick={() =>
                        step === 2
                          ? setStep(3)
                          : step === 3
                            ? create()
                            : setStep(step + 1)
                      }
                    >
                      {loading
                        ? "Creating Project…"
                        : step === 2
                          ? "Continue to Debugging"
                          : step === 3
                            ? "Generate Project"
                            : "Continue"}

                      {loading
                        ? <LoaderCircle size={14} />
                        : <ArrowRight size={14} />}
                    </button>
                  )}

                  {step === 4 && generationComplete && (
                    <button
                      className="button primary"
                      onClick={() => navigate("/projects")}
                    >
                      Go to My Projects <ArrowRight size={14} />
                    </button>
                  )}
                </div>}
              </section>

              {assistantVisible && <aside
                id="manual-configuration-assistant"
                className="panel ai-assistant"
                style={{
                  alignSelf: "start",
                  position: "sticky",
                  top: 18,
                  padding: 20,
                  border: "1px solid #e9e2fb",
                  borderRadius: 18,
                  background: "linear-gradient(180deg, #ffffff 0%, #fcfaff 100%)",
                  boxShadow: "0 10px 30px rgba(75, 45, 130, 0.06)"
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 12, paddingBottom: 16, borderBottom: "1px solid #eee9f7" }}>
                  <div style={{ width: 42, height: 42, borderRadius: 13, display: "grid", placeItems: "center", color: "#7c3aed", background: "#f1eafe" }}>
                    <Sparkles size={21} />
                  </div>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <b style={{ display: "block", color: "#29233b", fontSize: 16 }}>Configuration Copilot</b>
                    <small style={{ display: "block", color: "#8a8298", marginTop: 3 }}>AI help for your manual setup</small>
                  </div>
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "5px 9px", borderRadius: 20, background: assistantLoading ? "#fff7e6" : "#eafaf1", color: assistantLoading ? "#a16207" : "#16834a", fontSize: 13, fontWeight: 700 }}>
                    <span style={{ width: 6, height: 6, borderRadius: "50%", background: "currentColor" }} />
                    {assistantLoading ? "Working" : "Ready"}
                  </span>
                </div>

                <div style={{ padding: "15px 0 12px" }}>
                  <div style={{ fontSize: 14.5, fontWeight: 700, color: "#393149", marginBottom: 5 }}>What are you building?</div>
                  <p style={{ fontSize: 14, lineHeight: 1.6, color: "#81798e", margin: 0 }}>
                    Ask for feature ideas, a suitable tech stack, architecture guidance, or help improving your project description. I’ll use your current form details as context.
                  </p>
                </div>

                <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 12 }}>
                  <span style={{ fontSize: 13, color: "#6d5a91", background: "#f4efff", border: "1px solid #e9defd", borderRadius: 20, padding: "5px 8px" }}>{type}</span>
                  <span style={{ fontSize: 13, color: "#6d5a91", background: "#f4efff", border: "1px solid #e9defd", borderRadius: 20, padding: "5px 8px" }}>{architecture}</span>
                  <span style={{ fontSize: 13, color: "#6d5a91", background: "#f4efff", border: "1px solid #e9defd", borderRadius: 20, padding: "5px 8px" }}>{stack.length} technologies</span>
                </div>

                <div
                  className="assistant-chat-messages"
                  style={{ display: "flex", flexDirection: "column", gap: 10, minHeight: 150, maxHeight: 300, overflowY: "auto", padding: 12, borderRadius: 13, background: "#f8f6fc", border: "1px solid #eee9f7" }}
                >
                  {assistantMessages.map((item, index) => (
                    <div key={`${item.role}-${index}`} style={{ display: "flex", flexDirection: "column", alignItems: item.role === "user" ? "flex-end" : "flex-start", gap: 4 }}>
                      <small style={{ color: "#9a92a7", fontSize: 13, fontWeight: 600, padding: "0 4px" }}>{item.role === "user" ? "YOU" : "COPILOT"}</small>
                      <div
                        style={{
                          whiteSpace: "pre-wrap",
                          maxWidth: "94%",
                          padding: "10px 12px",
                          borderRadius: item.role === "user" ? "13px 13px 4px 13px" : "4px 13px 13px 13px",
                          background: item.role === "user" ? "#7138d8" : "#ffffff",
                          color: item.role === "user" ? "#ffffff" : "#514960",
                          border: item.role === "user" ? "1px solid #7138d8" : "1px solid #eee9f5",
                          fontSize: 14,
                          lineHeight: 1.55,
                          boxShadow: "0 2px 7px rgba(40, 20, 70, 0.03)"
                        }}
                      >
                        {item.text}
                      </div>
                    </div>
                  ))}
                  {assistantLoading && (
                    <div style={{ display: "flex", alignItems: "center", gap: 8, color: "#786b91", fontSize: 14, padding: 8 }}>
                      <LoaderCircle size={14} className="spin" /> Thinking through your configuration…
                    </div>
                  )}
                </div>

                {assistantSuggestion && (
                  <div style={{ marginTop: 12, padding: 12, borderRadius: 12, background: "#f1fbf5", border: "1px solid #ccebd8" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 7, color: "#187447", fontSize: 14, fontWeight: 700, marginBottom: 8 }}>
                      <CheckCircle2 size={15} /> Suggestions are ready
                    </div>
                    <p style={{ fontSize: 13, color: "#5e7668", margin: "0 0 10px", lineHeight: 1.5 }}>Review the AI recommendations, then apply them to your project form.</p>
                    <button type="button" className="button primary" style={{ width: "100%", justifyContent: "center" }} onClick={applyAssistantSuggestion}>
                      Apply Suggestions <Check size={14} />
                    </button>
                  </div>
                )}

                <div style={{ marginTop: 14 }}>
                  <div style={{ fontSize: 13, fontWeight: 700, color: "#81778f", marginBottom: 8 }}>QUICK HELP</div>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 7 }}>
                    {[
                      "Suggest useful features",
                      "Recommend a technology stack",
                      "Improve my project description",
                      "Which architecture should I use?"
                    ].map(item => (
                      <button
                        type="button"
                        key={item}
                        disabled={assistantLoading}
                        onClick={() => sendAssistantMessage(item)}
                        style={{ minHeight: 42, textAlign: "left", padding: "8px 9px", borderRadius: 10, border: "1px solid #e8e1f2", background: "#ffffff", color: "#6842a4", fontSize: 13, lineHeight: 1.35, cursor: assistantLoading ? "not-allowed" : "pointer" }}
                      >
                        {item}
                      </button>
                    ))}
                  </div>
                </div>

                <form
                  onSubmit={event => { event.preventDefault(); sendAssistantMessage(); }}
                  style={{ display: "flex", gap: 7, alignItems: "center", marginTop: 13, padding: 5, border: "1px solid #ded4ef", borderRadius: 12, background: "#ffffff", boxShadow: "0 3px 12px rgba(75, 45, 130, 0.05)" }}
                >
                  <input
                    aria-label="Ask the AI project assistant"
                    value={assistantInput}
                    onChange={event => setAssistantInput(event.target.value)}
                    placeholder="Ask about your project…"
                    maxLength={1000}
                    disabled={assistantLoading}
                    style={{ minWidth: 0, flex: 1, border: 0, outline: "none", boxShadow: "none", padding: "9px 7px", fontSize: 14, background: "transparent" }}
                  />
                  <button
                    type="submit"
                    disabled={assistantLoading || !assistantInput.trim()}
                    aria-label="Send message"
                    title="Send message"
                    style={{ width: 35, height: 35, flexShrink: 0, display: "grid", placeItems: "center", border: 0, borderRadius: 9, color: "#ffffff", background: assistantLoading || !assistantInput.trim() ? "#c7b6e8" : "#7739dc", cursor: assistantLoading || !assistantInput.trim() ? "not-allowed" : "pointer" }}
                  >
                    {assistantLoading ? <LoaderCircle size={15} className="spin" /> : <ArrowRight size={16} />}
                  </button>
                </form>

                <div style={{ display: "flex", alignItems: "flex-start", gap: 7, marginTop: 11, color: "#9288a2", fontSize: 13, lineHeight: 1.45 }}>
                  <Sparkles size={13} style={{ flexShrink: 0, color: "#9364d9" }} />
                  Suggestions won’t change your form until you select Apply Suggestions.
                </div>
              </aside>}
            </div>
          </>
        )}

    </>
  );
}
