"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { AnchorHTMLAttributes } from "react";

// The persistent root layout has different server-side panels for the local
// workspace. Reload only across that boundary so panels and request scope agree.
export function FeatureLink({
  href,
  ...props
}: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) {
  const pathname = usePathname();
  const local = (path: string) =>
    path === "/macromap" || path.startsWith("/macromap/");
  return local(pathname) !== local(href) ? (
    <a href={href} {...props} />
  ) : (
    <Link href={href} {...props} />
  );
}
