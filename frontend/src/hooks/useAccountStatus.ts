import { useCallback, useEffect, useState } from "react";
import type { Role } from "../context/AuthContext";
import { apiRequest } from "../utils/api";
import { useLive } from "./useLive";

export interface AccountStatus {
  identity: { needed: boolean; blocked: boolean; dueAt: string | null; inReview: boolean };
  // The request of a customer to work with GoEats
  request: { kind: "driver" | "restaurant"; name: string | null; status: string; note: string | null } | null;
  role: Role;
  restaurantId: number | null;
  restaurantName: string | null;
  restaurantSlug: string | null;
}

export function useAccountStatus(userId?: number) {
  const [loaded, setLoaded] = useState<{ userId: number; status: AccountStatus } | null>(null);
  const [failed, setFailed] = useState(false);
  const reload = useCallback(async () => {
    if (!userId) return;
    try {
      const status = (await apiRequest("/auth/account-status")) as AccountStatus;
      setLoaded({ userId, status });
      setFailed(false);
    } catch {
      setFailed(true); // Without signal it stays as it was
    }
  }, [userId]);
  useEffect(() => {
    const timer = window.setTimeout(reload, 0);
    return () => window.clearTimeout(timer);
  }, [reload]);
  useLive({ events: ["account-changed"], enabled: !!userId }, reload);
  return { status: loaded && loaded.userId === userId ? loaded.status : null, failed, reload };
}
