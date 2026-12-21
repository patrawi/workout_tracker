import { test, expect, ok } from "./fixtures";
import type { Route } from "@playwright/test";

// Coach chat now streams over the persisted-thread endpoint
// (POST /api/coach/threads/stream) and loads threads from Postgres via
// GET /api/coach/threads and GET /api/coach/threads/:id. The mock SSE body
// mirrors the server's frames: { type: "thread" } first, then content chunks,
// then { done: true }.

const THREAD_ID = "11111111-1111-4111-8111-111111111111";
const NOW = "2026-01-01T00:00:00.000Z";

const threadSummary = {
  id: THREAD_ID,
  title: "Should I add weight?",
  message_count: 2,
  created_at: NOW,
  updated_at: NOW,
};

const threadDetail = {
  thread: threadSummary,
  messages: [
    { id: 1, role: "user", text: "Should I add weight?", status: "complete", created_at: NOW },
    {
      id: 2,
      role: "coach",
      text: "Add 2.5kg next session.",
      status: "complete",
      created_at: NOW,
    },
  ],
};

function sseBody(frames: unknown[]): string {
  return frames.map((frame) => `data: ${JSON.stringify(frame)}`).join("\n\n") + "\n\n";
}

test("coach chat renders the streamed reply and updates the thread URL", async ({
  authedPage: page,
}) => {
  await page.route("**/api/coach/threads**", (route: Route) => {
    const request = route.request();
    const url = new URL(request.url());
    const method = request.method();

    if (method === "POST" && url.pathname === "/api/coach/threads/stream") {
      return route.fulfill({
        status: 200,
        contentType: "text/event-stream",
        body: sseBody([
          {
            type: "thread",
            thread: threadSummary,
            user_message_id: 1,
            assistant_message_id: 2,
          },
          { type: "content", text: "Add " },
          { type: "content", text: "2.5kg " },
          { type: "content", text: "next session." },
          { done: true },
        ]),
      });
    }

    if (method === "GET" && url.pathname === "/api/coach/threads") {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(ok({ threads: [threadSummary], hasMore: false })),
      });
    }

    if (method === "GET" && url.pathname === `/api/coach/threads/${THREAD_ID}`) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(ok(threadDetail)),
      });
    }

    if (method === "POST" && url.pathname === "/api/coach/threads/import") {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(ok({ imported: 0 })),
      });
    }

    return route.continue();
  });

  await page.goto("/coach");

  // Default tab is Chat. Type a message and send.
  await page.getByPlaceholder(/Ask your coach/).fill("Should I add weight?");
  await page.getByRole("button", { name: "Send message" }).click();

  // The thread event updates the URL immediately; the streamed reply renders.
  await expect(page).toHaveURL(new RegExp(`/coach\\?chat=${THREAD_ID}`));
  await expect(page.getByText("Add 2.5kg next session.")).toBeVisible();
});
