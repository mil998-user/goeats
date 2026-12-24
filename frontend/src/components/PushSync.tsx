import { useEffect, useRef } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { adapter, markOpened, startPush } from "../push/push";

const isOwnPath = (url: string) => /^\/(?![/\\])/.test(url);

// Keeps this device registered and takes the person where the notice says
export const PushSync = () => {
  const { user, isAuthenticated } = useAuth();
  const userId = isAuthenticated ? Number(user?.id) : 0;
  const navigate = useNavigate();
  const location = useLocation();
  const go = useRef(navigate);
  useEffect(() => {
    go.current = navigate;
  }, [navigate]);

  useEffect(() => {
    if (userId) startPush(userId);
  }, [userId]);

  useEffect(
    () =>
      adapter.onOpen((url, id) => {
        if (id) markOpened(id);
        if (isOwnPath(url)) go.current(url);
      }),
    []
  );

  // Opened from a notice with GoEats closed: the number comes in the address
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const id = params.get("aviso");
    if (!id || !userId) return;
    markOpened(id);
    params.delete("aviso");
    navigate({ pathname: location.pathname, search: params.toString() }, { replace: true });
  }, [location, userId, navigate]);
  return null;
};
