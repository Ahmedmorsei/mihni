// Shared list-page heading: eyebrow, title, and a short subtitle so the
// discovery surfaces (Discover, Opportunities, Services, Requests) open
// with the same hierarchy.
export default function ListPageHeader({
  eyebrow,
  title,
  subtitle,
}: {
  eyebrow: string;
  title: string;
  subtitle: string;
}) {
  return (
    <div>
      <p className="text-sm font-semibold text-primary">{eyebrow}</p>
      <h1 className="mt-2 text-3xl font-bold">{title}</h1>
      <p className="mt-2 max-w-2xl text-gray-600 dark:text-gray-300">{subtitle}</p>
    </div>
  );
}
