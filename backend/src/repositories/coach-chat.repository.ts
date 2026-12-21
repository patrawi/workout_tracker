import { and, asc, desc, eq, gte, ne, sql } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import { coachMessages, coachThreads } from "../schema";
import type { CoachMessage } from "../coach/client";
import type { CoachPlanProposal, CoachSessionPrescription } from "../coach/tools";
import { ConflictError, NotFoundError } from "../lib/errors";

export interface CoachThreadSummary {
    id: string;
    title: string;
    message_count: number;
    created_at: string;
    updated_at: string;
}

export type CoachMessageRow = {
    id: number;
    thread_id: string;
    role: "user" | "coach";
    text: string;
    reasoning: string | null;
    proposal: CoachPlanProposal | null;
    prescription: CoachSessionPrescription | null;
    status: "streaming" | "complete" | "error";
    created_at: string;
};

export interface ImportMessageInput {
    role: "user" | "coach" | string;
    text?: string;
    reasoning?: string | null;
    proposal?: CoachPlanProposal | null;
    prescription?: CoachSessionPrescription | null;
    created_at?: string | number;
}

export interface ImportSessionInput {
    title?: string;
    createdAt?: string | number;
    updatedAt?: string | number;
    messages: ImportMessageInput[];
}

export interface StartTurnParams {
    userId: number;
    threadId?: string;
    title?: string;
    userText: string;
    maxContextTurns?: number;
    staleStreamingMs?: number;
}

export interface CompleteAssistantMessageParams {
    messageId: number;
    threadId: string;
    text: string;
    reasoning?: string | null;
    proposal?: CoachPlanProposal | null;
    prescription?: CoachSessionPrescription | null;
    status: "complete" | "error";
}

export type StartTurnResult = {
    thread: CoachThreadSummary;
    userMessage: CoachMessageRow;
    assistantMessage: CoachMessageRow;
    contextMessages: CoachMessage[];
};

function normalizeLimit(limit: number | undefined): number {
    if (typeof limit !== "number" || !Number.isFinite(limit)) return 50;
    return Math.max(1, Math.min(100, Math.trunc(limit)));
}

function normalizeOffset(offset: number | undefined): number {
    if (typeof offset !== "number" || !Number.isFinite(offset)) return 0;
    return Math.max(0, Math.trunc(offset));
}

/** Chat title = first non-empty line, trimmed to 60 chars with an ellipsis. */
export function titleFromText(text: string): string {
    const line =
        (typeof text === "string" ? text : "")
            .split(/\r?\n/)
            .map((l) => l.trim())
            .find((l) => l.length > 0) ?? "";
    if (!line) return "New chat";
    return line.length > 60 ? line.slice(0, 59) + "…" : line;
}

function sanitizeTitle(title: string | undefined, fallbackSource: string): string {
    const clean = typeof title === "string" ? title.trim() : "";
    return titleFromText(clean || fallbackSource);
}

function parseValidTimestamp(value: unknown): string | null {
    if (typeof value === "number" && Number.isFinite(value)) {
        const date = new Date(value);
        return Number.isNaN(date.getTime()) ? null : date.toISOString();
    }
    if (typeof value === "string" && value.trim() !== "") {
        const date = new Date(value);
        return Number.isNaN(date.getTime()) ? null : date.toISOString();
    }
    return null;
}

function toMessageRow(
    row: Partial<CoachMessageRow> | undefined,
    fallback: Omit<CoachMessageRow, "id" | "created_at"> & { id?: number; created_at?: string },
    nowIso: string,
): CoachMessageRow {
    const id = typeof row?.id === "number" ? row.id : (fallback.id ?? 0);
    return {
        id,
        thread_id: row?.thread_id ?? fallback.thread_id,
        role: row?.role ?? fallback.role,
        text: row?.text ?? fallback.text,
        reasoning: row?.reasoning ?? fallback.reasoning ?? null,
        proposal: row?.proposal ?? fallback.proposal ?? null,
        prescription: row?.prescription ?? fallback.prescription ?? null,
        status: row?.status ?? fallback.status,
        created_at: row?.created_at ?? fallback.created_at ?? nowIso,
    };
}

export function createCoachChatRepository(dbInstance: PostgresJsDatabase) {
    return {
        async listThreads(
            userId: number,
            opts?: { limit?: number; offset?: number },
        ): Promise<{ threads: CoachThreadSummary[]; hasMore: boolean }> {
            const limit = normalizeLimit(opts?.limit);
            const offset = normalizeOffset(opts?.offset);

            const rows = await dbInstance
                .select({
                    id: coachThreads.id,
                    title: coachThreads.title,
                    created_at: coachThreads.created_at,
                    updated_at: coachThreads.updated_at,
                    message_count: sql<number>`count(${coachMessages.id})`,
                })
                .from(coachThreads)
                .leftJoin(coachMessages, eq(coachMessages.thread_id, coachThreads.id))
                .where(eq(coachThreads.user_id, userId))
                .groupBy(
                    coachThreads.id,
                    coachThreads.title,
                    coachThreads.created_at,
                    coachThreads.updated_at,
                )
                .orderBy(desc(coachThreads.updated_at), desc(coachThreads.id))
                .limit(limit + 1)
                .offset(offset);

            const hasMore = rows.length > limit;
            const threads = rows.slice(0, limit).map((row) => ({
                id: row.id,
                title: row.title,
                message_count: Number(row.message_count ?? 0),
                created_at: row.created_at,
                updated_at: row.updated_at,
            }));
            return { threads, hasMore };
        },

        async getThreadWithMessages(
            threadId: string,
            userId: number,
        ): Promise<{ thread: CoachThreadSummary; messages: CoachMessageRow[] } | null> {
            const [threadRow] = await dbInstance
                .select({
                    id: coachThreads.id,
                    title: coachThreads.title,
                    created_at: coachThreads.created_at,
                    updated_at: coachThreads.updated_at,
                })
                .from(coachThreads)
                .where(and(eq(coachThreads.id, threadId), eq(coachThreads.user_id, userId)))
                .limit(1);
            if (!threadRow) return null;

            const messages = await dbInstance
                .select()
                .from(coachMessages)
                .where(eq(coachMessages.thread_id, threadId))
                .orderBy(asc(coachMessages.id));

            return {
                thread: {
                    id: threadRow.id,
                    title: threadRow.title,
                    message_count: messages.length,
                    created_at: threadRow.created_at,
                    updated_at: threadRow.updated_at,
                },
                messages: messages as CoachMessageRow[],
            };
        },

        async startTurn(params: StartTurnParams): Promise<StartTurnResult> {
            const maxContextTurns =
                typeof params.maxContextTurns === "number" && params.maxContextTurns > 0
                    ? Math.trunc(params.maxContextTurns)
                    : 12;
            const staleStreamingMs =
                typeof params.staleStreamingMs === "number" && params.staleStreamingMs >= 0
                    ? params.staleStreamingMs
                    : 120_000;

            return dbInstance.transaction(async (tx) => {
                const nowIso = new Date().toISOString();
                let threadId: string;
                let threadSummary: CoachThreadSummary;

                if (params.threadId) {
                    // Lock the parent thread row first so concurrent requests
                    // serialize here under READ COMMITTED and cannot both pass
                    // the active-streaming check below.
                    const [existing] = await tx
                        .select({
                            id: coachThreads.id,
                            title: coachThreads.title,
                            created_at: coachThreads.created_at,
                            updated_at: coachThreads.updated_at,
                        })
                        .from(coachThreads)
                        .where(
                            and(
                                eq(coachThreads.id, params.threadId),
                                eq(coachThreads.user_id, params.userId),
                            ),
                        )
                        .for("update");

                    if (!existing) {
                        throw new NotFoundError("Chat thread");
                    }

                    const cutoff = new Date(Date.now() - staleStreamingMs).toISOString();
                    const [activeStream] = await tx
                        .select({ id: coachMessages.id })
                        .from(coachMessages)
                        .where(
                            and(
                                eq(coachMessages.thread_id, params.threadId),
                                eq(coachMessages.role, "coach"),
                                eq(coachMessages.status, "streaming"),
                                gte(coachMessages.created_at, cutoff),
                            ),
                        )
                        .limit(1);

                    if (activeStream) {
                        throw new ConflictError("A response is already being generated for this chat");
                    }

                    const [countRow] = await tx
                        .select({ count: sql<number>`count(${coachMessages.id})` })
                        .from(coachMessages)
                        .where(eq(coachMessages.thread_id, params.threadId));
                    const existingCount = Number(countRow?.count ?? 0);

                    threadId = existing.id;
                    threadSummary = {
                        id: existing.id,
                        title: existing.title,
                        message_count: existingCount + 2,
                        created_at: existing.created_at ?? nowIso,
                        updated_at: nowIso,
                    };
                } else {
                    threadId = crypto.randomUUID();
                    const title = sanitizeTitle(params.title, params.userText);
                    const [inserted] = await tx
                        .insert(coachThreads)
                        .values({
                            id: threadId,
                            user_id: params.userId,
                            title,
                            created_at: nowIso,
                            updated_at: nowIso,
                        })
                        .returning();
                    threadSummary = {
                        id: inserted?.id ?? threadId,
                        title: inserted?.title ?? title,
                        message_count: 2,
                        created_at: inserted?.created_at ?? nowIso,
                        updated_at: inserted?.updated_at ?? nowIso,
                    };
                }

                const [userInserted] = await tx
                    .insert(coachMessages)
                    .values({
                        thread_id: threadId,
                        role: "user",
                        text: params.userText,
                        status: "complete",
                    })
                    .returning();

                const userMessage = toMessageRow(
                    userInserted as Partial<CoachMessageRow> | undefined,
                    {
                        thread_id: threadId,
                        role: "user",
                        text: params.userText,
                        reasoning: null,
                        proposal: null,
                        prescription: null,
                        status: "complete",
                    },
                    nowIso,
                );

                const [assistantInserted] = await tx
                    .insert(coachMessages)
                    .values({
                        thread_id: threadId,
                        role: "coach",
                        text: "",
                        status: "streaming",
                    })
                    .returning();

                const assistantMessage = toMessageRow(
                    assistantInserted as Partial<CoachMessageRow> | undefined,
                    {
                        thread_id: threadId,
                        role: "coach",
                        text: "",
                        reasoning: null,
                        proposal: null,
                        prescription: null,
                        status: "streaming",
                    },
                    nowIso,
                );

                const [updatedThread] = await tx
                    .update(coachThreads)
                    .set({ updated_at: nowIso })
                    .where(eq(coachThreads.id, threadId))
                    .returning();

                if (updatedThread) {
                    threadSummary = {
                        ...threadSummary,
                        title: updatedThread.title ?? threadSummary.title,
                        created_at: updatedThread.created_at ?? threadSummary.created_at,
                        updated_at: updatedThread.updated_at ?? nowIso,
                    };
                }

                const completedRows = await tx
                    .select({
                        id: coachMessages.id,
                        role: coachMessages.role,
                        text: coachMessages.text,
                    })
                    .from(coachMessages)
                    .where(
                        and(
                            eq(coachMessages.thread_id, threadId),
                            eq(coachMessages.status, "complete"),
                            ne(coachMessages.text, ""),
                        ),
                    )
                    .orderBy(desc(coachMessages.id))
                    .limit(maxContextTurns);

                const contextMessages: CoachMessage[] = [...completedRows]
                    .reverse()
                    .map((row) => ({ role: row.role, text: row.text }));

                return {
                    thread: threadSummary,
                    userMessage,
                    assistantMessage,
                    contextMessages,
                };
            });
        },

        async completeAssistantMessage(params: CompleteAssistantMessageParams): Promise<void> {
            const nowIso = new Date().toISOString();
            await dbInstance.transaction(async (tx) => {
                await tx
                    .update(coachMessages)
                    .set({
                        text: params.text,
                        reasoning: params.reasoning ?? null,
                        proposal: params.proposal ?? null,
                        prescription: params.prescription ?? null,
                        status: params.status,
                    })
                    .where(
                        and(
                            eq(coachMessages.id, params.messageId),
                            eq(coachMessages.thread_id, params.threadId),
                        ),
                    );
                await tx
                    .update(coachThreads)
                    .set({ updated_at: nowIso })
                    .where(eq(coachThreads.id, params.threadId));
            });
        },

        async deleteThread(threadId: string, userId: number): Promise<boolean> {
            const deleted = await dbInstance
                .delete(coachThreads)
                .where(and(eq(coachThreads.id, threadId), eq(coachThreads.user_id, userId)))
                .returning({ id: coachThreads.id });
            return deleted.length > 0;
        },

        async importThreads(
            userId: number,
            sessions: ImportSessionInput[],
        ): Promise<CoachThreadSummary[]> {
            const created: CoachThreadSummary[] = [];

            await dbInstance.transaction(async (tx) => {
                for (const session of sessions) {
                    const messages = Array.isArray(session.messages) ? session.messages : [];
                    const id = crypto.randomUUID();
                    const nowIso = new Date().toISOString();
                    const firstUserLine =
                        messages.find(
                            (m) => m.role === "user" && typeof m.text === "string" && m.text.trim() !== "",
                        )?.text ?? "";
                    const title = sanitizeTitle(session.title, firstUserLine);
                    const updatedAt = parseValidTimestamp(session.updatedAt) ?? nowIso;
                    const createdAt = parseValidTimestamp(session.createdAt) ?? updatedAt;

                    const [threadRow] = await tx
                        .insert(coachThreads)
                        .values({
                            id,
                            user_id: userId,
                            title,
                            created_at: createdAt,
                            updated_at: updatedAt,
                        })
                        .returning();

                    if (messages.length > 0) {
                        const rows = messages.map((message) => ({
                            thread_id: id,
                            role: message.role === "user" ? ("user" as const) : ("coach" as const),
                            text: typeof message.text === "string" ? message.text : "",
                            reasoning:
                                typeof message.reasoning === "string" ? message.reasoning : null,
                            proposal: message.proposal ?? null,
                            prescription: message.prescription ?? null,
                            status: "complete" as const,
                            created_at: parseValidTimestamp(message.created_at) ?? updatedAt,
                        }));
                        await tx.insert(coachMessages).values(rows);
                    }

                    created.push({
                        id,
                        title,
                        message_count: messages.length,
                        created_at: threadRow?.created_at ?? createdAt,
                        updated_at: threadRow?.updated_at ?? updatedAt,
                    });
                }
            });

            return created;
        },
    };
}

export type CoachChatRepository = ReturnType<typeof createCoachChatRepository>;
