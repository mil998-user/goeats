import React, { useEffect, useState } from "react";
import { WifiOff } from "lucide-react";
import { useSocket } from "../context/SocketContext";

const SHOW_AFTER_MS = 3000; // A short cut doesn't deserve a notice

// "Sin conexión" on any page. It goes away by itself, and the screens ask again for what they missed
export const ConnectionBar: React.FC = () => {
  const { lostConnection } = useSocket();
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => setVisible(lostConnection), lostConnection ? SHOW_AFTER_MS : 0);
    return () => window.clearTimeout(timer);
  }, [lostConnection]);

  if (!visible) return null;
  return (
    <p className="ge-offline" role="status">
      <WifiOff size={18} aria-hidden="true" /> Sin conexión. Reconectando…
    </p>
  );
};
