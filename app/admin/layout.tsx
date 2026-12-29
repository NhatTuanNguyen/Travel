import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft, ShieldCheck } from "lucide-react";
import { adminPageState } from "../lib/admin/server";
import styles from "./admin.module.css";
import { AdminSessionGuard } from "./AdminSessionGuard";
import { AdminShell } from "./AdminShell";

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
      <AdminShell>{children}</AdminShell>
    </AdminSessionGuard>
  );
}
