"use client";
import Link from "next/link";
import type { ComponentProps } from "react";
import { travelPath, validTravelPath } from "../lib/travel-path";

type Props = Omit<ComponentProps<typeof Link>, "href" | "onNavigate"> & {
  href: string;
};

// These destinations are rendered entirely by the persistent client shell.
// Native history integrates with Next's usePathname; a fresh page/new tab
// still uses the normal authenticated server route. APIs remain authorized.
export function TravelLink({ href, ...props }: Props) {
  return (
    <Link
      {...props}
      href={href}
      prefetch={false}
      onNavigate={(event) => {
        if (!href.startsWith("/") || !validTravelPath(travelPath(href))) return;
        event.preventDefault();
        if (window.location.pathname !== href) {
          window.history.pushState(null, "", href);
          window.scrollTo({ top: 0, behavior: "instant" });
        }
      }}
    />
  );
}
