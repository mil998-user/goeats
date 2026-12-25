import React, { createContext, useContext, useEffect, useState } from "react";
import { io, Socket } from "socket.io-client";
import { useAuth } from "./AuthContext";
import { IS_APP } from "../platform/app";
import { freshToken } from "../platform/session";
import { getBaseApiUrl } from "../utils/api";

interface SocketContextType {
  socket: Socket | null;
  isConnected: boolean;
  // There was a live connection and it was lost, or the device has no internet
  lostConnection: boolean;
}

const SocketContext = createContext<SocketContextType | undefined>(undefined);

export const SocketProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, isAuthenticated } = useAuth();
  const [socket, setSocket] = useState<Socket | null>(null);
  const [isConnected, setIsConnected] = useState(false);
  const [wasConnected, setWasConnected] = useState(false);
  const [online, setOnline] = useState(() => navigator.onLine);

  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);

  const restaurantId = user?.restaurantId ?? undefined; // An owner follows the place they are working in
  useEffect(() => {
    // Without an account the server only lets it follow what is public (menus, list, own table)
    const envSocketUrl = (import.meta as any).env?.VITE_SOCKET_URL;
    let socketUrl = typeof window !== "undefined" ? window.location.origin : "http://localhost:5000";
    if (IS_APP) {
      socketUrl = new URL(envSocketUrl || getBaseApiUrl()).origin;
    } else if (envSocketUrl && !envSocketUrl.includes("localhost") && !envSocketUrl.includes("127.0.0.1") && envSocketUrl.startsWith("http")) {
      socketUrl = envSocketUrl.replace(/\/$/, "");
    } else {
      // Publicado sin VITE_SOCKET_URL: el tiempo real va al mismo servidor que la API
      const envApiUrl = (import.meta as any).env?.VITE_API_URL;
      if (envApiUrl && envApiUrl.startsWith("http") && !envApiUrl.includes("localhost") && !envApiUrl.includes("127.0.0.1")) {
        socketUrl = new URL(envApiUrl).origin;
      }
    }
    const newSocket = io(socketUrl, {
      transports: ["websocket", "polling"],
      auth: (cb) => void (isAuthenticated ? freshToken() : Promise.resolve(null)).then((token) => cb(token ? { token, restaurantId } : {})),
      autoConnect: true,
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 1000,
    });

    let retry: number | undefined;
    const retryLater = () => {
      window.clearTimeout(retry);
      retry = window.setTimeout(() => newSocket.connect(), 20000);
    };

    newSocket.on("connect", () => {
      setIsConnected(true);
      setWasConnected(true);
    });

    newSocket.on("disconnect", (reason) => {
      setIsConnected(false);
      // Closed by the server (account or password changed): the screens ask again and learn why
      if (reason === "io server disconnect") retryLater();
    });
    // Refused by the server: the library doesn't try again on its own
    newSocket.on("connect_error", () => {
      if (!newSocket.active) retryLater();
    });

    setSocket(newSocket);

    return () => {
      window.clearTimeout(retry);
      setIsConnected(false);
      setWasConnected(false);
      newSocket.disconnect();
    };
  }, [isAuthenticated, user?.id, restaurantId]);

  return (
    <SocketContext.Provider value={{ socket, isConnected, lostConnection: !online || (wasConnected && !isConnected) }}>
      {children}
    </SocketContext.Provider>
  );
};

export const useSocket = () => {
  const context = useContext(SocketContext);
  if (context === undefined) {
    throw new Error("useSocket must be used within a SocketProvider");
  }
  return context;
};
