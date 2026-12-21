import { test, expect, describe, mock } from "bun:test";
import { Column } from "drizzle-orm";
import { createCoachChatRepository } from "../../../src/repositories/coach-chat.repository";
import { ConflictError, NotFoundError } from "../../../src/lib/errors";

type ChainCall = { method: string; args: any[] };
type Resolver = (calls: ChainCall[]) => any;

function hasScopedUserId(condition: any, userId: number): boolean {
    let hasColumn = false;
    let hasValue = false;
    const walk = (chunk: any) => {
        if (!chunk || typeof chunk !== "object") return;
        if (chunk instanceof Column && chunk.name === "user_id") {
            hasColumn = true;
        } else if (chunk.constructor?.name === "Param" && chunk.value === userId) {
            hasValue = true;
        }
        if (Array.isArray(chunk.queryChunks)) chunk.queryChunks.forEach(walk);
    };
    walk(condition);
    return hasColumn && hasValue;
}

function createMockDb(queues: {
    select?: Resolver[];
    insert?: Resolver[];
    update?: Resolver[];
    delete?: Resolver[];
}) {
    const indexes = { select: 0, insert: 0, update: 0, delete: 0 };
    const recorded: Array<{ op: string; calls: ChainCall[] }> = [];

    const makeChain = (op: keyof typeof indexes): any => {
        const calls: ChainCall[] = [];
        const resolver = queues[op]?.[indexes[op]++] ?? (() => []);
        const chain: any = new Proxy(
            {},
            {
                get(_target, prop) {
                    if (prop === "then") {
                        return (resolve: any, reject: any) => {
                            recorded.push({ op, calls });
                            try {
                                Promise.resolve(resolver(calls)).then(resolve, reject);
                            } catch (error) {
                                reject(error);
                            }
                        };
                    }
                    return (...args: any[]) => {
                        calls.push({ method: String(prop), args });
                        return chain;
                    };
                },
            },
        );
        return chain;
    };

    const db: any = {
        select: mock(() => makeChain("select")),
        insert: mock(() => makeChain("insert")),
        update: mock(() => makeChain("update")),
        delete: mock(() => makeChain("delete")),
        transaction: mock(async (fn: (tx: any) => Promise<any>) => fn(db)),
        recorded,
    };
    return db;
}

function callsFor(db: any, op: string): ChainCall[][] {
    return db.recorded.filter((entry: any) => entry.op === op).map((entry: any) => entry.calls);
}

function methodArgs(calls: ChainCall[], method: string): any[] | undefined {
    return calls.find((c) => c.method === method)?.args;
}

const nowRow = {
    id: "thread-1",
    user_id: 1,
    title: "Hello",
    created_at: "2026-01-01T00:00:00.000Z",
    updated_at: "2026-01-01T00:00:00.000Z",
};

describe("createCoachChatRepository", () => {
    test("listThreads scopes by user, counts messages, clamps limit, and sets hasMore", async () => {
        const rows = [
            { id: "a", title: "A", created_at: "2026-01-03T00:00:00.000Z", updated_at: "2026-01-03T00:00:00.000Z", message_count: "4" },
            { id: "b", title: "B", created_at: "2026-01-02T00:00:00.000Z", updated_at: "2026-01-02T00:00:00.000Z", message_count: "2" },
            { id: "c", title: "C", created_at: "2026-01-01T00:00:00.000Z", updated_at: "2026-01-01T00:00:00.000Z", message_count: "0" },
        ];
        const db = createMockDb({ select: [() => rows] });
        const repo = createCoachChatRepository(db);

        const result = await repo.listThreads(7, { limit: 2, offset: 5 });

        expect(result.hasMore).toBe(true);
        expect(result.threads).toHaveLength(2);
        expect(result.threads[0]).toMatchObject({ id: "a", message_count: 4 });
        const selectCalls = callsFor(db, "select")[0]!;
        const where = methodArgs(selectCalls, "where")?.[0];
        expect(hasScopedUserId(where, 7)).toBe(true);
        expect(methodArgs(selectCalls, "limit")?.[0]).toBe(3);
        expect(methodArgs(selectCalls, "offset")?.[0]).toBe(5);
        expect(methodArgs(selectCalls, "groupBy")).toBeDefined();
    });

    test("listThreads clamps out-of-range limits to defaults/bounds", async () => {
        const db = createMockDb({ select: [() => [], () => []] });
        const repo = createCoachChatRepository(db);

        await repo.listThreads(1, { limit: 0, offset: -3 });
        await repo.listThreads(1, { limit: 999, offset: 0 });

        expect(methodArgs(callsFor(db, "select")[0]!, "limit")?.[0]).toBe(2);
        expect(methodArgs(callsFor(db, "select")[0]!, "offset")?.[0]).toBe(0);
        expect(methodArgs(callsFor(db, "select")[1]!, "limit")?.[0]).toBe(101);
    });

    test("getThreadWithMessages returns null when thread belongs to another user", async () => {
        const db = createMockDb({ select: [() => []] });
        const repo = createCoachChatRepository(db);

        const result = await repo.getThreadWithMessages("thread-1", 2);

        expect(result).toBeNull();
        const selectCalls = callsFor(db, "select")[0]!;
        expect(hasScopedUserId(methodArgs(selectCalls, "where")?.[0], 2)).toBe(true);
    });

    test("getThreadWithMessages returns messages ordered oldest → newest", async () => {
        const messages = [
            { id: 1, thread_id: "thread-1", role: "user", text: "hi", reasoning: null, proposal: null, prescription: null, status: "complete", created_at: "2026-01-01T00:00:00.000Z" },
            { id: 2, thread_id: "thread-1", role: "coach", text: "hello", reasoning: "r", proposal: null, prescription: null, status: "complete", created_at: "2026-01-01T00:00:01.000Z" },
        ];
        const db = createMockDb({
            select: [() => [nowRow], () => messages],
        });
        const repo = createCoachChatRepository(db);

        const result = await repo.getThreadWithMessages("thread-1", 1);

        expect(result).not.toBeNull();
        expect(result!.thread.message_count).toBe(2);
        expect(result!.messages.map((m) => m.id)).toEqual([1, 2]);
        const messagesCalls = callsFor(db, "select")[1]!;
        expect(methodArgs(messagesCalls, "orderBy")).toBeDefined();
    });

    test("startTurn creates a new UUID thread owned by the user and returns ordered context", async () => {
        const insertedThread = {
            id: "generated",
            user_id: 7,
            title: "Bench day",
            created_at: "2026-01-01T00:00:00.000Z",
            updated_at: "2026-01-01T00:00:00.000Z",
        };
        const db = createMockDb({
            insert: [
                () => [insertedThread],
                () => [{ id: 10, thread_id: "generated", role: "user", text: "Bench day", status: "complete" }],
                () => [{ id: 11, thread_id: "generated", role: "coach", text: "", status: "streaming" }],
            ],
            update: [() => [{ ...insertedThread, updated_at: "2026-01-01T00:00:05.000Z" }]],
            select: [
                () => [
                    { id: 10, role: "user", text: "Bench day" },
                    { id: 9, role: "user", text: "older" },
                ],
            ],
        });
        const repo = createCoachChatRepository(db);

        const result = await repo.startTurn({ userId: 7, title: "Bench day", userText: "Bench day" });

        expect(result.thread.id).toBe("generated");
        expect(result.thread.message_count).toBe(2);
        expect(result.userMessage.id).toBe(10);
        expect(result.assistantMessage.id).toBe(11);
        expect(result.assistantMessage.status).toBe("streaming");
        expect(result.contextMessages).toEqual([
            { role: "user", text: "older" },
            { role: "user", text: "Bench day" },
        ]);

        const threadInsert = methodArgs(callsFor(db, "insert")[0]!, "values")?.[0];
        expect(threadInsert.user_id).toBe(7);
        expect(threadInsert.id).toMatch(/^[0-9a-f-]{36}$/);

        const contextCalls = callsFor(db, "select")[0]!;
        expect(methodArgs(contextCalls, "limit")?.[0]).toBe(12);
    });

    test("startTurn rejects another user's thread with NotFoundError", async () => {
        const db = createMockDb({ select: [() => []] });
        const repo = createCoachChatRepository(db);

        await expect(
            repo.startTurn({ userId: 2, threadId: "thread-1", title: "x", userText: "hi" }),
        ).rejects.toBeInstanceOf(NotFoundError);
        expect(db.insert).not.toHaveBeenCalled();
        const lockCalls = callsFor(db, "select")[0]!;
        expect(hasScopedUserId(methodArgs(lockCalls, "where")?.[0], 2)).toBe(true);
        expect(methodArgs(lockCalls, "for")?.[0]).toBe("update");
    });

    test("startTurn locks the thread row and rejects a concurrent streaming turn", async () => {
        const db = createMockDb({
            select: [() => [nowRow], () => [{ id: 99 }]],
        });
        const repo = createCoachChatRepository(db);

        await expect(
            repo.startTurn({ userId: 1, threadId: "thread-1", title: "x", userText: "hi" }),
        ).rejects.toBeInstanceOf(ConflictError);
        expect(db.insert).not.toHaveBeenCalled();
        const lockCalls = callsFor(db, "select")[0]!;
        expect(hasScopedUserId(methodArgs(lockCalls, "where")?.[0], 1)).toBe(true);
        expect(methodArgs(lockCalls, "for")?.[0]).toBe("update");
    });

    test("startTurn continues an owned thread and appends user + assistant rows", async () => {
        const db = createMockDb({
            select: [
                () => [nowRow],
                () => [],
                () => [{ count: "2" }],
                () => [{ id: 4, role: "coach", text: "previous" }, { id: 3, role: "user", text: "hi" }],
            ],
            insert: [
                () => [{ id: 20, thread_id: "thread-1", role: "user", text: "next", status: "complete" }],
                () => [{ id: 21, thread_id: "thread-1", role: "coach", text: "", status: "streaming" }],
            ],
            update: [() => [{ ...nowRow, updated_at: "2026-01-02T00:00:00.000Z" }]],
        });
        const repo = createCoachChatRepository(db);

        const result = await repo.startTurn({ userId: 1, threadId: "thread-1", title: "x", userText: "next" });

        expect(result.thread.id).toBe("thread-1");
        expect(result.thread.message_count).toBe(4);
        expect(result.userMessage.id).toBe(20);
        expect(result.assistantMessage.id).toBe(21);
        expect(result.contextMessages).toEqual([
            { role: "user", text: "hi" },
            { role: "coach", text: "previous" },
        ]);
        const lockCalls = callsFor(db, "select")[0]!;
        expect(methodArgs(lockCalls, "for")?.[0]).toBe("update");
    });

    test("completeAssistantMessage updates message scoped to thread and bumps thread", async () => {
        const db = createMockDb({
            update: [() => [], () => []],
        });
        const repo = createCoachChatRepository(db);

        await repo.completeAssistantMessage({
            messageId: 5,
            threadId: "thread-1",
            text: "done",
            reasoning: "think",
            status: "complete",
        });

        const messageUpdate = callsFor(db, "update")[0]!;
        expect(methodArgs(messageUpdate, "set")?.[0]).toMatchObject({
            text: "done",
            reasoning: "think",
            status: "complete",
        });
        expect(methodArgs(messageUpdate, "where")).toBeDefined();
        expect(callsFor(db, "update")[1]!.length).toBeGreaterThan(0);
    });

    test("deleteThread scopes by both id and user_id", async () => {
        const db = createMockDb({ delete: [() => [{ id: "thread-1" }], () => []] });
        const repo = createCoachChatRepository(db);

        expect(await repo.deleteThread("thread-1", 7)).toBe(true);
        expect(await repo.deleteThread("thread-1", 7)).toBe(false);

        const deleteCalls = callsFor(db, "delete")[0]!;
        expect(hasScopedUserId(methodArgs(deleteCalls, "where")?.[0], 7)).toBe(true);
        expect(methodArgs(deleteCalls, "where")?.[0]).toBeDefined();
    });

    test("importThreads inserts owned threads and preserves valid timestamps", async () => {
        const db = createMockDb({
            insert: [
                () => [{ id: "generated", user_id: 3, title: "Imported", created_at: "2025-05-01T10:00:00.000Z", updated_at: "2025-05-02T10:00:00.000Z" }],
                () => [],
            ],
        });
        const repo = createCoachChatRepository(db);

        const created = await repo.importThreads(3, [
            {
                title: "Imported",
                createdAt: new Date("2025-05-02T10:00:00.000Z"),
                updatedAt: new Date("2025-05-02T10:00:00.000Z"),
                messages: [
                    {
                        role: "user",
                        text: "first",
                        reasoning: null,
                        proposal: null,
                        prescription: null,
                        createdAt: null,
                    },
                    {
                        role: "coach",
                        text: "second",
                        reasoning: null,
                        proposal: null,
                        prescription: null,
                        createdAt: null,
                    },
                ],
            },
        ]);

        expect(created).toHaveLength(1);
        expect(created[0]!.message_count).toBe(2);

        const inserts = callsFor(db, "insert");
        const threadValues = methodArgs(inserts[0]!, "values")?.[0];
        expect(threadValues.user_id).toBe(3);
        expect(threadValues.title).toBe("Imported");
        expect(threadValues.updated_at).toBe("2025-05-02T10:00:00.000Z");
        expect(threadValues.created_at).toBe("2025-05-02T10:00:00.000Z");

        const messageValues = methodArgs(inserts[1]!, "values")?.[0];
        expect(messageValues).toHaveLength(2);
        expect(messageValues[0]).toMatchObject({ role: "user", text: "first", status: "complete", thread_id: threadValues.id });
        expect(messageValues[1]).toMatchObject({ role: "coach", text: "second", status: "complete", thread_id: threadValues.id });
    });
});
