"use client";
import Link from "next/link";
import type { ComponentProps } from "react";
import { navigateTravel } from "../lib/travel-path";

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
        if (navigateTravel(href)) event.preventDefault();
      }}
    />
  );
}
