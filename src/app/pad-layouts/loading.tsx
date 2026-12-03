export default function LoadingPadLayouts() {
  return (
    <div
      role="status"
      aria-label="Loading the Pad Layout Designer"
      className="pad-studio animate-pulse rounded-2xl p-4"
    >
      <div className="h-8 w-64 rounded-md bg-white/10" />
      <div className="mt-4 grid gap-3 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <div className="mx-auto aspect-square w-full max-w-[46rem] rounded-xl bg-white/5" />
        <div className="h-96 rounded-xl bg-white/5" />
      </div>
      <span className="sr-only">Loading your pad layouts…</span>
    </div>
  );
}
