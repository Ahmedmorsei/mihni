import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import PostOwnerControls from "./PostOwnerControls";

// Chainable supabase stub recording the final operation.
const calls: Array<{ op: string; payload?: unknown; filters: Record<string, string> }> = [];
let currentUserId: string | null = "author-1";
let updateResult: { data: unknown; error: unknown } = {
  data: { id: "post-1", body: "edited body" },
  error: null,
};

vi.mock("@/lib/supabaseClient", () => ({
  supabase: {
    auth: {
      getUser: () =>
        Promise.resolve({
          data: { user: currentUserId ? { id: currentUserId } : null },
        }),
    },
    from: () => {
      const record: (typeof calls)[number] = { op: "", filters: {} };
      const chain = {
        update: (payload: unknown) => {
          record.op = "update";
          record.payload = payload;
          calls.push(record);
          return chain;
        },
        delete: () => {
          record.op = "delete";
          calls.push(record);
          return chain;
        },
        eq: (column: string, value: string) => {
          record.filters[column] = value;
          return chain;
        },
        select: () => chain,
        maybeSingle: () =>
          Promise.resolve(
            record.op === "update" ? updateResult : { data: { id: "post-1" }, error: null }
          ),
      };
      return chain;
    },
  },
}));
vi.mock("@/lib/auth/AuthContext", () => ({
  useAuth: () => ({
    user: currentUserId ? { id: currentUserId } : null,
    profile: null,
    refreshProfile: async () => {},
  }),
}));
vi.mock("@/lib/postMedia", () => ({
  removePostMediaObjects: vi.fn().mockResolvedValue(undefined),
}));

const props = { postId: "post-1", authorId: "author-1", body: "original body" };

beforeEach(() => {
  calls.length = 0;
  currentUserId = "author-1";
  updateResult = { data: { id: "post-1", body: "edited body" }, error: null };
});

describe("PostOwnerControls", () => {
  it("renders nothing for a non-author", async () => {
    currentUserId = "someone-else";
    const { container } = render(<PostOwnerControls {...props} />);
    await waitFor(() => expect(container.firstChild).toBeNull());
    expect(screen.queryAllByRole("button")).toHaveLength(0);
  });

  it("edits only the body, scoped to the author's own row", async () => {
    const onEdited = vi.fn();
    render(<PostOwnerControls {...props} onEdited={onEdited} />);
    fireEvent.click(await screen.findByRole("button", { name: /Edit|تعديل/ }));
    const textarea = screen.getByLabelText(/Post text|نص المنشور/);
    fireEvent.change(textarea, { target: { value: "  edited body  " } });
    fireEvent.click(screen.getByRole("button", { name: /Save changes|حفظ التعديل/ }));
    await waitFor(() => expect(onEdited).toHaveBeenCalledWith("edited body"));
    expect(calls).toHaveLength(1);
    expect(calls[0].op).toBe("update");
    expect(calls[0].payload).toEqual({ body: "edited body" });
    expect(calls[0].filters).toEqual({ id: "post-1", author_id: "author-1" });
  });

  it("rejects an empty edit without calling the database", async () => {
    render(<PostOwnerControls {...props} />);
    fireEvent.click(await screen.findByRole("button", { name: /Edit|تعديل/ }));
    fireEvent.change(screen.getByLabelText(/Post text|نص المنشور/), {
      target: { value: "   " },
    });
    fireEvent.click(screen.getByRole("button", { name: /Save changes|حفظ التعديل/ }));
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(calls).toHaveLength(0);
  });

  it("shows an honest error when the update is refused (e.g. RLS/migration pending)", async () => {
    updateResult = { data: null, error: { message: "permission denied" } };
    const onEdited = vi.fn();
    render(<PostOwnerControls {...props} onEdited={onEdited} />);
    fireEvent.click(await screen.findByRole("button", { name: /Edit|تعديل/ }));
    fireEvent.click(screen.getByRole("button", { name: /Save changes|حفظ التعديل/ }));
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(onEdited).not.toHaveBeenCalled();
  });

  it("deletes only after explicit confirmation, scoped to the author", async () => {
    const onDeleted = vi.fn();
    render(<PostOwnerControls {...props} onDeleted={onDeleted} />);
    fireEvent.click(await screen.findByRole("button", { name: /^(Delete|حذف)$/ }));
    expect(calls).toHaveLength(0);
    fireEvent.click(screen.getByRole("button", { name: /Confirm delete|تأكيد الحذف/ }));
    await waitFor(() => expect(onDeleted).toHaveBeenCalledTimes(1));
    expect(calls[0].op).toBe("delete");
    expect(calls[0].filters).toEqual({ id: "post-1", author_id: "author-1" });
  });
});
