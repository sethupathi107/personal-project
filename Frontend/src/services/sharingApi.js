import { api } from "./api";

const data = response => response.data;

// Shared Projects page and global search (both scoped to projects the caller can read).
export const sharingApi = {
  shared: () => api.get("/v1/projects/shared").then(data),
  searchFiles: q => api.get("/v1/search", { params: { q } }).then(data)
};
