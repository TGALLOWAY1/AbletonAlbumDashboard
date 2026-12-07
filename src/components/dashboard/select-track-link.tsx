"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { selectedTrackHref } from "@/lib/dashboard/selection";

/**
 * A link that points the dashboard at one pinned track.
 *
 * A client component only because the href has to keep whatever else is in
 * the URL (the layout). `scroll={false}`: selecting a song changes what the
 * widgets are about, not where on the page you are.
 */
export function SelectTrackLink({
  trackId,
  isFirst,
  className,
  children,
  ...rest
}: {
  trackId: string;
  /** Whether this is the top of the shortlist — the default, which has no param. */
  isFirst: boolean;
  className?: string;
  children: ReactNode;
  "aria-label"?: string;
  "aria-current"?: "true";
  title?: string;
}) {
  const params = useSearchParams();
  return (
    <Link
      href={selectedTrackHref(params.toString(), trackId, isFirst)}
      scroll={false}
      className={className}
      {...rest}
    >
      {children}
    </Link>
  );
}
