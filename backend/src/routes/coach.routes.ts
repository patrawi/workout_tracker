// src/routes/coach.routes.ts

import { t } from "elysia";
import { routeHandler, routeHandlerCtx } from "../lib/route-handler";
import { fail, ok } from "../lib/api";
import { getErrorMessage, getErrorStatusCode } from "../lib/errors";
import type { AppContext } from "../context";
import type { CoachThreadStreamEvent } from "../services/coach.service";

function respondError(error: unknown, set: any) {
  set.status = getErrorStatusCode(error);
  return fail(getErrorMessage(error));
}

function parseOptionalNumber(value: unknown): number | undefined {
  if (value === undefined || value === null || value === "") return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

const planExerciseSchema = t.Object({
  position: t.Number(),
  exercise_name: t.String(),
  is_bodyweight: t.Boolean(),
  target_weight: t.Union([t.Number(), t.Null()]),
  sets: t.Number(),
  rep_low: t.Number(),
  rep_high: t.Number(),
  rpe_low: t.Number(),
  rpe_high: t.Number(),
  exercise_role: t.Union([t.Literal("compound"), t.Literal("isolation")]),
  progression_ladder: t.Union([
    t.Literal("double_12"),
    t.Literal("double_15"),
    t.Literal("bodyweight_high_rep"),
  ]),
  notes: t.String(),
});

export function registerCoachRoutes(app: any, ctx: AppContext): void {
  const { coachService } = ctx;

  app
    .post(
      "/coach/chat",
      routeHandlerCtx(async ({ body, user_id }: any) => {
        return await coachService.chat(body.messages, user_id);
      }),
      {
        body: t.Object({
          messages: t.Array(
            t.Object({
              role: t.Union([t.Literal("user"), t.Literal("coach")]),
              text: t.String(),
            })
          ),
        }),
      }
    )
    .post(
      "/coach/chat/stream",
      ({ body, user_id }: { body: { messages: { role: "user" | "coach"; text: string }[] }; user_id?: number }) => {
        const encoder = new TextEncoder();
        const stream = new ReadableStream({
          async start(controller) {
            const send = (obj: unknown) =>
              controller.enqueue(encoder.encode(`data: ${JSON.stringify(obj)}\n\n`));
            try {
              for await (const delta of coachService.chatStream(body.messages, user_id)) {
                send(delta);
              }
              send({ done: true });
            } catch (err) {
              send({ error: String(err) });
            } finally {
              controller.close();
            }
          },
        });
        return new Response(stream, {
          headers: {
            "Content-Type": "text/event-stream",
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
          },
        });
      },
      {
        body: t.Object({
          messages: t.Array(
            t.Object({
              role: t.Union([t.Literal("user"), t.Literal("coach")]),
              text: t.String(),
            })
          ),
        }),
      }
    )
    // ── Coach Chat History (PAT-64) ──
    .get(
      "/coach/threads",
      routeHandlerCtx(async ({ query, user_id }: any) => {
        return await coachService.listThreads(user_id ?? 1, {
          limit: parseOptionalNumber(query?.limit),
          offset: parseOptionalNumber(query?.offset),
        });
      })
    )
    .get(
      "/coach/threads/:id",
      async ({ params, user_id, set }: any) => {
        try {
          return ok(await coachService.getThread(params.id, user_id ?? 1));
        } catch (error) {
          return respondError(error, set);
        }
      },
      { params: t.Object({ id: t.String() }) }
    )
    .delete(
      "/coach/threads/:id",
      async ({ params, user_id, set }: any) => {
        try {
          return ok(await coachService.deleteThread(params.id, user_id ?? 1));
        } catch (error) {
          return respondError(error, set);
        }
      },
      { params: t.Object({ id: t.String() }) }
    )
    .post(
      "/coach/threads/import",
      async ({ body, user_id, set }: any) => {
        try {
          return ok(await coachService.importThreads(user_id ?? 1, body.sessions));
        } catch (error) {
          return respondError(error, set);
        }
      },
      {
        body: t.Object({
          sessions: t.Array(t.Any()),
        }),
      }
    )
    .post(
      "/coach/threads/stream",
      async ({ body, user_id, set }: any) => {
        let turn;
        try {
          turn = await coachService.startThreadTurn({
            userId: user_id ?? 1,
            threadId: typeof body.thread_id === "string" ? body.thread_id : undefined,
            message: body.message,
          });
        } catch (error) {
          return respondError(error, set);
        }

        const encoder = new TextEncoder();
        let closed = false;

        const stream = new ReadableStream({
          start(controller) {
            const safeEmit = (event: CoachThreadStreamEvent) => {
              if (closed) return;
              try {
                controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
              } catch {
                // Client disconnected mid-write: stop enqueueing, but never
                // abort runStream — it persists the completed reply itself.
                closed = true;
              }
            };

            // Detached: the generation + Postgres persistence outlive the HTTP
            // response if the browser refreshes or closes the tab mid-stream.
            void turn
              .runStream(safeEmit)
              .catch(() => {
                // runStream handles its own errors; keep the stream closable.
              })
              .finally(() => {
                if (closed) return;
                try {
                  controller.close();
                } catch {
                  closed = true;
                }
              });
          },
          cancel() {
            closed = true;
          },
        });

        return new Response(stream, {
          headers: {
            "Content-Type": "text/event-stream",
            "Cache-Control": "no-cache",
            Connection: "keep-alive",
          },
        });
      },
      {
        body: t.Object({
          thread_id: t.Optional(t.String()),
          message: t.String(),
        }),
      }
    )
    .get(
      "/coach/plan",
      routeHandlerCtx(async ({ user_id }: any) => {
        return await coachService.getPlan(user_id);
      })
    )
    .put(
      "/coach/plan",
      routeHandlerCtx(async ({ body, user_id }: any) => {
        return await coachService.savePlan(user_id, body.day_type, body.exercises);
      }),
      {
        body: t.Object({
          day_type: t.String(),
          exercises: t.Array(planExerciseSchema),
        }),
      }
    )

    // ── Coach Knowledge ──
    .get(
      "/coach/knowledge",
      routeHandler(async () => {
        return await coachService.listKnowledge();
      })
    )
    .post(
      "/coach/knowledge",
      routeHandlerCtx(async ({ body }) => {
        return await coachService.addKnowledge(body.title, body.body);
      }),
      {
        body: t.Object({ title: t.String(), body: t.String() }),
      }
    )
    .put(
      "/coach/knowledge/:id",
      routeHandlerCtx(async ({ params, body }) => {
        return await coachService.updateKnowledge(Number(params.id), { title: body.title, body: body.body });
      }),
      {
        params: t.Object({ id: t.String() }),
        body: t.Object({ title: t.Optional(t.String()), body: t.Optional(t.String()) }),
      }
    )
    .delete(
      "/coach/knowledge/:id",
      routeHandlerCtx(async ({ params }) => {
        await coachService.deleteKnowledge(Number(params.id));
        return { ok: true };
      }),
      {
        params: t.Object({ id: t.String() }),
      }
    )
    .put(
      "/coach/knowledge/reorder",
      routeHandlerCtx(async ({ body }) => {
        await coachService.reorderKnowledge(body.ids);
        return { ok: true };
      }),
      {
        body: t.Object({ ids: t.Array(t.Number()) }),
      }
    );
}
