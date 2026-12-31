"use client";

import { TravelLink as Link } from "../components/TravelLink";
import dynamic from "next/dynamic";
import { useCallback, useState } from "react";
import {
  ArrowLeft,
  LayoutDashboard,
  Users,
  Briefcase,
  Map,
  MessageSquare,
  Settings2,
  ShieldCheck,
  CirclePlay,
} from "lucide-react";
import {
  adminPath,
  adminSection,
  adminSections,
  type AdminSection,
} from "../lib/admin/navigation";
import { OverviewPanel, ReviewList, SettingsPanel } from "./AdminDashboard";
import styles from "./admin.module.css";

const panelLoading = () => (
  <p className={styles.loading} role="status">
    Đang mở chức năng…
  </p>
);
const AdminDemoTrips = dynamic(() => import("./demo-trips/AdminDemoTrips"), {
  loading: panelLoading,
});
const AdminFeedback = dynamic(
  () => import("./feedback/AdminFeedback").then((m) => m.AdminFeedback),
  { loading: panelLoading },
);

const AdminYouTube = dynamic(() => import("./youtube/AdminYouTube"), {
  loading: panelLoading,
});

const sections = {
  overview: {
    label: "Tổng quan",
    title: "Quản trị ViVu",
    description: "Theo dõi số liệu và tình hình sử dụng ViVu.",
    icon: LayoutDashboard,
  },
  users: {
    label: "Người dùng",
    title: "Người dùng",
    description: "Tìm tài khoản và theo dõi các yêu cầu hỗ trợ.",
    icon: Users,
  },
  trips: {
    label: "Chuyến đi",
    title: "Chuyến đi",
    description: "Quản lý thông tin tổng hợp và trạng thái rà soát.",
    icon: Briefcase,
  },
  "demo-trips": {
    label: "Chuyến đi mẫu",
    title: "Chuyến đi mẫu",
    description:
      "Quản lý nội dung mẫu Đà Lạt và khả năng hiển thị riêng của mẫu.",
    icon: Map,
  },
  feedback: {
    label: "Góp ý",
    title: "Quản lý góp ý",
    description: "Tìm kiếm báo lỗi, đề xuất và theo dõi tiến độ xử lý.",
    icon: MessageSquare,
  },
  youtube: {
    label: "YouTube",
    title: "Xem YouTube",
    description: "Xem video bằng trình phát nhúng, riêng tư và tối giản.",
    icon: CirclePlay,
  },
  settings: {
    label: "Cấu hình",
    title: "Cấu hình",
    description: "Bật hoặc tắt các tính năng trên toàn hệ thống.",
    icon: Settings2,
  },
} as const;

export function AdminShell({ path, visible }: { path: string; visible: boolean }) {
  const active = adminSection(path);
  const [visited, setVisited] = useState<AdminSection[]>(() =>
    active ? [active] : [],
  );
  const [overviewRevision, setOverviewRevision] = useState(0);
  if (active && !visited.includes(active)) setVisited([...visited, active]);
  const invalidateOverview = useCallback(
    () => setOverviewRevision((n) => n + 1),
    [],
  );
  if (!active) return null;
  const section = sections[active];
  const panel = (id: AdminSection) => {
    switch (id) {
      case "overview":
        return (
          <OverviewPanel visible={visible && active === id} revision={overviewRevision} />
        );
      case "users":
        return (
          <ReviewList kind="users" onOverviewChanged={invalidateOverview} />
        );
      case "trips":
        return (
          <ReviewList kind="trips" onOverviewChanged={invalidateOverview} />
        );
      case "demo-trips":
        return <AdminDemoTrips />;
      case "feedback":
        return <AdminFeedback />;
      case "settings":
        return <SettingsPanel />;
      case "youtube":
        return <AdminYouTube visible={visible && active === id} />;
    }
  };
  return (
    <div className={styles.shell} data-admin-shell>
      <header className={styles.header}>
        <div className={styles.brand}>
          <span className={styles.brandIcon}>
            <ShieldCheck aria-hidden="true" />
          </span>
          <div>
            <strong>ViVu</strong>
            <small>Không gian quản trị</small>
          </div>
        </div>
        <Link className={styles.back} href="/trips">
          <ArrowLeft aria-hidden="true" /> Về ViVu
        </Link>
      </header>
      <div className={styles.workspace}>
        <div className={styles.navigation}>
          <nav className={styles.nav} aria-label="Quản trị viên">
            {adminSections.map((id) => {
              const { icon: Icon, label } = sections[id];
              const href = adminPath(id);
              return (
                <Link
                  key={id}
                  href={href}
                  prefetch={false}
                  aria-current={active === id ? "page" : undefined}
                >
                  <Icon aria-hidden="true" />
                  <span>{label}</span>
                </Link>
              );
            })}
          </nav>
        </div>
        <main className={styles.content}>
          <div className={styles.heading}>
            <span className={styles.eyebrow}>QUẢN TRỊ / {section.label}</span>
            <h1>{section.title}</h1>
            <p>{section.description}</p>
          </div>
          {visited.map((id) => (
            <div key={id} className={styles.panelSlot} hidden={active !== id}>
              {panel(id)}
            </div>
          ))}
        </main>
      </div>
    </div>
  );
}
