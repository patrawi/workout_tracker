import { test, expect, describe, mock } from "bun:test";
import { createWorkoutService } from "../../../src/services/workout.service";
import { ValidationError } from "../../../src/lib/errors";
import type { ExerciseLatestSummary } from "../../../src/repositories/workout.repository";

function createMockWorkoutRepo() {
  return {
    getRecent: mock(async (limit: number) => []),
    getByDate: mock(async (date: string) => []),
    getDates: mock(async () => []),
    create: mock(async (item: any, createdAt: string, sessionId?: number) => ({
      id: 1,
      ...item,
      session_id: sessionId ?? 1,
      created_at: createdAt,
    })),
    update: mock(async (id: number, data: any) => null),
    delete: mock(async (id: number) => false),
    createBatch: mock(async (raw: string, items: any[], createdAt: string) => []),
    getDistinctExercises: mock(async () => []),
    getLatestByExercise: mock(async (_userId: number): Promise<ExerciseLatestSummary[]> => []),
    getByExercise: mock(async (exercise: string, daysBack: number) => []),
    getRecentNotes: mock(async (exercise: string, limit: number) => []),
  };
}

function createMockAIService() {
  return {
    parseWorkoutText: mock(async (text: string) => []),
    parseNutritionText: mock(async (text: string) => []),
  };
}

describe("createWorkoutService", () => {
  test("creates service with all methods", () => {
    const mockRepo = createMockWorkoutRepo();
    const mockAI = createMockAIService();
    const service = createWorkoutService(mockRepo as any, mockAI);

    expect(typeof service.getRecent).toBe("function");
    expect(typeof service.getByDate).toBe("function");
    expect(typeof service.getDates).toBe("function");
    expect(typeof service.create).toBe("function");
    expect(typeof service.update).toBe("function");
    expect(typeof service.delete).toBe("function");
    expect(typeof service.parseWorkoutText).toBe("function");
    expect(typeof service.confirmSession).toBe("function");
    expect(typeof service.getLatestByExercise).toBe("function");
  });

  test("create validates exercise_name", async () => {
    const mockRepo = createMockWorkoutRepo();
    const mockAI = createMockAIService();
    const service = createWorkoutService(mockRepo as any, mockAI);

    await expect(
      service.create({ exercise_name: "", weight: 0, reps: 0, rpe: 0, is_bodyweight: false, is_assisted: false, pain: false, variant_details: "", notes_thai: "", notes_english: "", tags: [], muscle_group: "Other" })
    ).rejects.toThrow(ValidationError);
  });

  test("parseWorkoutText validates raw_text", async () => {
    const mockRepo = createMockWorkoutRepo();
    const mockAI = createMockAIService();
    const service = createWorkoutService(mockRepo as any, mockAI);

    await expect(service.parseWorkoutText("")).rejects.toThrow(ValidationError);
  });

  test("confirmSession validates items", async () => {
    const mockRepo = createMockWorkoutRepo();
    const mockAI = createMockAIService();
    const service = createWorkoutService(mockRepo as any, mockAI);

    await expect(
      service.confirmSession("text", [], "2024-01-01")
    ).rejects.toThrow(ValidationError);
  });

  test("delegates to repo on valid create", async () => {
    const mockRepo = createMockWorkoutRepo();
    const mockAI = createMockAIService();
    const service = createWorkoutService(mockRepo as any, mockAI);

    const result = await service.create({
      exercise_name: "Bench Press",
      weight: 80,
      reps: 10,
      rpe: 8,
      is_bodyweight: false,
      is_assisted: false,
      pain: false,
      variant_details: "",
      notes_thai: "",
      notes_english: "",
      tags: [],
      muscle_group: "Chest",
    });

    expect(mockRepo.create).toHaveBeenCalled();
    expect(result.exercise_name).toBe("Bench Press");
  });

  test("getLatestByExercise forwards exact userId and returns summaries intact", async () => {
    const summary: ExerciseLatestSummary = {
      exercise_name: "Bench Press",
      muscle_group: "Chest",
      is_bodyweight: false,
      is_assisted: false,
      last_performed_at: "2024-01-02T10:00:00Z",
      sets: [
        { weight: 80, reps: 8, rpe: 8 },
        { weight: 85, reps: 5, rpe: 9 },
      ],
    };
    const summaries = [summary];
    const mockRepo = createMockWorkoutRepo();
    mockRepo.getLatestByExercise.mockImplementation(async () => summaries);
    const service = createWorkoutService(mockRepo as any, createMockAIService());

    const result = await service.getLatestByExercise(42);

    expect(mockRepo.getLatestByExercise).toHaveBeenCalledWith(42);
    expect(result).toBe(summaries);
    expect(result).toEqual([summary]);
  });

  test("getLatestByExercise defaults to owner user id 1 when omitted", async () => {
    const mockRepo = createMockWorkoutRepo();
    const service = createWorkoutService(mockRepo as any, createMockAIService());

    await service.getLatestByExercise();

    expect(mockRepo.getLatestByExercise).toHaveBeenCalledWith(1);
  });

  test("confirmSession accepts a live-workout buildConfirmPayload-shaped payload", async () => {
    const mockRepo = createMockWorkoutRepo();
    (mockRepo.createBatch as any).mockImplementation(
      async (_raw: string, items: any[], createdAt: string) =>
        items.map((item, index) => ({
          id: index + 1,
          session_id: 7,
          ...item,
          created_at: createdAt,
        })),
    );
    const service = createWorkoutService(mockRepo as any, createMockAIService());

    const payload = {
      raw_text:
        "[live workout: Push Day]\nBench Press:\n- 80 kg x 8 @RPE 8\nPull-Up:\n- 0 kg x 12 [bodyweight] [pain]",
      items: [
        {
          exercise_name: "Bench Press",
          weight: 80,
          reps: 8,
          rpe: 8,
          is_bodyweight: false,
          is_assisted: false,
          pain: false,
          variant_details: "",
          notes_thai: "",
          notes_english: "felt heavy",
          tags: [],
          muscle_group: "Chest",
        },
        {
          exercise_name: "Pull-Up",
          weight: 0,
          reps: 12,
          rpe: 9,
          is_bodyweight: true,
          is_assisted: true,
          pain: true,
          variant_details: "",
          notes_thai: "หนักมาก",
          notes_english: "",
          tags: [],
          muscle_group: "Back",
        },
      ],
      created_at: "2024-01-02 03:04:05",
      activity: {
        walked_10k: false,
        did_liss: false,
        did_stretch: false,
        notes: "",
        session_type: "working" as const,
        gym_profile: "Home",
        gym_id: 3,
      },
    };

    const rows = await service.confirmSession(
      payload.raw_text,
      payload.items,
      payload.created_at,
      payload.activity,
      5,
    );

    expect(mockRepo.createBatch).toHaveBeenCalledWith(
      payload.raw_text,
      payload.items,
      payload.created_at,
      payload.activity,
      5,
      [
        { canonical_exercise_id: null, match_tier: null },
        { canonical_exercise_id: null, match_tier: null },
      ],
    );
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({
      exercise_name: "Bench Press",
      weight: 80,
      reps: 8,
      rpe: 8,
      variant_details: "",
      notes_thai: "",
      notes_english: "felt heavy",
      tags: [],
      muscle_group: "Chest",
      session_id: 7,
    });
    expect(rows[1]).toMatchObject({
      exercise_name: "Pull-Up",
      weight: 0,
      reps: 12,
      rpe: 9,
      is_bodyweight: true,
      is_assisted: true,
      pain: true,
      variant_details: "",
      notes_thai: "หนักมาก",
      notes_english: "",
      tags: [],
      muscle_group: "Back",
    });
  });
});
