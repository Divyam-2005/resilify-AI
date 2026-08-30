/**
 * Resilify AI — API Service
 * Axios instance with auth token injection and base URL config.
 */
import axios from "axios";

const api = axios.create({
  baseURL: process.env.NEXT_PUBLIC_API_URL || "http://localhost:5000/api",
  timeout: 10000,
});

// ---- Request interceptor: auto-inject JWT ----
api.interceptors.request.use(
  (config) => {
    if (typeof window !== "undefined") {
      const token = localStorage.getItem("resilify_token");
      if (token) {
        config.headers.Authorization = `Bearer ${token}`;
      }
    }
    return config;
  },
  (error) => Promise.reject(error)
);

// ---- Response interceptor: handle 401 ----
api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401 && typeof window !== "undefined") {
      localStorage.removeItem("resilify_token");
      localStorage.removeItem("resilify_user");
      window.location.href = "/login";
    }
    return Promise.reject(error);
  }
);

// ---- Verify Incident Patch (Sandbox Runner) ----
export const verifyIncidentPatch = async (id, command = "npm test") => {
  const response = await api.post(`/incidents/${id}/verify`, { command });
  return response.data;
};

// ---- Fetch Telemetry & System Metrics ----
export const getSystemMetrics = async () => {
  const response = await api.get('/metrics');
  return response.data;
};

export default api;