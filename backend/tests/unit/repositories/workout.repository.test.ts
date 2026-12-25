import { test, expect, describe, mock } from "bun:test";
import {
  createWorkoutRepository,
  groupLatestByExercise,
  type ExerciseLatestRow,
} from "../../../src/repositories/workout.repository";

function createMockDb(rows: any[] = []) {
  const orderByResult = () => {
    const result: any = Promise.resolve(rows);
    result.limit = mock(async () => rows);
    return result;
  };

  const createSelectChain = () => ({
    orderBy: mock(() => ({
      limit: mock(async () => []),
    })),
    where: mock(() => ({
      orderBy: mock(orderByResult),
    })),
    innerJoin: mock(() => ({
      orderBy: mock(() => ({
        limit: mock(async () => []),
      })),
      where: mock(() => ({
        orderBy: mock(orderByResult),
      })),
    })),
    $dynamic: mock(() => ({})),
  });

  return {
    select: mock(() => ({
      from: mock(createSelectChain),
    })),
    insert: mock(() => ({
      values: mock(() => ({
        returning: mock(async () => []),
      })),
    })),
    update: mock(() => ({
      set: mock(() => ({
        where: mock(() => ({
          returning: mock(async () => []),
        })),
      })),
    })),
    delete: mock(() => ({
      where: mock(() => ({
        returning: mock(async () => []),
      })),
    })),
    execute: mock(async () => []),
    transaction: mock(async (fn) => fn({
      insert: mock(() => ({
        values: mock(() => ({
          returning: mock(async () => [{ id: 1 }]),
        })),
      })),
    })),
  };
}

describe("createWorkoutRepository", () => {
  test("creates repository with all methods", () => {
    const mockDb = createMockDb();
    const repo = createWorkoutRepository(mockDb as any);

    expect(typeof repo.getRecent).toBe("function");
    expect(typeof repo.getByDate).toBe("function");
    expect(typeof repo.getDates).toBe("function");
    expect(typeof repo.create).toBe("function");
    expect(typeof repo.update).toBe("function");
    expect(typeof repo.delete).toBe("function");
    expect(typeof repo.createBatch).toBe("function");
    expect(typeof repo.getDistinctExercises).toBe("function");
    expect(typeof repo.getByExercise).toBe("function");
    expect(typeof repo.getRecentNotes).toBe("function");
  });

  test("getRecent returns empty array", async () => {
    const mockDb = createMockDb();
    const repo = createWorkoutRepository(mockDb as any);

    const result = await repo.getRecent(10);
    expect(result).toEqual([]);
  });

  test("getDates returns empty array", async () => {
    const mockDb = createMockDb();
    const repo = createWorkoutRepository(mockDb as any);

    const result = await repo.getDates();
    expect(result).toEqual([]);
  });

  test("getLatestByExercise returns empty array when no workouts exist", async () => {
    const mockDb = createMockDb([]);
    const repo = createWorkoutRepository(mockDb as any);

    const result = await repo.getLatestByExercise(7);
    expect(result).toEqual([]);
  });

  test("getLatestByExercise groups rows from the query chain", async () => {
    const rows: ExerciseLatestRow[] = [
      {
        session_id: 2,
        exercise_name: "Bench Press",
        weight: 80,
        reps: 5,
        rpe: 8,
        is_bodyweight: false,
        is_assisted: false,
        muscle_group: "Chest",
        session_created_at: "2024-01-02T10:00:00Z",
        workout_created_at: "2024-01-02T10:00:00Z",
      },
      {
        session_id: 2,
        exercise_name: "Bench Press",
        weight: 85,
        reps: 3,
        rpe: 9,
        is_bodyweight: false,
        is_assisted: false,
        muscle_group: "Chest",
        session_created_at: "2024-01-02T10:00:00Z",
        workout_created_at: "2024-01-02T10:00:00Z",
      },
    ];
    const mockDb = createMockDb(rows);
    const repo = createWorkoutRepository(mockDb as any);

    const result = await repo.getLatestByExercise();
    expect(result).toEqual([
      {
        exercise_name: "Bench Press",
        muscle_group: "Chest",
        is_bodyweight: false,
        is_assisted: false,
        last_performed_at: "2024-01-02T10:00:00Z",
        sets: [
          { weight: 80, reps: 5, rpe: 8 },
          { weight: 85, reps: 3, rpe: 9 },
        ],
      },
    ]);
  });
});

function row(overrides: Partial<ExerciseLatestRow>): ExerciseLatestRow {
  return {
    session_id: 1,
    exercise_name: "Bench Press",
    weight: 60,
    reps: 10,
    rpe: 8,
    is_bodyweight: false,
    is_assisted: false,
    muscle_group: "Chest",
    session_created_at: "2024-01-01T10:00:00Z",
    workout_created_at: "2024-01-01T10:00:00Z",
    ...overrides,
  };
}

describe("groupLatestByExercise", () => {
  test("returns [] for empty rows", () => {
    expect(groupLatestByExercise([])).toEqual([]);
  });

  test("keeps only the most recent session's sets per exercise", () => {
    const rows: ExerciseLatestRow[] = [
      row({ session_id: 3, exercise_name: "Squat", weight: 100, reps: 5 }),
      row({ session_id: 3, exercise_name: "Squat", weight: 105, reps: 5 }),
      row({ session_id: 2, exercise_name: "Squat", weight: 90, reps: 8 }),
      row({ session_id: 1, exercise_name: "Squat", weight: 80, reps: 10 }),
    ];

    const result = groupLatestByExercise(rows);
    expect(result).toHaveLength(1);
    expect(result[0]!.sets).toEqual([
      { weight: 100, reps: 5, rpe: 8 },
      { weight: 105, reps: 5, rpe: 8 },
    ]);
  });

  test("preserves Set 1 -> Set 2 -> Set 3 order within the latest session", () => {
    const rows: ExerciseLatestRow[] = [
      row({ session_id: 5, weight: 50, reps: 12 }),
      row({ session_id: 5, weight: 55, reps: 10 }),
      row({ session_id: 5, weight: 60, reps: 8 }),
    ];

    const result = groupLatestByExercise(rows);
    expect(result[0]!.sets.map((s) => s.reps)).toEqual([12, 10, 8]);
  });

  test("orders distinct exercises most-recently-performed first", () => {
    const rows: ExerciseLatestRow[] = [
      row({
        session_id: 10,
        exercise_name: "Deadlift",
        session_created_at: "2024-03-01T10:00:00Z",
      }),
      row({
        session_id: 9,
        exercise_name: "Bench Press",
        session_created_at: "2024-02-01T10:00:00Z",
      }),
      row({
        session_id: 8,
        exercise_name: "Squat",
        session_created_at: "2024-01-01T10:00:00Z",
      }),
    ];

    const result = groupLatestByExercise(rows);
    expect(result.map((e) => e.exercise_name)).toEqual([
      "Deadlift",
      "Bench Press",
      "Squat",
    ]);
    expect(result.map((e) => e.last_performed_at)).toEqual([
      "2024-03-01T10:00:00Z",
      "2024-02-01T10:00:00Z",
      "2024-01-01T10:00:00Z",
    ]);
  });

  test("normalizes null/optional fields", () => {
    const rows: ExerciseLatestRow[] = [
      row({
        exercise_name: "Pull-up",
        weight: null,
        reps: null,
        rpe: null,
        is_bodyweight: null,
        is_assisted: null,
        muscle_group: "",
        session_created_at: null,
        workout_created_at: "2024-05-05T10:00:00Z",
      }),
    ];

    const result = groupLatestByExercise(rows);
    expect(result).toEqual([
      {
        exercise_name: "Pull-up",
        muscle_group: "Other",
        is_bodyweight: false,
        is_assisted: false,
        last_performed_at: "2024-05-05T10:00:00Z",
        sets: [{ weight: 0, reps: 0, rpe: 0 }],
      },
    ]);
  });
});
