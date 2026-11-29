export default function DiscoverLoading() {
  return (
    <section dir="rtl" className="mx-auto max-w-5xl px-4 py-10 sm:px-6 sm:py-14">
      <p className="sr-only" role="status">
        جارٍ تحميل النتائج
      </p>
      <div aria-hidden="true">
        <div className="h-9 w-56 rounded-lg bg-gray-200 motion-safe:animate-pulse dark:bg-gray-800" />
        <div className="mt-3 h-5 w-80 max-w-full rounded-lg bg-gray-200 motion-safe:animate-pulse dark:bg-gray-800" />
        <div className="mt-8 grid gap-4 sm:grid-cols-2">
          {Array.from({ length: 4 }).map((_, index) => (
            <div
              key={index}
              className="flex gap-4 rounded-2xl border border-gray-200 p-5 dark:border-gray-800"
            >
              <div className="h-16 w-16 shrink-0 rounded-full bg-gray-200 motion-safe:animate-pulse dark:bg-gray-800" />
              <div className="flex-1">
                <div className="h-5 w-40 rounded-lg bg-gray-200 motion-safe:animate-pulse dark:bg-gray-800" />
                <div className="mt-2 h-4 w-56 max-w-full rounded-lg bg-gray-200 motion-safe:animate-pulse dark:bg-gray-800" />
                <div className="mt-2 h-4 w-28 rounded-lg bg-gray-200 motion-safe:animate-pulse dark:bg-gray-800" />
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
