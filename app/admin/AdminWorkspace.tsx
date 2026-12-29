"use client";

import { ShieldCheck, ArrowLeft } from "lucide-react";
import { AdminSessionGuard } from "./AdminSessionGuard";
import { AdminShell } from "./AdminShell";
import { TravelLink } from "../components/TravelLink";
import styles from "./admin.module.css";

export function AdminWorkspace({ user, path, visible, allowed }: {
  user: string;
  path: string;
  visible: boolean;
  allowed?: boolean;
}) {
  if (allowed !== true) return (
    <main className={styles.denied} role={allowed === undefined ? "status" : undefined}>
      <ShieldCheck size={36} />
      <h1>{allowed === undefined ? "Quản trị ViVu" : "Không có quyền quản trị"}</h1>
      <p>{allowed === undefined ? "Đang xác minh quyền quản trị…" : "Tài khoản hiện tại không được cấp quyền truy cập khu vực này."}</p>
      <TravelLink className="button" href="/trips"><ArrowLeft /> Về chuyến đi</TravelLink>
    </main>
  );
  return (
    <AdminSessionGuard userId={user}>
      <AdminShell path={path} visible={visible} />
    </AdminSessionGuard>
  );
}
