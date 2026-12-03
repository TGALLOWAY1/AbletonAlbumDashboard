"use client";

import { ErrorView } from "@/components/error-view";

export default function PadLayoutsError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <ErrorView
      error={error}
      reset={reset}
      title="Could not load the Pad Layout Designer"
      fallbackHref="/"
      fallbackLabel="Back to Home"
    />
  );
}
