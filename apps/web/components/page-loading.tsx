import "./page-loading.css";

/**
 * Shown the moment someone navigates to a page whose data is still loading
 * (Task 036g). Without it nothing on screen changes until the API answers,
 * which on the free host can take seconds and makes the app look frozen.
 * Used by each area's loading.tsx, so it renders inside the app shell.
 * The placeholders shimmer (Task 037a) while motion is allowed.
 */
export function PageLoading() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-8 md:px-8">
      <p role="status" className="sr-only">
        Loading…
      </p>
      <div aria-hidden="true" className="space-y-4">
        <div className="skeleton h-9 w-56 max-w-full rounded-[0.75rem]" />
        <div className="skeleton h-4 w-96 max-w-full rounded-full" />
        <div className="skeleton h-40 rounded-[1.25rem]" />
        <div className="skeleton h-24 rounded-[1.25rem]" />
      </div>
    </div>
  );
}
