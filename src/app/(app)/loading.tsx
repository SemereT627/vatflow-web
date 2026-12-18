// Shown the moment a nav link is clicked, while the server renders the next
// page; it also lets Next prefetch routes up to this boundary.
export default function Loading() {
  return (
    <div
      role="status"
      aria-label="Loading"
      className="flex min-h-0 flex-1 animate-pulse flex-col gap-4 px-4 pt-2 pb-6 md:px-8"
    >
      <div className="h-8 w-48 rounded-lg bg-surface-2" />
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="h-28 rounded-2xl bg-surface" />
        <div className="h-28 rounded-2xl bg-surface" />
        <div className="h-28 rounded-2xl bg-surface" />
      </div>
      <div className="h-96 rounded-2xl bg-surface" />
    </div>
  );
}
