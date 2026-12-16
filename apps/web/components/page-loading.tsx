/**
 * Shown the moment someone navigates to a page whose data is still loading
 * (Task 036g). Without it nothing on screen changes until the API answers,
 * which on the free host can take seconds and makes the app look frozen.
 * Used by each area's loading.tsx, so it renders inside the app shell.
 */
export function PageLoading() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-8 md:px-8">
      <p role="status" className="sr-only">
        Loading…
      </p>
      <div aria-hidden="true" className="space-y-4 motion-safe:animate-pulse">
        <div className="h-9 w-56 max-w-full rounded-control bg-sheet" />
        <div className="h-4 w-96 max-w-full rounded-control bg-sheet" />
        <div className="h-40 rounded-control bg-sheet" />
        <div className="h-24 rounded-control bg-sheet" />
      </div>
    </div>
  );
}
