import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ProjectsManager from "./ProjectsManager";

// Chainable supabase stub keyed by table, recording write operations.
type Call = {
  table: string;
  op: string;
  payload?: unknown;
  filters: Record<string, string>;
};
const calls: Call[] = [];
let projectsResult: { data: unknown; error: unknown } = {
  data: [],
  error: null,
};
let username: string | null = "owner_name";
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
      chain.maybeSingle = () =>
        Promise.resolve({ data: { username }, error: null });
      chain.single = () => Promise.resolve(writeResult);
      chain.then = (
        resolve: (value: { data: unknown; error: unknown }) => void,
      ) =>
        resolve(
          record.op === "delete"
            ? { data: null, error: null }
            : table === "projects"
              ? projectsResult
              : { data: [], error: null },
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

const draftProject = {
  id: "project-1",
  owner_id: "owner-1",
  title: "موقع متجر",
  description: null,
  url: "https://example.com/shop",
  image_url: null,
  is_published: false,
  created_at: "2026-12-21T00:00:00Z",
  updated_at: "2026-12-21T00:00:00Z",
};

beforeEach(() => {
  calls.length = 0;
  projectsResult = { data: [], error: null };
  username = "owner_name";
  writeResult = { data: draftProject, error: null };
});

describe("ProjectsManager", () => {
  it("degrades honestly when the projects table does not exist yet", async () => {
    projectsResult = {
      data: null,
      error: { code: "PGRST205", message: "schema cache" },
    };
    render(<ProjectsManager />);
    expect(
      await screen.findByText(/غير مفعّل على هذه البيئة|not enabled/),
    ).toBeTruthy();
    expect(
      screen.queryByRole("button", { name: /إضافة مشروع|Add project/ }),
    ).toBeNull();
  });

  it("adds a published project with an https link, scoped to the owner", async () => {
    writeResult = {
      data: { ...draftProject, is_published: true },
      error: null,
    };
    render(<ProjectsManager />);
    fireEvent.click(
      await screen.findByRole("button", { name: /إضافة مشروع|Add project/ }),
    );
    fireEvent.change(screen.getByLabelText(/عنوان المشروع|Project title/), {
      target: { value: "موقع متجر" },
    });
    fireEvent.change(screen.getByLabelText(/رابط العمل|Work URL/), {
      target: { value: "https://example.com/shop" },
    });
    fireEvent.click(
      screen.getByLabelText(/منشور في ملفي العام|Published on my public/),
    );
    fireEvent.click(screen.getByRole("button", { name: /^حفظ$|^Save$/ }));
    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0]).toMatchObject({
      table: "projects",
      op: "insert",
      payload: {
        owner_id: "owner-1",
        title: "موقع متجر",
        url: "https://example.com/shop",
        is_published: true,
      },
    });
    expect(await screen.findByText("موقع متجر")).toBeTruthy();
  });

  it("rejects a non-https link without calling the database", async () => {
    render(<ProjectsManager />);
    fireEvent.click(
      await screen.findByRole("button", { name: /إضافة مشروع|Add project/ }),
    );
    fireEvent.change(screen.getByLabelText(/عنوان المشروع|Project title/), {
      target: { value: "عمل" },
    });
    fireEvent.change(screen.getByLabelText(/رابط العمل|Work URL/), {
      target: { value: "http://example.com/work" },
    });
    fireEvent.click(screen.getByRole("button", { name: /^حفظ$|^Save$/ }));
    expect(
      await screen.findByText(/تعذر تنفيذ العملية|Could not complete/),
    ).toBeTruthy();
    expect(calls).toHaveLength(0);
  });

  it("blocks publishing before a username exists", async () => {
    username = null;
    render(<ProjectsManager />);
    fireEvent.click(
      await screen.findByRole("button", { name: /إضافة مشروع|Add project/ }),
    );
    fireEvent.change(screen.getByLabelText(/عنوان المشروع|Project title/), {
      target: { value: "عمل" },
    });
    fireEvent.click(
      screen.getByLabelText(/منشور في ملفي العام|Published on my public/),
    );
    fireEvent.click(screen.getByRole("button", { name: /^حفظ$|^Save$/ }));
    expect(
      await screen.findByText(/أكمل اسم المستخدم|Complete your username/),
    ).toBeTruthy();
    expect(calls).toHaveLength(0);
  });

  it("toggles publish state and deletes only after confirmation", async () => {
    projectsResult = { data: [draftProject], error: null };
    writeResult = {
      data: { ...draftProject, is_published: true },
      error: null,
    };
    render(<ProjectsManager />);
    fireEvent.click(await screen.findByRole("button", { name: /مسودة|Draft/ }));
    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0]).toMatchObject({
      table: "projects",
      op: "update",
      payload: { is_published: true },
      filters: { id: "project-1", owner_id: "owner-1" },
    });

    fireEvent.click(screen.getByRole("button", { name: /^حذف$|^Delete$/ }));
    expect(calls).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: /^حذف$|^Delete$/ }));
    await waitFor(() => expect(calls).toHaveLength(2));
    expect(calls[1]).toMatchObject({
      table: "projects",
      op: "delete",
      filters: { id: "project-1", owner_id: "owner-1" },
    });
    await waitFor(() => expect(screen.queryByText("موقع متجر")).toBeNull());
  });
});
