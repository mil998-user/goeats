import { useEffect, useRef } from "react";
import { useAuth } from "../context/AuthContext";
import { useLive } from "../hooks/useLive";
import { canShop } from "../utils/shopper";
import { apiRequest } from "../utils/api";

// Plus turned on or off (paid, approved or ended): every screen of the customer knows it at once
export const PlusSync = () => {
  const { user, updateUser } = useAuth();
  const isCustomer = canShop(user?.role);
  const refresh = async () => {
    try {
      const res = await apiRequest("/auth/profile");
      if (res.user && res.user.isPlus !== user?.isPlus) updateUser({ isPlus: res.user.isPlus });
    } catch {
      // Asked again with the next notice
    }
  };
  // The session saved in this phone may be older than the last payment
  const checkedFor = useRef<number | null>(null);
  useEffect(() => {
    if (!isCustomer || !user || checkedFor.current === user.id) return;
    checkedFor.current = user.id;
    refresh();
  });
  useLive({ events: ["saas-order-changed"], enabled: isCustomer }, refresh);
  return null;
};
