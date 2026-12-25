// src/routes/workouts.routes.ts

import { t } from "elysia";
import { routeHandler, routeHandlerCtx } from "../lib/route-handler";
import { ValidationError } from "../lib/errors";
import { isValidDateString, parseNumericId, isNonEmptyString } from "../lib/validation";
import { DEFAULT_WORKOUT_LIMIT, SESSION_TYPES } from "../constants";
import type { AppContext } from "../context";

export function registerWorkoutRoutes(app: any, ctx: AppContext): void {
  const { workoutService, gymsService } = ctx;

  app
    .get("/workouts", routeHandler(async ({ user_id }: any) => {
      return await workoutService.getRecent(DEFAULT_WORKOUT_LIMIT, user_id);
    }))
    .post("/workouts", routeHandlerCtx(async ({ body, user_id }: any) => {
      const { created_at, session_id, ...item } = body;
      return await workoutService.create(item, created_at, session_id, user_id);
    }), {
      body: t.Object({
        exercise_name: t.String(),
        weight: t.Optional(t.Number()),
        reps: t.Optional(t.Number()),
        rpe: t.Optional(t.Number()),
        is_bodyweight: t.Optional(t.Boolean()),
        is_assisted: t.Optional(t.Boolean()),
        pain: t.Optional(t.Boolean()),
        variant_details: t.Optional(t.String()),
        notes_thai: t.Optional(t.String()),
        notes_english: t.Optional(t.String()),
        tags: t.Optional(t.Array(t.String())),
        muscle_group: t.Optional(t.String()),
        created_at: t.Optional(t.String()),
        session_id: t.Optional(t.Number()),
      }),
    })
    .get("/workouts/dates", routeHandler(async ({ user_id }: any) => {
      return await workoutService.getDates(user_id);
    }))
    .get("/workouts/latest-by-exercise", routeHandler(async ({ user_id }: any) => {
      return await workoutService.getLatestByExercise(user_id);
    }))
    .get("/workouts/date/:date", routeHandlerCtx(async ({ params, user_id }: any) => {
      if (!isValidDateString(params.date)) {
        throw new ValidationError("Invalid date format. Use YYYY-MM-DD.");
      }
      return await workoutService.getByDate(params.date, user_id);
    }))
    .post("/parse", routeHandlerCtx(async ({ body }: any) => {
      if (!isNonEmptyString(body.raw_text)) {
        throw new ValidationError("raw_text cannot be empty.");
      }
      return await workoutService.parseWorkoutText(body.raw_text);
    }), {
      body: t.Object({ raw_text: t.String() }),
    })
    .post("/confirm", routeHandlerCtx(async ({ body, user_id }: any) => {
      // Resolve the gym reference (owned id, else name matched-or-created) so
      // every confirmed session is linked to a gyms row; the resolved name is
      // snapshotted into the legacy gym_profile string, keeping the display
      // chip correct even when the client only sends gym_id.
      const gym = await gymsService.resolveForSession(
        body.activity?.gym_id,
        body.activity?.gym_profile,
        user_id
      );
      const activity = {
        ...body.activity,
        ...(gym ? { gym_id: gym.id, gym_profile: gym.name } : {}),
      };
      return await workoutService.confirmSession(
        body.raw_text,
        body.items,
        body.created_at,
        activity,
        user_id
      );
    }), {
      body: t.Object({
        raw_text: t.String(),
        created_at: t.String(),
        items: t.Array(t.Object({
          exercise_name: t.String(),
          weight: t.Number(),
          reps: t.Number(),
          rpe: t.Number(),
          is_bodyweight: t.Boolean(),
          is_assisted: t.Boolean(),
          pain: t.Optional(t.Boolean()),
          variant_details: t.String(),
          notes_thai: t.String(),
          notes_english: t.String(),
          tags: t.Array(t.String()),
          muscle_group: t.String(),
          input_unit: t.Optional(t.Union([t.Literal("kg"), t.Literal("lb")])),
          input_weight: t.Optional(t.Number()),
        })),
        activity: t.Optional(t.Object({
          walked_10k: t.Boolean(),
          did_liss: t.Boolean(),
          did_stretch: t.Boolean(),
          notes: t.String(),
          session_type: t.Optional(t.Union(SESSION_TYPES.map((s) => t.Literal(s)))),
          gym_profile: t.Optional(t.String()),
          gym_id: t.Optional(t.Number()),
        })),
      }),
    })
    .patch("/workouts/:id", routeHandlerCtx(async ({ params, body, user_id }: any) => {
      const id = parseNumericId(params.id);
      if (id === null) {
        throw new ValidationError("Invalid workout id.");
      }
      const updated = await workoutService.update(id, body, user_id);
      if (!updated) {
        throw new ValidationError("Workout not found or no fields to update.");
      }
      return updated;
    }), {
      body: t.Object({
        exercise_name: t.Optional(t.String()),
        weight: t.Optional(t.Number()),
        reps: t.Optional(t.Number()),
        rpe: t.Optional(t.Number()),
        is_bodyweight: t.Optional(t.Boolean()),
        is_assisted: t.Optional(t.Boolean()),
        pain: t.Optional(t.Boolean()),
        variant_details: t.Optional(t.String()),
        notes_thai: t.Optional(t.String()),
        notes_english: t.Optional(t.String()),
        tags: t.Optional(t.Array(t.String())),
      }),
    })
    .delete("/workouts/:id", routeHandlerCtx(async ({ params, user_id }: any) => {
      const id = parseNumericId(params.id);
      if (id === null) {
        throw new ValidationError("Invalid workout id.");
      }
      const deleted = await workoutService.delete(id, user_id);
      if (!deleted) {
        throw new ValidationError("Workout not found.");
      }
      return { deleted: true };
    }));
}
