import { useCallback, useEffect, useState } from "react";
import { apiRequest } from "../utils/api";
import { useLive } from "./useLive";

export interface Branch {
  id: number;
  name: string;
  slug: string;
  address: string | null;
  phone: string | null;
  reference: string | null;
  mapLatitude: number | null;
  mapLongitude: number | null;
  status: "PENDING" | "UNDER_REVIEW" | "APPROVED" | "ACTIVE" | "REJECTED" | "SUSPENDED";
  isActive: boolean;
  isCentral: boolean;
  closedByOwner: boolean; // It is not charged, and the owner can open it again
  reviewNote: string | null;
  withoutPromo: boolean;
  ownListing: boolean; // Its own card, not together with the brand
  managers: string[];
}

export const canOpenBranch = (branch: Branch) => branch.isCentral || (branch.isActive && branch.status !== "REJECTED" && branch.status !== "SUSPENDED");

// The layout is built again on every page: the last list avoids a jump in the menu
let last: { userId: number; branches: Branch[] } | null = null;

// The central and its branches, for the owner. `userId` empty: nothing is asked
export function useBranches(userId?: number) {
  const [branches, setBranches] = useState<Branch[] | null>(() => (last && last.userId === userId ? last.branches : null));
  const [error, setError] = useState("");
  const reload = useCallback(async () => {
    if (!userId) return;
    try {
      const res = await apiRequest("/branches");
      last = { userId, branches: res.branches };
      setBranches(res.branches);
      setError("");
    } catch (err) {
      setError((err as Error).message);
    }
  }, [userId]);
  useEffect(() => {
    const timer = window.setTimeout(reload, 0);
    return () => window.clearTimeout(timer);
  }, [reload]);
  useLive({ topics: ["restaurant"], enabled: !!userId }, reload);
  return { branches: userId ? branches : null, error, reload };
}
