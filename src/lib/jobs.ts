export const jobTypes = [
  "full_time",
  "part_time",
  "freelance",
  "temporary",
  "daily",
  "hourly",
] as const;
export type JobType = (typeof jobTypes)[number];

export const workModes = ["onsite", "hybrid", "remote"] as const;
export type WorkMode = (typeof workModes)[number];

export const jobTypeLabels: Record<JobType, string> = {
  full_time: "دوام كامل",
  part_time: "دوام جزئي",
  freelance: "عمل حر",
  temporary: "مؤقت",
  daily: "يومي",
  hourly: "بالساعة",
};

export const workModeLabels: Record<WorkMode, string> = {
  onsite: "حضوري",
  hybrid: "هجين",
  remote: "عن بُعد",
};

export type JobRow = {
  id: string;
  poster_id: string;
  title: string;
  description: string;
  job_type: JobType;
  work_mode: WorkMode;
  location: string | null;
  status: "open" | "closed";
  created_at: string;
};

export type JobParams = {
  q: string;
  jobType: JobType | "";
  workMode: WorkMode | "";
  location: string;
};

type RawParams = Record<string, string | string[] | undefined>;

function first(value: string | string[] | undefined): string {
  return (Array.isArray(value) ? value[0] : value) ?? "";
}

// Invalid filter values are ignored, matching the Discover pattern.
export function parseJobParams(raw: RawParams): JobParams {
  const jobTypeRaw = first(raw.type);
  const workModeRaw = first(raw.mode);
  return {
    q: first(raw.q).trim().slice(0, 100),
    jobType: (jobTypes as readonly string[]).includes(jobTypeRaw)
      ? (jobTypeRaw as JobType)
      : "",
    workMode: (workModes as readonly string[]).includes(workModeRaw)
      ? (workModeRaw as WorkMode)
      : "",
    location: first(raw.location).trim().slice(0, 120),
  };
}

export function buildJobsHref(params: JobParams): string {
  const search = new URLSearchParams();
  if (params.q) search.set("q", params.q);
  if (params.jobType) search.set("type", params.jobType);
  if (params.workMode) search.set("mode", params.workMode);
  if (params.location) search.set("location", params.location);
  const query = search.toString();
  return query ? `/opportunities?${query}` : "/opportunities";
}

export type JobInput = {
  title: string;
  description: string;
  jobType: string;
  workMode: string;
  location: string;
};

export type JobValidation =
  | { ok: true; value: { title: string; description: string; job_type: JobType; work_mode: WorkMode; location: string | null } }
  | { ok: false; error: string };

// Mirrors the database check constraints.
export function validateJobInput(input: JobInput): JobValidation {
  const title = input.title.trim();
  const description = input.description.trim();
  const location = input.location.trim();
  if (title.length < 3 || title.length > 120)
    return { ok: false, error: "العنوان يجب أن يكون بين 3 و120 حرفاً." };
  if (description.length < 10 || description.length > 2000)
    return { ok: false, error: "الوصف يجب أن يكون بين 10 و2000 حرف." };
  if (!(jobTypes as readonly string[]).includes(input.jobType))
    return { ok: false, error: "اختر نوع الفرصة." };
  if (!(workModes as readonly string[]).includes(input.workMode))
    return { ok: false, error: "اختر نمط العمل." };
  if (input.workMode !== "remote" && location.length === 0)
    return { ok: false, error: "اكتب موقع العمل، أو اختر عن بُعد." };
  if (location.length > 120)
    return { ok: false, error: "الموقع أطول من 120 حرفاً." };
  return {
    ok: true,
    value: {
      title,
      description,
      job_type: input.jobType as JobType,
      work_mode: input.workMode as WorkMode,
      location: location || null,
    },
  };
}
