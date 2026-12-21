import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import EvidenceManager from "./EvidenceManager";

// Chainable supabase stub keyed by table, recording write operations.
type Call = {
  table: string;
  op: string;
  payload?: unknown;
  filters: Record<string, string>;
};
const calls: Call[] = [];
let tableResults: Record<string, { data: unknown; error: unknown }> = {};
let writeResult: { data: unknown; error: unknown } = {
  data: null,
  error: null,
};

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
      chain.insert = (payload: unknown) => {
        record.op = "insert";
        record.payload = payload;
        calls.push(record);
        return chain;
      };
      chain.update = (payload: unknown) => {
        record.op = "update";
        record.payload = payload;
        calls.push(record);
        return chain;
      };
      chain.delete = () => {
        record.op = "delete";
        calls.push(record);
        return chain;
      };
      chain.single = () => Promise.resolve(writeResult);
      chain.then = (
        resolve: (value: { data: unknown; error: unknown }) => void,
      ) =>
        resolve(
          record.op === "delete"
            ? { data: null, error: null }
            : (tableResults[table] ?? { data: [], error: null }),
        );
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

const evidenceRow = {
  id: "evidence-1",
  owner_id: "owner-1",
  skill_id: "skill-1",
  project_id: "project-1",
  post_id: null,
  note: null,
  is_published: false,
  created_at: "2026-12-21T00:00:00Z",
};

beforeEach(() => {
  calls.length = 0;
  tableResults = {
    skill_evidence: { data: [], error: null },
    profile_skills: { data: [{ skill_id: "skill-1" }], error: null },
    projects: {
      data: [{ id: "project-1", title: "موقع متجر", is_published: true }],
      error: null,
    },
    posts: {
      data: [
        {
          id: "post-1",
          body: "شرح عن بناء المتاجر",
          created_at: "2026-12-20T00:00:00Z",
        },
      ],
      error: null,
    },
    skills: { data: [{ id: "skill-1", name: "تطوير ويب" }], error: null },
  };
  writeResult = { data: evidenceRow, error: null };
});

describe("EvidenceManager", () => {
  it("degrades honestly when the evidence table does not exist yet", async () => {
    tableResults.skill_evidence = {
      data: null,
      error: { code: "PGRST205", message: "schema cache" },
    };
    render(<EvidenceManager />);
    expect(
      await screen.findByText(/غير مفعّلة على هذه البيئة|not enabled/),
    ).toBeTruthy();
  });

  it("states plainly that links are not verification", async () => {
    render(<EvidenceManager />);
    expect(
      await screen.findByText(/ليست تحققًا|not verification/),
    ).toBeTruthy();
  });

  it("adds evidence for an own profile skill with exactly one project target", async () => {
    render(<EvidenceManager />);
    fireEvent.click(
      await screen.findByRole("button", {
        name: /إضافة رابط عمل|Add work link/,
      }),
    );
    // Only the owner's profile_skills are offered.
    const skillSelect = screen.getByLabelText(/^المهارة$|^Skill$/);
    expect(skillSelect.querySelectorAll("option")).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: /^حفظ$|^Save$/ }));
    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0]).toMatchObject({
      table: "skill_evidence",
      op: "insert",
      payload: {
        owner_id: "owner-1",
        skill_id: "skill-1",
        project_id: "project-1",
        post_id: null,
        is_published: false,
      },
    });
  });

  it("adds evidence with exactly one post target when post is chosen", async () => {
    writeResult = {
      data: { ...evidenceRow, project_id: null, post_id: "post-1" },
      error: null,
    };
    render(<EvidenceManager />);
    fireEvent.click(
      await screen.findByRole("button", {
        name: /إضافة رابط عمل|Add work link/,
      }),
    );
    fireEvent.click(screen.getByLabelText(/^منشوري$|^My post$/));
    fireEvent.click(screen.getByRole("button", { name: /^حفظ$|^Save$/ }));
    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0].payload).toMatchObject({
      skill_id: "skill-1",
      project_id: null,
      post_id: "post-1",
    });
  });

  it("asks for a profile skill first when the owner has none", async () => {
    tableResults.profile_skills = { data: [], error: null };
    tableResults.skills = { data: [], error: null };
    render(<EvidenceManager />);
    expect(
      await screen.findByText(
        /أضف مهارة واحدة على الأقل|Add at least one skill/,
      ),
    ).toBeTruthy();
    expect(
      screen.queryByRole("button", { name: /إضافة رابط عمل|Add work link/ }),
    ).toBeNull();
  });

  it("toggles publish state scoped to the owner", async () => {
    tableResults.skill_evidence = { data: [evidenceRow], error: null };
    writeResult = {
      data: { ...evidenceRow, is_published: true },
      error: null,
    };
    render(<EvidenceManager />);
    fireEvent.click(await screen.findByRole("button", { name: /مسودة|Draft/ }));
    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0]).toMatchObject({
      table: "skill_evidence",
      op: "update",
      payload: { is_published: true },
      filters: { id: "evidence-1", owner_id: "owner-1" },
    });
  });
});
