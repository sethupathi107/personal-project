
import axios from "axios";

export const api = axios.create({
  baseURL:
    import.meta.env.VITE_API_BASE_URL ||
    "http://localhost:1234/api",
  timeout: 120000
});

// Attach JWT token to every request
api.interceptors.request.use((config) => {
  const token = localStorage.getItem("ca_token");

  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }

  return config;
});

// AI limit errors the user can fix by supplying a value (key / token budget).
export const AI_LIMIT_CODES = ["ERR_AI_QUOTA", "ERR_AI_KEY", "ERR_AI_TOKEN_LIMIT"];

// Set by AppProvider: (code, message) => Promise that resolves once the user
// saved a new value (request is retried) or rejects when they skip.
let aiLimitHandler = null;
export const setAiLimitHandler = handler => { aiLimitHandler = handler; };

// Handle unauthorized responses
api.interceptors.response.use(
  response => response,
  error => {
    const code = error.response?.data?.errorCode;

    if (aiLimitHandler && AI_LIMIT_CODES.includes(code) && error.config) {
      return aiLimitHandler(code, error.response.data.message)
        .then(() => api(error.config))
        .catch(skipReason => Promise.reject(skipReason === "skipped" ? error : skipReason));
    }

    const isAuthCall = error.config?.url?.startsWith("/auth/");

    if (error.response?.status === 401 && !isAuthCall) {
      localStorage.removeItem("ca_token");
      localStorage.removeItem("ca_user");

      if (!window.location.pathname.startsWith("/login")) {
        window.location.assign("/login");
      }
    }

    return Promise.reject(error);
  }
);

const data = response => response.data;

// Authentication APIs
export const authApi = {
  login: value =>
    api.post("/auth/login", value).then(data),

  register: value =>
    api.post("/auth/register", value).then(data),

  verifyEmail: token =>
    api.post("/auth/verify-email", { token }).then(data),

  resendVerification: email =>
    api.post("/auth/resend-verification", { email }).then(data),

  forgotPassword: email =>
    api.post("/auth/forgot-password", { email }).then(data),

  resetPassword: (token, newPassword) =>
    api.post("/auth/reset-password", { token, newPassword }).then(data),

  loginTwoFactor: (challengeToken, code) =>
    api.post("/auth/login/2fa", { challengeToken, code }).then(data),

  oauthProviders: () =>
    api.get("/auth/oauth/providers").then(data),

  // Full-page navigation target (the backend redirects to the provider).
  oauthStartUrl: provider =>
    `${api.defaults.baseURL}/auth/oauth/${provider}/start`
};

// Help center AI assistant (no project context). Conversations are saved per user.
export const helpApi = {
  chat: value =>
    api.post("/v1/help/assistant", value, { timeout: 600000 }).then(data),

  conversations: () =>
    api.get("/v1/help/conversations").then(data),

  messages: id =>
    api.get(`/v1/help/conversations/${id}/messages`).then(data),

  deleteConversation: id =>
    api.delete(`/v1/help/conversations/${id}`).then(data)
};

// Project APIs
export const projectApi = {
  list: () =>
    api.get("/v1/projects").then(data),

  get: id =>
    api.get(`/v1/projects/${id}`).then(data),

  create: value =>
    api.post("/v1/projects", value).then(data),

  analyzePrompt: value =>
    api.post("/v1/projects/analyze-prompt", value, { timeout: 600000 }).then(data),

  update: (id, value) =>
    api.put(`/v1/projects/${id}`, value).then(data),

  // Duplicate an existing project
  duplicate: id =>
    api.post(`/v1/projects/${id}/duplicate`).then(data),

  remove: id =>
    api.delete(`/v1/projects/${id}`).then(data),

  saveConfig: (id, value) =>
    api.post(`/v1/projects/${id}/config`, value).then(data),

  getConfig: id =>
    api.get(`/v1/projects/${id}/config`).then(data),

  // Code generation can require several sequential Gemini requests.
  // Give this endpoint a longer timeout without slowing down other APIs.
  generate: id =>
    api.post(`/v1/projects/${id}/generate`, {}, { timeout: 900000 }).then(data),

  generationProgress: id =>
    api.get(`/v1/projects/${id}/generation-progress`).then(data),

  listFiles: id =>
    api.get(`/v1/projects/${id}/files`).then(data),

  getFile: (id, fileId) =>
    api.get(`/v1/projects/${id}/files/${fileId}`).then(data),

  saveFile: (id, fileId, value) =>
    api.put(`/v1/projects/${id}/files/${fileId}`, value).then(data),

  createFile: (id, value) =>
    api.post(`/v1/projects/${id}/files`, value).then(data),

  deleteFile: (id, fileId) =>
    api.delete(`/v1/projects/${id}/files/${fileId}`).then(data),

  fileVersions: (id, fileId) =>
    api.get(`/v1/projects/${id}/files/${fileId}/versions`).then(data),

  fileVersion: (id, fileId, versionId) =>
    api.get(`/v1/projects/${id}/files/${fileId}/versions/${versionId}`).then(data),

  restoreFileVersion: (id, fileId, versionId) =>
    api.post(`/v1/projects/${id}/files/${fileId}/versions/${versionId}/restore`).then(data),

  importGitHub: value =>
    api.post("/v1/projects/import/github", value, { timeout: 300000 }).then(data),

  members: id =>
    api.get(`/v1/projects/${id}/members`).then(data),

  inviteMember: (id, value) =>
    api.post(`/v1/projects/${id}/members`, value).then(data),

  changeMemberRole: (id, userId, role) =>
    api.put(`/v1/projects/${id}/members/${userId}`, { role }).then(data),

  removeMember: (id, userId) =>
    api.delete(`/v1/projects/${id}/members/${userId}`).then(data),

  debugFix: (id, value) =>
    api.post(`/v1/projects/${id}/debug/fix`, value).then(data),

  // Workspace AI assistant. Returns { reply, edits[] }; nothing is saved
  // until an edit is applied through saveFile / createFile.
  assistantChat: (id, value) =>
    api.post(`/v1/projects/${id}/assistant/chat`, value, { timeout: 600000 }).then(data),

  downloadZip: id =>
    api.get(`/v1/projects/${id}/download`, {
      responseType: "blob"
    })
};

// GitHub and Vercel integration APIs
export const integrationApi = {
  githubPush: (projectId, value = {}) =>
    api.post(
      `/v1/projects/${projectId}/github/push`,
      value
    ).then(data),

  deploy: (projectId, value) =>
    api.post(
      `/v1/projects/${projectId}/vercel/deploy`,
      value
    ).then(data),

  deploymentStatus: (projectId, value) =>
    api.post(
      `/v1/projects/${projectId}/vercel/status`,
      value
    ).then(data),

  githubCommits: projectId =>
    api.get(`/v1/projects/${projectId}/github/commits`).then(data),

  githubBranches: projectId =>
    api.get(`/v1/projects/${projectId}/github/branches`).then(data),

  githubCreateBranch: (projectId, value) =>
    api.post(
      `/v1/projects/${projectId}/github/branches`,
      value
    ).then(data),

  vercelDeployments: projectId =>
    api.get(`/v1/projects/${projectId}/vercel/deployments`).then(data),

  vercelLogs: (projectId, deploymentId) =>
    api.get(`/v1/projects/${projectId}/vercel/deployments/${deploymentId}/logs`).then(data),

  githubSetDefaultBranch: (projectId, value) =>
    api.put(
      `/v1/projects/${projectId}/github/branches/default`,
      value
    ).then(data)
};

// User profile APIs
export const profileApi = {
  get: () =>
    api.get("/v1/me/profile").then(data),

  update: value =>
    api.put("/v1/me/profile", value).then(data),

  changePassword: value =>
    api.put("/v1/me/password", value).then(data),

  aiUsage: () =>
    api.get("/v1/me/ai-usage").then(data),

  setupTwoFactor: () =>
    api.post("/v1/me/2fa/setup").then(data),

  enableTwoFactor: code =>
    api.post("/v1/me/2fa/enable", { code }).then(data),

  disableTwoFactor: value =>
    api.post("/v1/me/2fa/disable", value).then(data)
};

// Integration credentials APIs
export const credentialApi = {
  save: value =>
    api.post("/v1/me/credentials", value).then(data),

  status: () =>
    api.get("/v1/me/credentials/status").then(data)
};

// Notification APIs
export const notificationApi = {
  list: () =>
    api.get("/v1/notifications").then(data),

  markRead: id =>
    api.put(`/v1/notifications/${id}/read`).then(data),

  markAllRead: () =>
    api.put("/v1/notifications/read-all").then(data)
};
