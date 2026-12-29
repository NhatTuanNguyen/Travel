"use client";

import { createContext, useCallback, useContext } from "react";
import { adminFetch } from "./client";

export const AdminAccount = createContext<string | null>(null);

// All panels, including hidden visited panels, are bound to the account
// verified by the enclosing server layout rather than whichever cookie is
// current when an asynchronous request acquires its access token.
export function useAdminRequest() {
  const accountId = useContext(AdminAccount);
  return useCallback(
    <T,>(path: string, init?: RequestInit) => {
      if (!accountId) return Promise.reject(new Error("Chưa xác minh tài khoản quản trị."));
      return adminFetch<T>(accountId, path, init);
    },
    [accountId],
  );
}
