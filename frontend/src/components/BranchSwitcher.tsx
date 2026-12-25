import React, { useEffect } from "react";
import { ChevronDown, Store } from "lucide-react";
import { useLocation } from "react-router-dom";
import { canOpenBranch, type Branch } from "../hooks/useBranches";
import { openPlace } from "../utils/workplace";

// The owner chooses in which of their places they are working
export const BranchSwitcher: React.FC<{ branches: Branch[] | null; current: number | null }> = ({ branches, current }) => {
  const { pathname, search } = useLocation();
  const open = (branches ?? []).filter(canOpenBranch);

  // A notice of another place opens that place: "/orders?local=12"
  useEffect(() => {
    const params = new URLSearchParams(search);
    const wanted = Number(params.get("local"));
    const place = wanted && wanted !== current ? branches?.find((branch) => branch.id === wanted && canOpenBranch(branch)) : undefined;
    if (!place) return;
    params.delete("local");
    openPlace(place, pathname + (params.size ? `?${params}` : ""));
  }, [branches, current, pathname, search]);

  if (open.length < 2) return null;
  return (
    <label className="pos-sidebar-place">
      <Store size={18} aria-hidden="true" />
      <select
        aria-label="Local en el que trabajas"
        value={current ?? ""}
        onChange={(e) => {
          const place = open.find((branch) => branch.id === Number(e.target.value));
          if (place) openPlace(place, pathname);
        }}
      >
        {open.map((branch) => <option key={branch.id} value={branch.id}>{branch.name}{branch.isCentral ? " (central)" : ""}</option>)}
      </select>
      <ChevronDown size={16} aria-hidden="true" />
    </label>
  );
};
