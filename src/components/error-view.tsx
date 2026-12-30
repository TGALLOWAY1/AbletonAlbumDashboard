"use client";

import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { STALE_PAGE_MESSAGE, isStalePageError } from "@/lib/action-errors";

export function ErrorView({
  error,
  reset,
  fallbackHref,
  fallbackLabel,
  title = "Something went wrong",
}: {
  error: Error & { digest?: string };
  reset: () => void;
  fallbackHref: string;
  fallbackLabel: string;
  title?: string;
}) {
  // A save that nothing caught, from a page older than the server (see
  // `action-errors.ts`). "Try again" would re-render the same old page and
  // fail the same way; the only thing that helps is loading the new one.
  if (isStalePageError(error)) {
    return (
      <div className="mx-auto max-w-xl">
        <h1 className="mb-4 text-2xl font-semibold tracking-tight">This page is out of date</h1>
        <Card>
          <CardContent className="p-4 text-sm">
            <p>{STALE_PAGE_MESSAGE}</p>
          </CardContent>
        </Card>
        <div className="mt-4 flex gap-2">
          <Button onClick={() => window.location.reload()}>Reload</Button>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-xl">
      <h1 className="mb-4 text-2xl font-semibold tracking-tight">{title}</h1>
      <Card className="border-danger/40 bg-danger/5">
        <CardContent className="p-4 text-sm">
          <p className="font-medium text-danger">
            {error.message || "An unexpected error occurred."}
          </p>
          {error.digest && (
            <p className="mt-1 text-xs text-muted-foreground">
              Reference: {error.digest}
            </p>
          )}
        </CardContent>
      </Card>
      <div className="mt-4 flex gap-2">
        <Button onClick={reset}>Try again</Button>
        <Button asChild variant="ghost">
          <Link href={fallbackHref}>{fallbackLabel}</Link>
        </Button>
      </div>
    </div>
  );
}
