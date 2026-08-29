/**
 * Resilify AI — Socket.IO Client Service
 * Phase 2: Wired up to the live agent streaming pipeline.
 */
import { io } from "socket.io-client";

let socket = null;

export const getSocket = () => {
  if (!socket) {
    socket = io(process.env.NEXT_PUBLIC_SOCKET_URL || "http://localhost:5000", {
      autoConnect: false,
      transports: ["websocket"],
      // Extended timeout for CPU-bound local inference
      timeout: 90000,
    });
  }
  return socket;
};

export const connectSocket = () => {
  const s = getSocket();
  if (!s.connected) s.connect();
  return s;
};

export const disconnectSocket = () => {
  if (socket?.connected) {
    socket.disconnect();
  }
};

export const joinIncidentRoom = (incidentId) => {
  getSocket().emit("join:incident", incidentId);
};
