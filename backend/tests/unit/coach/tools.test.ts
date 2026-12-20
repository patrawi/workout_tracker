import { describe, expect, mock, test } from "bun:test";
import { buildCoachTools } from "../../../src/coach/tools";

function workout(exercise_name: string, muscle_group: string) {
    return {
        exercise_name,
        muscle_group,
        weight: 50,
        reps: 10,
        rpe: 8,
        is_bodyweight: false,
    };
}

function session(created_at: string, muscle_group: string) {
    return {
        session_id: Number(created_at.replaceAll("-", "")),
        created_at,
        session_type: "working",
        gym_profile: "GymA",
        workouts: [workout(`${muscle_group} movement`, muscle_group)],
    };
}

function createDeps() {
    return {
        analyticsService: {
            getVolume: mock(async () => []),
            getVolumeTrend: mock(async () => []),
        },
        nutritionService: {
            getDates: mock(async () => []),
            getByDate: mock(async () => []),
        },
        bodyweightService: {
            getLogs: mock(async () => []),
        },
        profileService: {},
        coachPlanRepo: {
            getAll: mock(async () => [
                {
                    id: 1,
                    day_type: "Push",
                    position: 1,
                    exercise_name: "Bench Press",
                    is_bodyweight: false,
                    target_weight: 100,
                    sets: 3,
                    rep_low: 8,
                    rep_high: 10,
                    rpe_low: 8,
                    rpe_high: 9,
                    exercise_role: "compound",
                    progression_ladder: "double_12",
                    notes: "",
                    updated_at: "2026-07-01",
                },
                {
                    id: 2,
                    day_type: "Pull",
                    position: 1,
                    exercise_name: "Pull Up / Assisted Pull Up",
                    is_bodyweight: true,
                    target_weight: null,
                    sets: 3,
                    rep_low: 8,
                    rep_high: 9,
                    rpe_low: 8,
                    rpe_high: 9,
                    exercise_role: "compound",
                    progression_ladder: "double_12",
                    notes: "",
                    updated_at: "2026-07-01",
                },
            ]),
            getByDayType: mock(async () => []),
            replaceDayType: mock(async () => []),
        },
        coachKnowledgeRepo: {},
        workoutRepo: {
            getRecentSessionsWithWorkouts: mock(async () => [
                session("2026-07-01", "Legs"),
                session("2026-06-25", "Legs"),
                session("2026-06-18", "Legs"),
                session("2026-06-11", "Legs"),
                session("2026-06-10", "Chest"),
            ]),
            getSessionWithWorkouts: mock(async (sessionId: number) => ({
                ...session("2026-07-01", "Legs"),
                session_id: sessionId,
            })),
            getSessionsBefore: mock(async () => [
                session("2026-06-25", "Legs"),
                session("2026-06-18", "Legs"),
                session("2026-06-11", "Legs"),
                session("2026-06-10", "Chest"),
            ]),
            getExerciseSetsWithContext: mock(async () => []),
        },
    };
}

describe("buildCoachTools", () => {
    test("day-type history always returns 3 matching sessions even if the LLM asks for 1", async () => {
        const deps = createDeps();
        const tools = buildCoachTools(deps as any, 1);

        const result = JSON.parse(await tools.run("get_day_type_history", { day_type: "Legs", limit: 1 }));

        expect(result).toHaveLength(3);
        expect(result.map((s: { created_at: string }) => s.created_at)).toEqual([
            "2026-07-01",
            "2026-06-25",
            "2026-06-18",
        ]);
        expect(deps.workoutRepo.getRecentSessionsWithWorkouts).toHaveBeenCalledWith(40, 1);
    });

    test("day-type history schema does not expose limit selection to the LLM", () => {
        const tools = buildCoachTools(createDeps() as any, 1);
        const schema = tools.schemas.find((tool) => tool.function.name === "get_day_type_history");

        expect(schema?.function.parameters).toEqual({
            type: "object",
            properties: {
                day_type: { type: "string", enum: ["Push", "Pull", "Legs"], description: "Day type to look up for normal planning" },
                session_id: { type: "number", description: "Reviewed workout session id for session-anchored feedback" },
            },
        });
    });

    test("session-anchored day-type history excludes the reviewed session", async () => {
        const deps = createDeps();
        const tools = buildCoachTools(deps as any, 1);

        const result = JSON.parse(await tools.run("get_day_type_history", { session_id: 20260701 }));

        expect(result.mode).toBe("session_anchored");
        expect(result.reviewed_session.session_id).toBe(20260701);
        expect(result.day_type).toBe("Legs");
        expect(result.previous_sessions.map((s: { session_id: number }) => s.session_id)).toEqual([
            20260625,
            20260618,
            20260611,
        ]);
        expect(deps.workoutRepo.getSessionsBefore).toHaveBeenCalledWith(20260701, 80, 1);
    });

    test("overload assessment passes as_of_session_id through to the repository", async () => {
        const deps = createDeps();
        const tools = buildCoachTools(deps as any, 1);

        await tools.run("get_overload_assessment", { exercise_name: "Bench Press", as_of_session_id: 123 });

        expect(deps.workoutRepo.getExerciseSetsWithContext).toHaveBeenCalledWith(["Bench Press"], 12, 123, 1);
    });

    test("plan lookups read only the owning user's plan", async () => {
        const deps = createDeps();
        const tools = buildCoachTools(deps as any, 7);

        await tools.run("get_plan", {});
        await tools.run("get_plan", { day_type: "Push" });
        await tools.run("get_overload_assessment", { exercise_name: "Bench Press" });

        expect(deps.coachPlanRepo.getAll).toHaveBeenCalledWith(7);
        expect(deps.coachPlanRepo.getByDayType).toHaveBeenCalledWith("Push", 7);
    });

    test("overload assessment resolves slash-separated plan aliases to logged exercise names", async () => {
        const deps = createDeps();
        const tools = buildCoachTools(deps as any, 1);

        const result = JSON.parse(await tools.run("get_overload_assessment", { exercise_name: "Pull Up", as_of_session_id: 96 }));

        expect(result.plan_exercise_name).toBe("Pull Up / Assisted Pull Up");
        expect(result.history_exercise_names).toEqual(["Pull Up / Assisted Pull Up", "Pull Up", "Assisted Pull Up"]);
        expect(deps.workoutRepo.getExerciseSetsWithContext).toHaveBeenCalledWith(
            ["Pull Up / Assisted Pull Up", "Pull Up", "Assisted Pull Up"],
            12,
            96,
            1,
        );
    });

    test("exposes propose_plan instead of save_plan", () => {
        const tools = buildCoachTools(createDeps() as any, 1);
        const names = tools.schemas.map((tool) => tool.function.name);

        expect(names).toContain("propose_plan");
        expect(names).toContain("propose_session_prescription");
        expect(names).not.toContain("save_plan");
    });

    test("propose_plan returns a proposal without replacing saved plan rows", async () => {
        const deps = createDeps();
        const tools = buildCoachTools(deps as any, 1);

        const result = JSON.parse(await tools.run("propose_plan", {
            day_type: "Push",
            exercises: [
                {
                    position: 1,
                    exercise_name: "Bench Press",
                    is_bodyweight: false,
                    target_weight: 100,
                    sets: 3,
                    rep_low: 8,
                    rep_high: 10,
                    rpe_low: 8,
                    rpe_high: 9,
                    exercise_role: "compound",
                    progression_ladder: "double_12",
                    notes: "Hold",
                },
            ],
        }));

        expect(result.saved).toBe(false);
        expect(result.proposal.day_type).toBe("Push");
        expect(result.proposal.exercises[0].exercise_name).toBe("Bench Press");
        expect(deps.coachPlanRepo.replaceDayType).not.toHaveBeenCalled();
        expect(tools.drainPlanProposals()).toEqual([result.proposal]);
    });

    test("propose_session_prescription returns a one-off Upper Flex without replacing saved plans", async () => {
        const deps = createDeps();
        const tools = buildCoachTools(deps as any, 1);

        const result = JSON.parse(await tools.run("propose_session_prescription", {
            kind: "upper_flex",
            title: "Upper Flex Today",
            exercises: [
                {
                    source_day_type: "Push",
                    position: 1,
                    exercise_name: "Bench Press",
                    is_bodyweight: false,
                    target_weight: 100,
                    sets: 3,
                    rep_low: 8,
                    rep_high: 10,
                    rpe_low: 8,
                    rpe_high: 9,
                    exercise_role: "compound",
                    progression_ladder: "double_12",
                    notes: "Source Push",
                },
            ],
        }));

        expect(result.saved).toBe(false);
        expect(result.prescription.kind).toBe("upper_flex");
        expect(result.prescription.exercises[0].source_day_type).toBe("Push");
        expect(deps.coachPlanRepo.replaceDayType).not.toHaveBeenCalled();
        expect(tools.drainSessionPrescriptions()).toEqual([result.prescription]);
    });

    test("session tools expose deterministic weight_lb and omit it for bodyweight sets", async () => {
        const deps = createDeps();
        deps.workoutRepo.getRecentSessionsWithWorkouts = mock(async () => [
            {
                ...session("2026-07-01", "Legs"),
                workouts: [
                    workout("Leg Press", "Legs"),
                    {
                        exercise_name: "Pull Up",
                        muscle_group: "Legs",
                        weight: 0,
                        reps: 10,
                        rpe: 8,
                        is_bodyweight: true,
                    },
                ],
            },
        ]) as any;
        const tools = buildCoachTools(deps as any, 1);

        const sessions = JSON.parse(await tools.run("get_workout_sessions", { limit: 1 }));
        expect(sessions[0].workouts[0].weight).toBe(50);
        expect(sessions[0].workouts[0].weight_lb).toBe(110.2);
        expect(sessions[0].workouts[1].weight).toBeNull();
        expect(sessions[0].workouts[1].weight_lb).toBeNull();

        const history = JSON.parse(await tools.run("get_day_type_history", { day_type: "Legs" }));
        expect(history[0].exercises[0].weight).toBe(50);
        expect(history[0].exercises[0].weight_lb).toBe(110.2);
        expect(history[0].exercises[1].weight).toBeNull();
        expect(history[0].exercises[1].weight_lb).toBeNull();
    });

    test("get_plan exposes deterministic target_weight_lb alongside kg targets", async () => {
        const tools = buildCoachTools(createDeps() as any, 1);

        const rows = JSON.parse(await tools.run("get_plan", {}));

        const bench = rows.find((r: { exercise_name: string }) => r.exercise_name === "Bench Press");
        const pullUp = rows.find((r: { exercise_name: string }) => r.exercise_name === "Pull Up / Assisted Pull Up");
        expect(bench.target_weight).toBe(100);
        expect(bench.target_weight_lb).toBe(220.5);
        expect(pullUp.target_weight).toBeNull();
        expect(pullUp.target_weight_lb).toBeNull();
    });

    test("get_overload_assessment exposes fromWeight_lb and toWeight_lb deterministically", async () => {
        const deps = createDeps();
        deps.coachPlanRepo.getAll = mock(async () => [
            {
                id: 1,
                day_type: "Push",
                position: 1,
                exercise_name: "Bench Press",
                is_bodyweight: false,
                target_weight: 100,
                sets: 3,
                rep_low: 10,
                rep_high: 12,
                rpe_low: 8,
                rpe_high: 9,
                exercise_role: "compound",
                progression_ladder: "double_12",
                notes: "",
                updated_at: "2026-07-01",
            },
        ]) as any;
        const historySession = (id: number, date: string) => ({
            session_id: id,
            created_at: date,
            session_type: "working",
            gym_profile: "GymA",
            sets: [
                { weight: 100, reps: 12, rpe: 8, pain: false },
                { weight: 100, reps: 12, rpe: 8, pain: false },
                { weight: 100, reps: 12, rpe: 8, pain: false },
            ],
        });
        deps.workoutRepo.getExerciseSetsWithContext = mock(async () => [
            historySession(1, "2026-07-01"),
            historySession(2, "2026-06-25"),
            historySession(3, "2026-06-18"),
        ]) as any;
        const tools = buildCoachTools(deps as any, 1);

        const result = JSON.parse(await tools.run("get_overload_assessment", { exercise_name: "Bench Press" }));

        expect(result.latestWorking.fromWeight).toBe(100);
        expect(result.latestWorking.fromWeight_lb).toBe(220.5);
        expect(result.latestWorking.sets[0].weight_lb).toBe(220.5);
        expect(result.recommendation.fromWeight).toBe(100);
        expect(result.recommendation.fromWeight_lb).toBe(220.5);
        expect(result.recommendation.toWeight).toBe(102.5);
        expect(result.recommendation.toWeight_lb).toBe(226);
    });

    test("get_overload_assessment omits lb fields when the kg values are null", async () => {
        const tools = buildCoachTools(createDeps() as any, 1);

        const result = JSON.parse(await tools.run("get_overload_assessment", { exercise_name: "Bench Press" }));

        expect(result.latestWorking).toBeNull();
        expect(result.recommendation.fromWeight).toBeNull();
        expect(result.recommendation.fromWeight_lb).toBeUndefined();
        expect(result.recommendation.toWeight).toBeNull();
        expect(result.recommendation.toWeight_lb).toBeUndefined();
    });

    test("get_overload_assessment exposes weight_lb on latestWorking.sets for held exercises", async () => {
        const deps = createDeps();
        const historySession = (id: number, date: string) => ({
            session_id: id,
            created_at: date,
            session_type: "working",
            gym_profile: "GymA",
            sets: [
                { weight: 100, reps: 8, rpe: 8, pain: false },
                { weight: 100, reps: 8, rpe: 8, pain: false },
                { weight: 100, reps: 8, rpe: 8, pain: false },
            ],
        });
        deps.workoutRepo.getExerciseSetsWithContext = mock(async () => [
            historySession(1, "2026-07-01"),
            historySession(2, "2026-06-25"),
            historySession(3, "2026-06-18"),
        ]) as any;
        const tools = buildCoachTools(deps as any, 1);

        const result = JSON.parse(await tools.run("get_overload_assessment", { exercise_name: "Bench Press" }));

        expect(result.recommendation.action).toBe("hold");
        expect(result.latestWorking.fromWeight).toBe(0);
        expect(result.latestWorking.fromWeight_lb).toBe(0);
        expect(result.latestWorking.sets).toHaveLength(3);
        expect(result.latestWorking.sets[0].weight).toBe(100);
        expect(result.latestWorking.sets[0].weight_lb).toBe(220.5);
    });
});
