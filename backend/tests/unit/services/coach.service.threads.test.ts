import { describe, test, expect, mock } from "bun:test";

type FakeToolCall = {
    id: string;
    type: "function";
    function: { name: string; arguments: string };
};

type FakeRound = {
    deltas?: Array<{ type: "reasoning" | "content"; text: string }>;
    result: { content: string; tool_calls?: FakeToolCall[] };
    throwError?: string;
};

const rounds: FakeRound[] = [];

const actualDeepseek = await import("../../../src/llm/deepseek");
mock.module("../../../src/llm/deepseek", () => ({
    ...actualDeepseek,
    deepseekChatStream: async function* () {
        const script = rounds.shift();
        if (!script) throw new Error("No fake round scripted");
        for (const d of script.deltas ?? []) yield d;
        if (script.throwError) throw new Error(script.throwError);
        return script.result;
    },
}));

const { createCoachService, titleFromText } = await import("../../../src/services/coach.service");
const { ExternalServiceError, NotFoundError, ValidationError } = await import("../../../src/lib/errors");

const testConfig = {
    llmProvider: "deepseek",
    deepseekApiKey: "test-key",
    geminiApiKey: "",
} as unknown as Parameters<typeof createCoachService>[0];

const thread = {
    id: "thread-1",
    title: "Plan my push day",
    message_count: 2,
    created_at: "2026-01-01T00:00:00.000Z",
    updated_at: "2026-01-01T00:00:00.000Z",
};

function makeTurn(threadId = "thread-1") {
    return {
        thread: { ...thread, id: threadId },
        userMessage: {
            id: 10,
            thread_id: threadId,
            role: "user" as const,
            text: "Plan my push day",
            reasoning: null,
            proposal: null,
            prescription: null,
            status: "complete" as const,
            created_at: "2026-01-01T00:00:00.000Z",
        },
        assistantMessage: {
            id: 11,
            thread_id: threadId,
            role: "coach" as const,
            text: "",
            reasoning: null,
            proposal: null,
            prescription: null,
            status: "streaming" as const,
            created_at: "2026-01-01T00:00:00.000Z",
        },
        contextMessages: [{ role: "user" as const, text: "Plan my push day" }],
    };
}

function makeService(repoOverrides: Record<string, unknown> = {}, config = testConfig) {
    const repo = {
        startTurn: mock(async (params: any) => makeTurn(params.threadId ?? "thread-1")),
        completeAssistantMessage: mock(async () => {}),
        listThreads: mock(async () => ({ threads: [], hasMore: false })),
        getThreadWithMessages: mock(async () => null),
        deleteThread: mock(async () => true),
        importThreads: mock(async (_userId: number, sessions: any[]) =>
            sessions.map((s, i) => ({ ...thread, id: `imported-${i}`, title: s.title })),
        ),
        ...repoOverrides,
    };
    const deps = {
        analyticsService: { getVolume: async () => [] },
        nutritionService: { getDates: async () => [], getByDate: async () => [] },
        bodyweightService: { getLogs: async () => [] },
        profileService: {
            get: async () => ({
                protein_target: 160,
                carbs_target: 200,
                fat_target: 70,
                calories_intake: 2100,
                tdee: 2100,
                weight_kg: 70,
            }),
        },
        coachPlanRepo: { getAll: async () => [] },
        coachKnowledgeRepo: { list: async () => [] },
        coachChatRepo: repo,
        workoutRepo: {},
    } as unknown as Parameters<typeof createCoachService>[1];
    return { service: createCoachService(config, deps), repo };
}

const PROPOSE_PLAN_ARGS = JSON.stringify({
    day_type: "Push",
    exercises: [
        {
            exercise_name: "Bench Press",
            sets: 3,
            rep_low: 8,
            rep_high: 12,
            target_weight: 60,
            rpe_low: 7,
            rpe_high: 8,
            exercise_role: "compound",
            progression_ladder: "double_12",
            position: 1,
            is_bodyweight: false,
            notes: "",
        },
    ],
});

const PRESCRIBE_ARGS = JSON.stringify({
    kind: "upper_flex",
    title: "Upper Flex",
    exercises: [
        {
            exercise_name: "Incline DB Press",
            sets: 3,
            rep_low: 8,
            rep_high: 12,
            target_weight: 24,
            rpe_low: 7,
            rpe_high: 8,
            exercise_role: "compound",
            progression_ladder: "double_12",
            position: 1,
            is_bodyweight: false,
            notes: "",
            source_day_type: "Push",
        },
    ],
});

describe("titleFromText", () => {
    test("uses the first non-empty line, trimmed to 60 chars with an ellipsis", () => {
        expect(titleFromText("\n  \n  Bench press today  \nsecond")).toBe("Bench press today");
        const long = "x".repeat(100);
        const title = titleFromText(long);
        expect(title).toHaveLength(60);
        expect(title.endsWith("…")).toBe(true);
    });

    test("falls back to 'New chat' for empty/whitespace input", () => {
        expect(titleFromText("")).toBe("New chat");
        expect(titleFromText("   \n  \n")).toBe("New chat");
    });
});

describe("coach service threads", () => {
    test("startThreadTurn validates the message before touching the repo", async () => {
        const { service, repo } = makeService();

        await expect(
            service.startThreadTurn({ userId: 1, message: "   " }),
        ).rejects.toBeInstanceOf(ValidationError);
        await expect(
            service.startThreadTurn({ userId: 1, message: "a".repeat(10_001) }),
        ).rejects.toBeInstanceOf(ValidationError);
        expect(repo.startTurn).not.toHaveBeenCalled();
    });

    test("startThreadTurn fails fast when DEEPSEEK_API_KEY is missing", async () => {
        const noKeyConfig = {
            llmProvider: "deepseek",
            deepseekApiKey: "",
            geminiApiKey: "",
        } as unknown as Parameters<typeof createCoachService>[0];
        const { service, repo } = makeService({}, noKeyConfig);

        await expect(
            service.startThreadTurn({ userId: 1, message: "hi" }),
        ).rejects.toBeInstanceOf(ExternalServiceError);
        expect(repo.startTurn).not.toHaveBeenCalled();
    });

    test("creates a new thread, persists user turn first, and saves the rich reply", async () => {
        rounds.length = 0;
        rounds.push({
            deltas: [{ type: "content", text: "Checking tools" }],
            result: {
                content: "Checking tools",
                tool_calls: [
                    { id: "t1", type: "function", function: { name: "propose_plan", arguments: PROPOSE_PLAN_ARGS } },
                    { id: "t2", type: "function", function: { name: "propose_session_prescription", arguments: PRESCRIBE_ARGS } },
                ],
            },
        });
        rounds.push({
            deltas: [
                { type: "reasoning", text: "think " },
                { type: "reasoning", text: "hard" },
                { type: "content", text: "Final " },
                { type: "content", text: "answer" },
            ],
            result: { content: "Final answer" },
        });
        const { service, repo } = makeService();

        const turn = await service.startThreadTurn({
            userId: 7,
            message: "  Plan my push day  ",
        });

        expect(turn.thread.id).toBe("thread-1");
        expect(turn.userMessageId).toBe(10);
        expect(turn.assistantMessageId).toBe(11);
        expect(repo.startTurn).toHaveBeenCalledWith({
            userId: 7,
            threadId: undefined,
            title: "Plan my push day",
            userText: "Plan my push day",
        });
        // The user message exists in Postgres before the stream starts.
        expect(repo.completeAssistantMessage).not.toHaveBeenCalled();

        const events: any[] = [];
        await turn.runStream((event) => events.push(event));

        expect(events[0]).toEqual({
            type: "thread",
            thread: turn.thread,
            user_message_id: 10,
            assistant_message_id: 11,
        });
        expect(events.some((e) => e.type === "plan_proposal")).toBe(true);
        expect(events.some((e) => e.type === "session_prescription")).toBe(true);
        expect(events.at(-1)).toEqual({ done: true });

        expect(repo.completeAssistantMessage).toHaveBeenCalledTimes(1);
        const saved = (repo.completeAssistantMessage as any).mock.calls[0][0];
        expect(saved).toMatchObject({
            messageId: 11,
            threadId: "thread-1",
            text: "Checking toolsFinal answer",
            reasoning: "think hard",
            status: "complete",
        });
        expect(saved.proposal.day_type).toBe("Push");
        expect(saved.prescription.kind).toBe("upper_flex");
    });

    test("continues an existing thread", async () => {
        rounds.length = 0;
        rounds.push({
            deltas: [{ type: "content", text: "ok" }],
            result: { content: "ok" },
        });
        const { service, repo } = makeService();

        const turn = await service.startThreadTurn({
            userId: 7,
            threadId: "thread-1",
            message: "follow up",
        });

        expect(repo.startTurn).toHaveBeenCalledWith(
            expect.objectContaining({ userId: 7, threadId: "thread-1", userText: "follow up" }),
        );
        const events: any[] = [];
        await turn.runStream((event) => events.push(event));
        expect(events[0].type).toBe("thread");
        expect(events[0].thread.id).toBe("thread-1");
    });

    test("persists the full reply even when the SSE emitter throws on disconnect", async () => {
        rounds.length = 0;
        rounds.push({
            deltas: [
                { type: "reasoning", text: "why" },
                { type: "content", text: "full reply" },
            ],
            result: { content: "full reply" },
        });
        const { service, repo } = makeService();
        const turn = await service.startThreadTurn({ userId: 1, message: "hi" });

        await expect(
            turn.runStream(() => {
                throw new Error("client disconnected");
            }),
        ).resolves.toBeUndefined();

        expect(repo.completeAssistantMessage).toHaveBeenCalledTimes(1);
        expect(repo.completeAssistantMessage).toHaveBeenCalledWith(
            expect.objectContaining({
                messageId: 11,
                threadId: "thread-1",
                text: "full reply",
                reasoning: "why",
                status: "complete",
            }),
        );
    });

    test("persists status=error and a warning when the LLM fails", async () => {
        rounds.length = 0;
        const { service, repo } = makeService();
        const turn = await service.startThreadTurn({ userId: 1, message: "hi" });

        const events: any[] = [];
        await turn.runStream((event) => events.push(event));

        expect(events.at(-1)?.error).toBeTruthy();
        const saved = (repo.completeAssistantMessage as any).mock.calls[0][0];
        expect(saved.status).toBe("error");
        expect(saved.text.startsWith("⚠️")).toBe(true);
    });

    test("keeps partial text when the stream fails mid-reply", async () => {
        rounds.length = 0;
        rounds.push({
            deltas: [{ type: "content", text: "partial " }],
            result: { content: "partial " },
            throwError: "network dropped",
        });
        const { service, repo } = makeService();
        const turn = await service.startThreadTurn({ userId: 1, message: "hi" });

        await turn.runStream(() => {});

        const saved = (repo.completeAssistantMessage as any).mock.calls[0][0];
        expect(saved.status).toBe("error");
        expect(saved.text).toBe("partial ");
    });

    test("listThreads, getThread, deleteThread, and importThreads delegate with validation", async () => {
        const { service, repo } = makeService();

        await service.listThreads(5, { limit: 10, offset: 20 });
        expect(repo.listThreads).toHaveBeenCalledWith(5, { limit: 10, offset: 20 });

        await expect(service.getThread("missing", 5)).rejects.toBeInstanceOf(NotFoundError);

        const { service: service2 } = makeService({
            getThreadWithMessages: mock(async () => ({
                thread,
                messages: [],
            })),
        });
        const detail = await service2.getThread("thread-1", 5);
        expect(detail.thread.id).toBe("thread-1");

        await expect(service2.deleteThread("missing", 5)).resolves.toEqual({ ok: true });
        const { service: service3 } = makeService({ deleteThread: mock(async () => false) });
        await expect(service3.deleteThread("missing", 5)).rejects.toBeInstanceOf(NotFoundError);
    });

    test("importThreads validates bounds, drops empty placeholders, and sanitizes titles/roles", async () => {
        const { service, repo } = makeService();

        const tooManySessions = Array.from({ length: 51 }, () => ({
            messages: [{ role: "user", text: "hi" }],
        }));
        await expect(service.importThreads(1, tooManySessions)).rejects.toBeInstanceOf(ValidationError);

        const tooManyMessages = [
            {
                messages: Array.from({ length: 101 }, (_, i) => ({ role: "user", text: `m${i}` })),
            },
        ];
        await expect(service.importThreads(1, tooManyMessages)).rejects.toBeInstanceOf(ValidationError);

        await expect(service.importThreads(1, "nope")).rejects.toBeInstanceOf(ValidationError);

        const result = await service.importThreads(9, [
            {
                title: "  ",
                updatedAt: 1_700_000_000_000,
                messages: [
                    { role: "user", text: "" },
                    { role: "coach", text: "" },
                    { role: "user", text: "First real line\nmore" },
                    { role: "assistant", text: "reply", reasoning: "why" },
                ],
            },
            {
                title: "y".repeat(90),
                messages: [{ role: "user", text: "second" }],
            },
            {
                messages: [{ role: "coach", text: "" }],
            },
        ]);

        expect(result.imported).toBe(2);
        expect(repo.importThreads).toHaveBeenCalledTimes(1);
        const userId = repo.importThreads.mock.calls[0]![0] as number;
        const sessions = repo.importThreads.mock.calls[0]![1] as any[];
        expect(userId).toBe(9);
        expect(sessions).toHaveLength(2);
        expect(sessions[0].title).toBe("First real line");
        expect(sessions[0].messages).toEqual([
            expect.objectContaining({ role: "user", text: "First real line\nmore" }),
            expect.objectContaining({ role: "coach", text: "reply", reasoning: "why" }),
        ]);
        expect(sessions[1].title).toHaveLength(60);
        expect(sessions[1].title.endsWith("…")).toBe(true);

        const { service: emptyService, repo: emptyRepo } = makeService();
        expect(await emptyService.importThreads(1, [])).toEqual({ imported: 0 });
        expect(emptyRepo.importThreads).not.toHaveBeenCalled();
    });
});
