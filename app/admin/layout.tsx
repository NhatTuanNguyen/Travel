import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import {
  ArrowLeft,
  LayoutDashboard,
  MessageSquare,
  ShieldCheck,
  Map,
} from "lucide-react";
import { adminPageState } from "../lib/admin/server";
import styles from "./admin.module.css";
import { AdminSessionGuard } from "./AdminSessionGuard";

export const metadata: Metadata = {
  title: "Quản trị · ViVu",
  robots: { index: false, follow: false },
};
export const dynamic = "force-dynamic";

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const state = await adminPageState();
  if (state.kind === "login") redirect("/login?next=%2Fadmin");
  if (state.kind !== "allowed")
    return (
      <main className={styles.denied}>
        <ShieldCheck size={36} />
        <h1>
          {state.kind === "denied"
            ? "Không có quyền quản trị"
            : "Quản trị chưa sẵn sàng"}
        </h1>
        <p>
          {state.kind === "denied"
            ? "Tài khoản hiện tại không được cấp quyền truy cập khu vực này."
            : "Không thể kết nối dịch vụ quản trị. Vui lòng kiểm tra cấu hình Supabase hoặc thử lại."}
        </p>
        <Link className="button" href="/trips">
          <ArrowLeft /> Về chuyến đi
        </Link>
      </main>
    );
  return (
    <AdminSessionGuard userId={state.userId}>
      <div className={styles.shell}>
        <header className={styles.header}>
          <div className={styles.brand}>
            <ShieldCheck aria-hidden="true" />
            <strong>ViVu · Quản trị</strong>
          </div>
          <Link className={styles.back} href="/trips">
            <ArrowLeft aria-hidden="true" /> Về ViVu
          </Link>
        </header>
        <div className={styles.workspace}>
          <nav className={styles.nav} aria-label="Quản trị viên">
            <Link prefetch={false} href="/admin">
              <LayoutDashboard aria-hidden="true" /> Tổng quan
            </Link>
            <Link prefetch={false} href="/admin/demo-trips">
              <Map aria-hidden="true" /> Chuyến đi mẫu
            </Link>
            <Link prefetch={false} href="/admin/feedback">
              <MessageSquare aria-hidden="true" /> Góp ý
            </Link>
          </nav>
          <main className={styles.content}>{children}</main>
        </div>
      </div>
    </AdminSessionGuard>
  );
}
