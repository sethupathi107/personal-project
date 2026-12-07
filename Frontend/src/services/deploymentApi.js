import { api } from "./api";

const data = response => response.data?.data ?? response.data;

// Saved Vercel + Render deployment history (backend: /api/v1/deployments).
export const deploymentApi = {
  list: params => api.get("/v1/deployments", { params }).then(data),
  sync: projectId => api.post("/v1/deployments/sync", null, { params: { projectId }, timeout: 180000 }).then(data),
  get: id => api.get(`/v1/deployments/${id}`).then(data),
  logs: id => api.get(`/v1/deployments/${id}/logs`).then(data)
};

// Render backend services linked to projects (backend: /api/v1/render, /api/v1/projects/{id}/render).
export const renderApi = {
  services: () => api.get("/v1/render/services").then(data),
  project: projectId => api.get(`/v1/projects/${projectId}/render`).then(data),
  link: (projectId, serviceId) => api.put(`/v1/projects/${projectId}/render`, { serviceId }).then(data),
  unlink: projectId => api.delete(`/v1/projects/${projectId}/render`).then(data),
  deploys: projectId => api.get(`/v1/projects/${projectId}/render/deploys`).then(data),
  deploy: (projectId, clearCache = false) => api.post(`/v1/projects/${projectId}/render/deploys`, { clearCache }).then(data),
  logs: projectId => api.get(`/v1/projects/${projectId}/render/logs`).then(data),
  deployLogs: (projectId, deployId) => api.get(`/v1/projects/${projectId}/render/deploys/${deployId}/logs`).then(data),
  envVars: projectId => api.get(`/v1/projects/${projectId}/render/env-vars`).then(data),
  setEnvVar: (projectId, key, value) => api.put(`/v1/projects/${projectId}/render/env-vars/${encodeURIComponent(key)}`, { value }).then(data),
  deleteEnvVar: (projectId, key) => api.delete(`/v1/projects/${projectId}/render/env-vars/${encodeURIComponent(key)}`).then(data)
};
