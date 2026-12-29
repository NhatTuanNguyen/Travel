import { useEffect, useId, useRef, useState } from "react";
import { ChevronDown, LogOut, MessageSquare, Settings, ShieldCheck, UserRound, Wifi } from "lucide-react";
import { TravelLink as Link } from "./TravelLink";
import { Face } from "./TripVisuals";

export function AccountMenu({
  name,
  avatar,
  root,
  logout,
  syncLabel,
}: {
  name: string;
  avatar?: string;
  root: string;
  logout?: () => void;
  syncLabel: string;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const canUseAccount = Boolean(logout);
  const container = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  // This is only a visibility hint. The server page, API and database enforce
  // authorization independently. Do not delay the normal app on this lookup.
  useEffect(() => {
    if (!open || !canUseAccount) return;
    let active = true;
    void import("../lib/admin/client")
      .then(({ adminFetch }) => adminFetch<{ isAdmin: boolean }>("/api/admin/session"))
      .then((result) => { if (active) setIsAdmin(result.isAdmin === true); })
      .catch(() => { if (active) setIsAdmin(false); });
    return () => { active = false; };
  }, [open, canUseAccount]);
  // A disclosure rather than an ARIA menu: links retain their native keyboard
  // behavior, and Tab moves through the actions without a custom focus trap.
  useEffect(() => {
    if (!open) return;
    const dismiss = (event: Event) => {
      if (!container.current?.contains(event.target as Node)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setOpen(false);
        trigger.current?.focus();
      }
    };
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("focusin", dismiss);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("focusin", dismiss);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);
  const close = () => {
    setOpen(false);
    trigger.current?.focus();
  };
  const face = avatar ? (
    <span className="face account-avatar" aria-hidden="true">
      {avatar}
    </span>
  ) : (
    <Face member={{ id: name, name }} />
  );
  return (
    <div className="account-control" ref={container}>
      <button
        ref={trigger}
        className="account-trigger"
        type="button"
        aria-label="Tài khoản"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => {
          setIsAdmin(false);
          setOpen((value) => !value);
        }}
      >
        {face}
        <span className="account-trigger-name">
          <b>{name}</b>
          <small>{logout ? "Tài khoản của tôi" : "Chế độ demo"}</small>
        </span>
        <ChevronDown className="account-chevron" size={15} aria-hidden="true" />
      </button>
      {open && (
        <div id={id} className="account-popover">
          <div className="account-popover-heading">
            {face}
            <div>
              <strong>{name}</strong>
              <small>
                {logout ? "Tài khoản của tôi" : "Lưu trên thiết bị"}
              </small>
            </div>
          </div>
          {logout && (
            <Link
              className="account-menu-item"
              href="/profile"
              aria-current={root === "profile" ? "page" : undefined}
              onClick={close}
            >
              <UserRound /> Hồ sơ
            </Link>
          )}
          <Link
            className="account-menu-item"
            href="/settings"
            aria-current={root === "settings" ? "page" : undefined}
            onClick={close}
          >
            <Settings /> Cài đặt
          </Link>
          {logout && (
            <Link className="account-menu-item" href="/feedback" onClick={close}>
              <MessageSquare /> Góp ý cho ViVu
            </Link>
          )}
          {logout && isAdmin && (
            <Link className="account-menu-item" href="/admin" onClick={close}>
              <ShieldCheck /> Quản trị
            </Link>
          )}
          {syncLabel && (
            <div className="account-sync">
              <Wifi size={14} />
              <span>{syncLabel}</span>
            </div>
          )}
          {logout && (
            <button
              className="account-menu-item account-logout"
              type="button"
              onClick={() => {
                close();
                logout();
              }}
            >
              <LogOut /> Đăng xuất
            </button>
          )}
        </div>
      )}
    </div>
  );
}
