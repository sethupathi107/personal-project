import { api } from "./api";

const data = response => response.data?.data ?? response.data;

// Template library (built-in templates + templates saved by the user).
export const templateApi = {
  list: () => api.get("/v1/templates").then(data),
  get: id => api.get(`/v1/templates/${id}`).then(data),
  file: (id, fileId) => api.get(`/v1/templates/${id}/files/${fileId}`).then(data),
  saveFromProject: value => api.post("/v1/templates", value).then(data),
  use: (id, name) => api.post(`/v1/templates/${id}/use`, { name }).then(data),
  remove: id => api.delete(`/v1/templates/${id}`).then(data)
};

const TYPE_LABELS = { FULLSTACK: "Web Application", MOBILE: "Mobile Application", BACKEND: "API / Backend" };

export const templateStack = template =>
  [template.frontendFramework, template.backendFramework, template.databaseType].filter(Boolean);

export const templateFeatures = template =>
  String(template.features || "").split("\n").map(item => item.trim()).filter(Boolean);

// Shape expected by Create Project's template prefill (same as StartOptions TEMPLATES).
export const toCreateProjectPrefill = template => ({
  name: template.name,
  description: template.description || "",
  features: templateFeatures(template),
  type: TYPE_LABELS[template.projectType] || "Web Application",
  architecture: template.architecture === "MICROSERVICES" ? "Microservices" : "Monolithic",
  stack: templateStack(template)
});
