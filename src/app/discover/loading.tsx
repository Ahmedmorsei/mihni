export default function DiscoverLoading() {
  return (
    <section className="mx-auto max-w-[1180px] px-4 py-6 sm:px-6 lg:px-7 lg:py-8">
      <p className="sr-only" role="status">
        جارٍ تحميل النتائج
      </p>
      <div aria-hidden="true">
        <div className="h-9 w-56 rounded-[10px] bg-line motion-safe:animate-pulse" />
        <div className="mt-3 h-5 w-80 max-w-full rounded-[10px] bg-line motion-safe:animate-pulse" />
        <div className="mt-8 grid gap-4 sm:grid-cols-2">
          {Array.from({ length: 4 }).map((_, index) => (
            <div
              key={index}
              className="flex gap-4 rounded-[18px] border border-line p-5"
            >
              <div className="h-16 w-16 shrink-0 rounded-full bg-line motion-safe:animate-pulse" />
              <div className="flex-1">
                <div className="h-5 w-40 rounded-[10px] bg-line motion-safe:animate-pulse" />
                <div className="mt-2 h-4 w-56 max-w-full rounded-[10px] bg-line motion-safe:animate-pulse" />
                <div className="mt-2 h-4 w-28 rounded-[10px] bg-line motion-safe:animate-pulse" />
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
