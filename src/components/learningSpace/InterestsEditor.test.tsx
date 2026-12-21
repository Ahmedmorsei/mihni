import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";
import { vi } from "vitest";
import InterestsEditor from "./InterestsEditor";

// Chainable supabase stub: per-table rows, recorded writes, and a
// switchable failure for the user_interests table (missing migration).
type Result = { data: unknown; error: { code?: string; message?: string } | null };
const writes: Array<{ table: string; op: string; payload?: unknown; filters: Record<string, string> }> = [];
let interestRows: Array<{ user_id: string; topic: string; created_at: string }> = [];
let interestsError: Result["error"] = null;
let writeError: Result["error"] = null;

function resultFor(table: string, op: string): Result {
  if (table === "user_interests") {
    if (op === "select") return { data: interestRows, error: interestsError };
    return { data: null, error: writeError };
  }
  if (table === "skills") {
    return {
      data: [
        { name: "تصميم واجهات", category: "تصميم" },
        { name: "نجارة", category: "حرف" },
      ],
      error: null,
    };
  }
  if (table === "content_series") {
    return { data: [{ category: "تسويق" }, { category: "تصميم" }], error: null };
  }
  return { data: [], error: null };
}

vi.mock("@/lib/supabaseClient", () => ({
  supabase: {
    from: (table: string) => {
      const record: (typeof writes)[number] = { table, op: "select", filters: {} };
      const chain = {
        select: () => chain,
        insert: (payload: unknown) => {
          record.op = "insert";
          record.payload = payload;
          writes.push(record);
          return chain;
        },
        delete: () => {
          record.op = "delete";
          writes.push(record);
          return chain;
        },
        eq: (column: string, value: string) => {
          record.filters[column] = value;
          return chain;
        },
        order: () => chain,
        limit: () => chain,
        then: (resolve: (value: Result) => void) =>
          resolve(resultFor(table, record.op)),
      };
      return chain;
    },
  },
}));
vi.mock("@/lib/auth/AuthContext", () => {
  // Stable identity like the real provider; a fresh object per render
  // would retrigger useInterests' effect forever.
  const user = { id: "user-1" };
  return {
    useAuth: () => ({ user, profile: null, refreshProfile: async () => {} }),
  };
});

const row = (topic: string) => ({
  user_id: "user-1",
  topic,
  created_at: "2026-12-21T00:00:00Z",
});

beforeEach(() => {
  writes.length = 0;
  interestRows = [];
  interestsError = null;
  writeError = null;
});

describe("InterestsEditor", () => {
  it("adds a typed interest immediately and persists it", async () => {
    render(<InterestsEditor />);
    const input = await screen.findByLabelText(/أضف اهتمامًا/);
    await userEvent.type(input, "  برمجة   ويب ");
    await userEvent.click(screen.getByRole("button", { name: "إضافة" }));
    expect(await screen.findByText("برمجة ويب")).toBeInTheDocument();
    expect(screen.getByText("1/12")).toBeInTheDocument();
    expect(writes).toContainEqual({
      table: "user_interests",
      op: "insert",
      payload: { user_id: "user-1", topic: "برمجة ويب" },
      filters: {},
    });
  });

  it("suggests only real skills/categories and adds on tap", async () => {
    interestRows = [row("تصميم")];
    render(<InterestsEditor />);
    // Skill name + series category appear; the already-chosen
    // category does not repeat as a suggestion.
    const skill = await screen.findByRole("button", { name: "إضافة: تصميم واجهات" });
    expect(screen.getByRole("button", { name: "إضافة: تسويق" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "إضافة: تصميم" })).toBeNull();
    await userEvent.click(skill);
    expect(await screen.findByText("2/12")).toBeInTheDocument();
    expect(writes.at(-1)?.payload).toEqual({ user_id: "user-1", topic: "تصميم واجهات" });
  });

  it("removes immediately and reverts when the delete fails", async () => {
    interestRows = [row("نجارة")];
    render(<InterestsEditor />);
    await userEvent.click(await screen.findByRole("button", { name: "إزالة: نجارة" }));
    await waitFor(() => expect(screen.queryByText("نجارة", { selector: "span" })).toBeNull());
    expect(writes.at(-1)).toMatchObject({
      op: "delete",
      filters: { user_id: "user-1", topic: "نجارة" },
    });
  });

  it("restores the chip and shows an error when a write fails", async () => {
    interestRows = [row("نجارة")];
    writeError = { code: "42501", message: "permission denied" };
    render(<InterestsEditor />);
    await userEvent.click(await screen.findByRole("button", { name: "إزالة: نجارة" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("تعذر تحميل الاهتمامات.");
    expect(screen.getByText("نجارة")).toBeInTheDocument();
  });

  it("enforces the 12-interest limit", async () => {
    interestRows = Array.from({ length: 12 }, (_, i) => row(`موضوع ${i + 1}`));
    render(<InterestsEditor />);
    expect(await screen.findByText("يمكنك اختيار 12 اهتمامًا كحد أقصى.")).toBeInTheDocument();
    expect(screen.queryByLabelText(/أضف اهتمامًا/)).toBeNull();
  });

  it("degrades honestly when the migration is missing", async () => {
    interestsError = { code: "PGRST205", message: "table not in schema cache" };
    render(<InterestsEditor />);
    expect(
      await screen.findByText("الاهتمامات غير مفعّلة على هذه البيئة بعد."),
    ).toBeInTheDocument();
    expect(screen.queryByLabelText(/أضف اهتمامًا/)).toBeNull();
  });
});
