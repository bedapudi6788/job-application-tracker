import { createMemoryHistory } from "@tanstack/react-router";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { App } from "../App";
import { makeRouter } from "../router";
import { mockApi, row, WORKFLOW } from "../test/mockApi";

const MOVE = "/api/v1/applications/a1/move";
const FEEDBACK = "/api/v1/applications/a1/rejection-feedback";

const detail = (overrides: Record<string, unknown> = {}) => ({
  ...row(),
  events: [],
  contacts: [],
  documents: [],
  duplicates: [],
  allowed_next: ["screen", "rejected"],
  suggested_next: ["screen", "rejected"],
  can_undo: false,
  ...overrides,
});

/** The application's page, with the calls it makes. */
function show(app: Record<string, unknown>, workflow: unknown = WORKFLOW) {
  const calls = mockApi({
    "/api/v1/workflow": workflow,
    "GET /api/v1/applications/a1": app,
    [`POST ${MOVE}`]: app,
    [`PUT ${FEEDBACK}`]: app,
    "/api/v1/interviews": [],
    "/api/v1/offers": [],
    "/api/v1/todos": [],
    "/api/v1/notes": [],
    "/api/v1/links": [],
    "/api/v1/attachments": [],
    "/api/v1/contacts": [],
    "/api/v1/roles": [],
    "/api/v1/documents": [],
    "/api/v1/health": {},
  });
  render(<App router={makeRouter(createMemoryHistory({ initialEntries: ["/applications/a1"] }))} />);
  return calls;
}

async function openMove(stage = "Rejected") {
  fireEvent.click(await screen.findByRole("button", { name: /Move to/ }));
  fireEvent.click(await screen.findByRole("menuitem", { name: stage }));
  return screen.findByRole("dialog", { name: `Move to ${stage}` });
}

const sent = (calls: ReturnType<typeof mockApi>, path: string) => calls.find((c) => c.path === path)?.body;

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("moving to Rejected", () => {
  it("sends the feedback as written, once confirmed", async () => {
    const calls = show(detail());
    const dialog = await openMove();
    expect(sent(calls, MOVE)).toBeUndefined();
    fireEvent.change(within(dialog).getByLabelText("Their feedback (optional)"), {
      target: { value: " Wanted more Go.\n" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Move to Rejected" }));
    await waitFor(() =>
      expect(sent(calls, MOVE)).toEqual({
        to_stage: "rejected",
        note: null,
        rejection_feedback: " Wanted more Go.\n",
      }),
    );
  });

  it("leaves the field out when there's none, before or now", async () => {
    const calls = show(detail()); // an older server sends no rejection_feedback at all
    const dialog = await openMove();
    fireEvent.click(within(dialog).getByRole("button", { name: "Move to Rejected" }));
    await waitFor(() => expect(sent(calls, MOVE)).toEqual({ to_stage: "rejected", note: null }));
  });

  it("starts with earlier feedback, and emptying it clears it", async () => {
    const calls = show(detail({ rejection_feedback: "First time round" }));
    const dialog = await openMove();
    const box = within(dialog).getByLabelText("Their feedback (optional)");
    expect(box).toHaveValue("First time round");
    fireEvent.change(box, { target: { value: "" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Move to Rejected" }));
    await waitFor(() => expect(sent(calls, MOVE)).toMatchObject({ rejection_feedback: "" }));
  });

  it("goes by the stage's id, and says its name", async () => {
    const stages = WORKFLOW.stages.map((s) => (s.id === "rejected" ? { ...s, name: "Turned down" } : s));
    show(detail(), { ...WORKFLOW, stages });
    const dialog = await openMove("Turned down");
    expect(within(dialog).getByRole("button", { name: "Move to Turned down" })).toBeInTheDocument();
  });
});

describe("the feedback on an application", () => {
  it("isn't there for one that has none and isn't rejected", async () => {
    show(detail({ rejection_feedback: null }));
    await screen.findByRole("button", { name: /Move to/ });
    expect(screen.queryByText("Rejection feedback")).not.toBeInTheDocument();
  });

  it("still shows once the application has been reopened, and saves an edit", async () => {
    const calls = show(detail({ rejection_feedback: "Wanted more Go." }));
    expect(await screen.findByText("Wanted more Go.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Edit rejection feedback" }));
    const dialog = await screen.findByRole("dialog", { name: "Edit rejection feedback" });
    fireEvent.change(within(dialog).getByLabelText("Their feedback"), { target: { value: "Edited" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(sent(calls, FEEDBACK)).toEqual({ feedback: "Edited" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("keeps what you're typing when a refresh fails", async () => {
    const app = detail({ stage: "rejected", rejection_feedback: null });
    show(app);
    fireEvent.click(await screen.findByRole("button", { name: "Add rejection feedback" }));
    const box = within(await screen.findByRole("dialog")).getByLabelText("Their feedback");
    fireEvent.change(box, { target: { value: "Half written" } });
    let refused = 0;
    vi.stubGlobal("fetch", async () => {
      refused += 1;
      throw new TypeError("Failed to fetch");
    });
    const now = Date.now();
    vi.spyOn(Date, "now").mockImplementation(() => now + 60_000); // it's stale by now
    window.dispatchEvent(new Event("visibilitychange")); // back from your email
    await waitFor(() => expect(refused).toBeGreaterThan(0));
    // Past the retries (1, 2 and 4 seconds), when the refresh gives up.
    await new Promise((done) => setTimeout(done, 7_500));
    expect(box).toBeInTheDocument();
    expect(box).toHaveValue("Half written");
  }, 15_000);
});
