import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ProfileWorkPage from "./page";

// Integration tests for the ProjectsManager <-> EvidenceManager sync
// on /profile/work. A tiny in-memory fake stands in for Supabase: it
// applies inserts/updates/deletes to table arrays (including the
// skill_evidence ON DELETE CASCADE from projects) and counts selects
// per table, so tests can prove the UI syncs in place instead of
// refetching or needing a reload.
type Row = Record<string, unknown>;
type Call = {
  table: string;
  op: string;
  payload?: Record<string, unknown>;
  filters: Record<string, string>;
};
const writes: Call[] = [];
const selectCounts: Record<string, number> = {};
let db: Record<string, Row[]> = {};
let seq = 0;
// Delay/failure injection for the skill_evidence select, so tests
// can hold the evidence load in flight (or fail it) while the
// projects side is already usable.
let evidenceSelectGate: Promise<void> | null = null;
let releaseEvidenceSelect: (() => void) | null = null;
let evidenceSelectError: { code: string; message: string } | null = null;

function holdEvidenceSelect() {
  evidenceSelectGate = new Promise<void>((resolve) => {
    releaseEvidenceSelect = resolve;
  });
}

async function releaseHeldEvidenceSelect() {
  await act(async () => {
    releaseEvidenceSelect?.();
  });
}

vi.mock("@/lib/supabaseClient", () => ({
  supabase: {
    from: (table: string) => {
      const record: Call = { table, op: "select", filters: {} };
      const chain: Record<string, unknown> = {};
      const self = () => chain;
      chain.select = self;
      chain.order = self;
      chain.limit = self;
      chain.in = self;
      chain.eq = (column: string, value: string) => {
        record.filters[column] = value;
        return chain;
      };
      chain.insert = (payload: Record<string, unknown>) => {
        record.op = "insert";
        record.payload = payload;
        writes.push(record);
        return chain;
      };
      chain.update = (payload: Record<string, unknown>) => {
        record.op = "update";
        record.payload = payload;
        writes.push(record);
        return chain;
      };
      chain.delete = () => {
        record.op = "delete";
        writes.push(record);
        return chain;
      };
      chain.maybeSingle = () =>
        Promise.resolve({ data: { username: "owner_name" }, error: null });
      chain.single = () => {
        if (record.op === "insert") {
          const row: Row = {
            id: `${table}-${++seq}`,
            created_at: "2026-12-21T00:00:00Z",
            updated_at: "2026-12-21T00:00:00Z",
            ...record.payload,
          };
          db[table] = [row, ...(db[table] ?? [])];
          return Promise.resolve({ data: { ...row }, error: null });
        }
        const row = (db[table] ?? []).find(
          (item) => item.id === record.filters.id,
        );
        if (row && record.payload) Object.assign(row, record.payload);
        return Promise.resolve({
          data: row ? { ...row } : null,
          error: null,
        });
      };
      chain.then = (
        resolve: (value: { data: unknown; error: unknown }) => void,
      ) => {
        if (record.op === "delete") {
          db[table] = (db[table] ?? []).filter(
            (item) => item.id !== record.filters.id,
          );
          if (table === "projects") {
            // Mirror skill_evidence.project_id ON DELETE CASCADE.
            db.skill_evidence = (db.skill_evidence ?? []).filter(
              (item) => item.project_id !== record.filters.id,
            );
          }
          resolve({ data: null, error: null });
          return;
        }
        selectCounts[table] = (selectCounts[table] ?? 0) + 1;
        // Snapshot at request time: a held evidence select delivers
        // the rows as they were when it started, even if a project
        // delete cascades them away in the db meanwhile.
        const result =
          table === "skill_evidence" && evidenceSelectError
            ? { data: null, error: evidenceSelectError }
            : {
                data: (db[table] ?? []).map((row) => ({ ...row })),
                error: null,
              };
        if (table === "skill_evidence" && evidenceSelectGate) {
          void evidenceSelectGate.then(() => resolve(result));
          return;
        }
        resolve(result);
      };
      return chain;
    },
  },
}));
const mockUser = { id: "owner-1" };
vi.mock("@/lib/auth/AuthContext", () => ({
  useAuth: () => ({
    user: mockUser,
    profile: null,
    refreshProfile: async () => {},
  }),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn() }),
}));

function projectRow(overrides: Row = {}): Row {
  return {
    id: "project-1",
    owner_id: "owner-1",
    title: "موقع متجر",
    description: null,
    url: null,
    image_url: null,
    is_published: false,
    created_at: "2026-12-21T00:00:00Z",
    updated_at: "2026-12-21T00:00:00Z",
    ...overrides,
  };
}

function evidenceRow(overrides: Row = {}): Row {
  return {
    id: "evidence-1",
    owner_id: "owner-1",
    skill_id: "skill-1",
    project_id: "project-1",
    post_id: null,
    note: null,
    is_published: false,
    created_at: "2026-12-21T00:00:00Z",
    ...overrides,
  };
}

const projectsRegion = () =>
  screen.getByRole("region", {
    name: /أعمالي وبورتفوليو|My work and portfolio/,
  });
const evidenceRegion = () =>
  screen.getByRole("region", {
    name: /روابط أعمال مرتبطة بمهاراتي|Work links connected to my skills/,
  });

async function createProject(title: string) {
  const region = within(projectsRegion());
  fireEvent.click(
    await region.findByRole("button", { name: /إضافة مشروع|Add project/ }),
  );
  fireEvent.change(region.getByLabelText(/عنوان المشروع|Project title/), {
    target: { value: title },
  });
  fireEvent.click(region.getByRole("button", { name: /^حفظ$|^Save$/ }));
  expect(await region.findByText(title)).toBeTruthy();
}

beforeEach(() => {
  writes.length = 0;
  for (const key of Object.keys(selectCounts)) delete selectCounts[key];
  seq = 0;
  evidenceSelectGate = null;
  releaseEvidenceSelect = null;
  evidenceSelectError = null;
  db = {
    projects: [],
    skill_evidence: [],
    profile_skills: [{ skill_id: "skill-1" }],
    skills: [{ id: "skill-1", name: "تطوير ويب" }],
    posts: [],
  };
});

describe("/profile/work projects <-> evidence sync", () => {
  it("creating the first project enables evidence adding without a refetch, and saving evidence keeps the project", async () => {
    render(<ProfileWorkPage />);
    const evidence = within(evidenceRegion());
    // No projects and no posts yet: evidence cannot be added.
    expect(
      await evidence.findByText(/لا توجد مشاريع بعد|No projects yet/),
    ).toBeTruthy();
    expect(
      evidence.queryByRole("button", {
        name: /إضافة رابط عمل|Add work link/,
      }),
    ).toBeNull();
    const evidenceSelects = selectCounts.skill_evidence;
    const projectSelects = selectCounts.projects;

    await createProject("مشروعي الجديد");

    // The evidence manager picks the new project up in place.
    fireEvent.click(
      await evidence.findByRole("button", {
        name: /إضافة رابط عمل|Add work link/,
      }),
    );
    const projectSelect = evidence.getByRole("combobox", {
      name: /^مشروعي$|^My project$/,
    }) as HTMLSelectElement;
    expect(
      within(projectSelect).getByRole("option", {
        name: /مشروعي الجديد \(مسودة\)|مشروعي الجديد \(Draft\)/,
      }),
    ).toBeTruthy();
    expect(projectSelect.value).toBe(db.projects[0].id);

    fireEvent.click(evidence.getByRole("button", { name: /^حفظ$|^Save$/ }));
    expect(await evidence.findByText("مشروعي الجديد")).toBeTruthy();
    const insert = writes.find(
      (call) => call.table === "skill_evidence" && call.op === "insert",
    );
    expect(insert?.payload).toMatchObject({
      skill_id: "skill-1",
      project_id: db.projects[0].id,
      post_id: null,
    });
    // Evidence changes do not disturb the projects list, and neither
    // side refetched to achieve the sync.
    expect(within(projectsRegion()).getByText("مشروعي الجديد")).toBeTruthy();
    expect(selectCounts.skill_evidence).toBe(evidenceSelects);
    expect(selectCounts.projects).toBe(projectSelects);
  });

  it("renaming and publishing a project updates the evidence label, draft badge, and options", async () => {
    db.projects = [projectRow({ title: "عنوان قديم" })];
    db.skill_evidence = [evidenceRow()];
    render(<ProfileWorkPage />);
    const evidence = within(evidenceRegion());
    expect(await evidence.findByText("عنوان قديم")).toBeTruthy();
    expect(evidence.getByText(/مشروعي: مسودة|My project: Draft/)).toBeTruthy();

    const projects = within(projectsRegion());
    fireEvent.click(
      await projects.findByRole("button", { name: /^تعديل$|^Edit$/ }),
    );
    fireEvent.change(projects.getByLabelText(/عنوان المشروع|Project title/), {
      target: { value: "عنوان جديد" },
    });
    fireEvent.click(projects.getByRole("button", { name: /^حفظ$|^Save$/ }));
    expect(await evidence.findByText("عنوان جديد")).toBeTruthy();
    expect(evidence.queryByText("عنوان قديم")).toBeNull();

    fireEvent.click(projects.getByRole("button", { name: /^مسودة$|^Draft$/ }));
    await waitFor(() =>
      expect(
        evidence.queryByText(/مشروعي: مسودة|My project: Draft/),
      ).toBeNull(),
    );
    expect(evidence.getByText("عنوان جديد")).toBeTruthy();

    fireEvent.click(
      evidence.getByRole("button", {
        name: /إضافة رابط عمل|Add work link/,
      }),
    );
    const projectSelect = evidence.getByRole("combobox", {
      name: /^مشروعي$|^My project$/,
    });
    // Published now: the option carries no draft suffix.
    expect(
      within(projectSelect).getByRole("option", { name: "عنوان جديد" }),
    ).toBeTruthy();
  });

  it("warns before deleting a project with linked evidence, cancel keeps everything, confirm cascades in the UI without a refetch", async () => {
    db.projects = [projectRow()];
    db.profile_skills = [{ skill_id: "skill-1" }, { skill_id: "skill-2" }];
    db.skills = [
      { id: "skill-1", name: "تطوير ويب" },
      { id: "skill-2", name: "تصميم واجهات" },
    ];
    db.skill_evidence = [
      evidenceRow(),
      evidenceRow({ id: "evidence-2", skill_id: "skill-2" }),
    ];
    render(<ProfileWorkPage />);
    const evidence = within(evidenceRegion());
    expect(await evidence.findByText("تصميم واجهات")).toBeTruthy();
    const evidenceSelects = selectCounts.skill_evidence;

    const projects = within(projectsRegion());
    fireEvent.click(
      await projects.findByRole("button", { name: /^حذف$|^Delete$/ }),
    );
    expect(
      await projects.findByText(/ستُحذف معه أيضًا|will be deleted with it/),
    ).toBeTruthy();
    expect(projects.getByText(/\(2\)/)).toBeTruthy();

    // Cancel: project and both evidence rows survive.
    fireEvent.click(projects.getByRole("button", { name: /^إلغاء$|^Cancel$/ }));
    expect(
      projects.queryByText(/ستُحذف معه أيضًا|will be deleted with it/),
    ).toBeNull();
    expect(projects.getByText("موقع متجر")).toBeTruthy();
    expect(evidence.getAllByText("موقع متجر")).toHaveLength(2);

    // Confirm: the project and its cascaded evidence rows leave the
    // UI immediately, with no evidence refetch.
    fireEvent.click(projects.getByRole("button", { name: /^حذف$|^Delete$/ }));
    fireEvent.click(projects.getByRole("button", { name: /^حذف$|^Delete$/ }));
    await waitFor(() => expect(projects.queryByText("موقع متجر")).toBeNull());
    await waitFor(() => expect(evidence.queryByText("موقع متجر")).toBeNull());
    expect(
      await evidence.findByText(
        /لا توجد روابط أعمال|No work links are connected/,
      ),
    ).toBeTruthy();
    expect(
      evidence.queryByRole("button", {
        name: /إضافة رابط عمل|Add work link/,
      }),
    ).toBeNull();
    expect(selectCounts.skill_evidence).toBe(evidenceSelects);
  });

  it("deleting the project selected in the open evidence form reconciles the selection to a remaining project", async () => {
    db.projects = [
      projectRow({ id: "project-a", title: "مشروع أول" }),
      projectRow({ id: "project-b", title: "مشروع ثانٍ" }),
    ];
    db.posts = [
      {
        id: "post-1",
        body: "شرح عن بناء المتاجر",
        created_at: "2026-12-20T00:00:00Z",
      },
    ];
    render(<ProfileWorkPage />);
    const evidence = within(evidenceRegion());
    fireEvent.click(
      await evidence.findByRole("button", {
        name: /إضافة رابط عمل|Add work link/,
      }),
    );
    const projectSelect = evidence.getByRole("combobox", {
      name: /^مشروعي$|^My project$/,
    }) as HTMLSelectElement;
    expect(projectSelect.value).toBe("project-a");

    const firstItem = within(projectsRegion())
      .getByText("مشروع أول")
      .closest("li") as HTMLElement;
    fireEvent.click(
      within(firstItem).getByRole("button", { name: /^حذف$|^Delete$/ }),
    );
    // No linked evidence, so no cascade warning.
    expect(
      within(firstItem).queryByText(/ستُحذف معه أيضًا|will be deleted with it/),
    ).toBeNull();
    fireEvent.click(
      within(firstItem).getByRole("button", { name: /^حذف$|^Delete$/ }),
    );

    await waitFor(() => expect(projectSelect.value).toBe("project-b"));
    expect(
      within(projectSelect).queryByRole("option", { name: /مشروع أول/ }),
    ).toBeNull();

    fireEvent.click(evidence.getByRole("button", { name: /^حفظ$|^Save$/ }));
    await waitFor(() =>
      expect(
        writes.find(
          (call) => call.table === "skill_evidence" && call.op === "insert",
        )?.payload,
      ).toMatchObject({ project_id: "project-b", post_id: null }),
    );
    expect(await evidence.findByText("مشروع ثانٍ")).toBeTruthy();
  });

  it("toggling and deleting evidence leaves projects intact and removes the cascade warning", async () => {
    db.projects = [projectRow()];
    db.skill_evidence = [evidenceRow()];
    render(<ProfileWorkPage />);
    const evidence = within(evidenceRegion());
    const projects = within(projectsRegion());
    expect(await evidence.findByText("موقع متجر")).toBeTruthy();

    fireEvent.click(evidence.getByRole("button", { name: /^مسودة$|^Draft$/ }));
    await waitFor(() =>
      expect(
        writes.some(
          (call) => call.table === "skill_evidence" && call.op === "update",
        ),
      ).toBe(true),
    );
    expect(projects.getByText("موقع متجر")).toBeTruthy();

    fireEvent.click(evidence.getByRole("button", { name: /^حذف$|^Delete$/ }));
    fireEvent.click(evidence.getByRole("button", { name: /^حذف$|^Delete$/ }));
    await waitFor(() => expect(evidence.queryByText("موقع متجر")).toBeNull());
    expect(projects.getByText("موقع متجر")).toBeTruthy();

    // Nothing links to the project anymore: no cascade warning, and
    // the project itself still toggles publish state.
    fireEvent.click(projects.getByRole("button", { name: /^حذف$|^Delete$/ }));
    expect(
      projects.queryByText(/ستُحذف معه أيضًا|will be deleted with it/),
    ).toBeNull();
    fireEvent.click(projects.getByRole("button", { name: /^إلغاء$|^Cancel$/ }));
    fireEvent.click(projects.getByRole("button", { name: /^مسودة$|^Draft$/ }));
    expect(
      await projects.findByRole("button", {
        name: /منشور في ملفي العام|Published on my public profile/,
      }),
    ).toBeTruthy();
  });

  it("creating a project while the evidence form is open on a post enables the project target", async () => {
    db.posts = [
      {
        id: "post-1",
        body: "شرح عن بناء المتاجر",
        created_at: "2026-12-20T00:00:00Z",
      },
    ];
    render(<ProfileWorkPage />);
    const evidence = within(evidenceRegion());
    fireEvent.click(
      await evidence.findByRole("button", {
        name: /إضافة رابط عمل|Add work link/,
      }),
    );
    const projectRadio = evidence.getByRole("radio", {
      name: /^مشروعي$|^My project$/,
    }) as HTMLInputElement;
    expect(projectRadio.disabled).toBe(true);

    await createProject("مشروع أثناء النموذج");

    await waitFor(() => expect(projectRadio.disabled).toBe(false));
    fireEvent.click(projectRadio);
    const projectSelect = evidence.getByRole("combobox", {
      name: /^مشروعي$|^My project$/,
    }) as HTMLSelectElement;
    expect(projectSelect.value).toBe(db.projects[0].id);
    fireEvent.click(evidence.getByRole("button", { name: /^حفظ$|^Save$/ }));
    await waitFor(() =>
      expect(
        writes.find(
          (call) => call.table === "skill_evidence" && call.op === "insert",
        )?.payload,
      ).toMatchObject({ project_id: db.projects[0].id, post_id: null }),
    );
  });

  it("while evidence is still loading, project delete warns generically instead of treating unknown evidence as zero, then warns with the real count once loaded", async () => {
    db.projects = [projectRow()];
    db.skill_evidence = [evidenceRow()];
    holdEvidenceSelect();
    render(<ProfileWorkPage />);
    const projects = within(projectsRegion());
    const evidence = within(evidenceRegion());
    expect(await projects.findByText("موقع متجر")).toBeTruthy();
    // Evidence has not reported yet: no row is shown on that side.
    expect(evidence.queryByText("موقع متجر")).toBeNull();

    fireEvent.click(projects.getByRole("button", { name: /^حذف$|^Delete$/ }));
    expect(
      await projects.findByText(
        /تعذر التحقق بعد من روابط الأعمال|Could not verify yet/,
      ),
    ).toBeTruthy();
    // Unknown is not a count: the exact-count warning must not show.
    expect(
      projects.queryByText(/ستُحذف معه أيضًا|will be deleted with it/),
    ).toBeNull();
    fireEvent.click(projects.getByRole("button", { name: /^إلغاء$|^Cancel$/ }));

    await releaseHeldEvidenceSelect();
    expect(await evidence.findByText("موقع متجر")).toBeTruthy();

    // Now the evidence is known: the warning carries the real count
    // and the generic unknown warning is gone.
    fireEvent.click(projects.getByRole("button", { name: /^حذف$|^Delete$/ }));
    expect(
      await projects.findByText(/ستُحذف معه أيضًا|will be deleted with it/),
    ).toBeTruthy();
    expect(projects.getByText(/\(1\)/)).toBeTruthy();
    expect(
      projects.queryByText(
        /تعذر التحقق بعد من روابط الأعمال|Could not verify yet/,
      ),
    ).toBeNull();
    fireEvent.click(projects.getByRole("button", { name: /^إلغاء$|^Cancel$/ }));
    expect(projects.getByText("موقع متجر")).toBeTruthy();
    expect(evidence.getByText("موقع متجر")).toBeTruthy();
  });

  it("when the evidence load fails, project delete still warns generically instead of treating unknown evidence as zero", async () => {
    db.projects = [projectRow()];
    db.skill_evidence = [evidenceRow()];
    evidenceSelectError = { code: "XX000", message: "boom" };
    render(<ProfileWorkPage />);
    const projects = within(projectsRegion());
    const evidence = within(evidenceRegion());
    expect(await projects.findByText("موقع متجر")).toBeTruthy();
    expect(
      await evidence.findByText(/تعذر تنفيذ العملية|Could not complete/),
    ).toBeTruthy();

    fireEvent.click(projects.getByRole("button", { name: /^حذف$|^Delete$/ }));
    expect(
      await projects.findByText(
        /تعذر التحقق بعد من روابط الأعمال|Could not verify yet/,
      ),
    ).toBeTruthy();
    expect(
      projects.queryByText(/ستُحذف معه أيضًا|will be deleted with it/),
    ).toBeNull();
    // The generic warning informs the confirmation; it does not
    // silently block deletion forever after a failed evidence load.
    expect(
      (
        projects.getByRole("button", {
          name: /^حذف$|^Delete$/,
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(false);
    fireEvent.click(projects.getByRole("button", { name: /^إلغاء$|^Cancel$/ }));
    expect(projects.getByText("موقع متجر")).toBeTruthy();
  });

  it("deleting a project while evidence is loading leaves no ghost evidence row when the load completes", async () => {
    db.projects = [
      projectRow({ id: "project-a", title: "مشروع محذوف" }),
      projectRow({ id: "project-b", title: "مشروع باقٍ" }),
    ];
    db.skill_evidence = [
      evidenceRow({ id: "evidence-a", project_id: "project-a" }),
      evidenceRow({ id: "evidence-b", project_id: "project-b" }),
    ];
    holdEvidenceSelect();
    render(<ProfileWorkPage />);
    const projects = within(projectsRegion());
    const evidence = within(evidenceRegion());
    expect(await projects.findByText("مشروع محذوف")).toBeTruthy();
    expect(projects.getByText("مشروع باقٍ")).toBeTruthy();

    // Delete project-a before the evidence load completes. The held
    // select still delivers its pre-delete snapshot (both rows),
    // while the db cascade has already removed evidence-a.
    const deletedItem = projects
      .getByText("مشروع محذوف")
      .closest("li") as HTMLElement;
    fireEvent.click(
      within(deletedItem).getByRole("button", { name: /^حذف$|^Delete$/ }),
    );
    expect(
      await within(deletedItem).findByText(
        /تعذر التحقق بعد من روابط الأعمال|Could not verify yet/,
      ),
    ).toBeTruthy();
    fireEvent.click(
      within(deletedItem).getByRole("button", { name: /^حذف$|^Delete$/ }),
    );
    await waitFor(() => expect(projects.queryByText("مشروع محذوف")).toBeNull());
    expect(db.skill_evidence.map((row) => row.id)).toEqual(["evidence-b"]);

    await releaseHeldEvidenceSelect();

    // Only the remaining project's row survives reconciliation: no
    // ghost row for the deleted project, not even with a generic
    // project label.
    expect(await evidence.findByText("مشروع باقٍ")).toBeTruthy();
    expect(evidence.queryByText("مشروع محذوف")).toBeNull();
    expect(evidence.queryByText(/^مشروعي$|^My project$/)).toBeNull();
    expect(evidence.getAllByText("تطوير ويب")).toHaveLength(1);

    // The reported evidence is the reconciled list, so deleting the
    // remaining project warns with its real count.
    const remainingItem = projects
      .getByText("مشروع باقٍ")
      .closest("li") as HTMLElement;
    fireEvent.click(
      within(remainingItem).getByRole("button", { name: /^حذف$|^Delete$/ }),
    );
    expect(
      await within(remainingItem).findByText(
        /ستُحذف معه أيضًا|will be deleted with it/,
      ),
    ).toBeTruthy();
    expect(within(remainingItem).getByText(/\(1\)/)).toBeTruthy();
    fireEvent.click(
      within(remainingItem).getByRole("button", { name: /^إلغاء$|^Cancel$/ }),
    );
  });
});
