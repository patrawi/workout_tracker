import { useCallback, useEffect, useRef, useState } from "react";
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { coachApi } from "@/lib/api/coach";
import { clearLegacyLocalHistory, collectLegacyLocalSessions } from "../coachHistory";
import type {
    CoachMessage,
    CoachThreadDetail,
    CoachThreadListResponse,
    CoachThreadSummary,
    PlanProposal,
    SessionPrescription,
} from "../coach.types";

const PAGE_SIZE = 50;
const STREAMING_POLL_MS = 1500;
const STREAMING_STALE_MS = 120_000;

export const INTERRUPTED_MESSAGE = "⚠️ Response was interrupted. Please try sending again.";

interface StreamingOverlay {
    /** Thread the overlay belongs to; null while a brand-new thread is being created. */
    threadId: string | null;
    /** The activeThreadId when send() started (null for a new chat from welcome). */
    originThreadId: string | null;
    userMessageId?: number;
    assistantMessageId?: number;
    userText: string;
    text: string;
    reasoning: string;
    proposal?: PlanProposal;
    prescription?: SessionPrescription;
    status: "streaming" | "complete" | "error";
    error?: string;
}

let legacyImportPromise: Promise<boolean> | null = null;

/** Run the one-time localStorage → Postgres migration. The module-level
 *  promise prevents React StrictMode's double mount in dev from importing
 *  the same legacy sessions twice. */
function importLegacyOnce(): Promise<boolean> {
    if (!legacyImportPromise) {
        legacyImportPromise = (async () => {
            const sessions = collectLegacyLocalSessions();
            if (sessions.length === 0) return false;
            const res = await coachApi.importThreads(sessions);
            if (!res.success) {
                throw new Error(res.error || "Failed to import chat history");
            }
            clearLegacyLocalHistory();
            return true;
        })().catch(() => {
            // Keep legacy keys on failure so a later visit can retry.
            legacyImportPromise = null;
            return false;
        });
    }
    return legacyImportPromise;
}

function isStaleStreaming(createdAt?: string): boolean {
    if (!createdAt) return false;
    const timestamp = new Date(createdAt).getTime();
    if (!Number.isFinite(timestamp)) return false;
    return Date.now() - timestamp >= STREAMING_STALE_MS;
}

function withInterruptedFallback(messages: CoachMessage[]): CoachMessage[] {
    if (messages.length === 0) return messages;
    const last = messages[messages.length - 1];
    if (!last || last.role !== "coach" || last.status !== "streaming") return messages;
    if (!isStaleStreaming(last.created_at)) return messages;
    const partial = last.text.trim();
    return [
        ...messages.slice(0, -1),
        {
            ...last,
            text: partial ? `${last.text}\n\n${INTERRUPTED_MESSAGE}` : INTERRUPTED_MESSAGE,
            status: "error",
        },
    ];
}

function overlayMatchesThread(overlay: StreamingOverlay, activeThreadId: string | null): boolean {
    if (activeThreadId === null) return overlay.originThreadId === null;
    return overlay.threadId === activeThreadId;
}

function overlayToMessages(overlay: StreamingOverlay): CoachMessage[] {
    const coachText =
        overlay.text ||
        (overlay.status === "error" && overlay.error ? `⚠️ ${overlay.error}` : "");
    return [
        { role: "user", text: overlay.userText },
        {
            role: "coach",
            text: coachText,
            reasoning: overlay.reasoning || undefined,
            proposal: overlay.proposal,
            prescription: overlay.prescription,
            status: overlay.status,
        },
    ];
}

/** Flatten paginated history, deduplicating by id while preserving order. */
function flattenThreadPages(pages: CoachThreadListResponse[]): CoachThreadSummary[] {
    const seen = new Set<string>();
    const threads: CoachThreadSummary[] = [];
    for (const page of pages) {
        for (const thread of page.threads) {
            if (seen.has(thread.id)) continue;
            seen.add(thread.id);
            threads.push(thread);
        }
    }
    return threads;
}

export function useCoach(
    activeThreadId: string | null,
    onThreadCreated: (id: string) => void,
) {
    const queryClient = useQueryClient();
    const [overlay, setOverlay] = useState<StreamingOverlay | null>(null);
    const [deletingIds, setDeletingIds] = useState<Set<string>>(() => new Set());
    const overlayRef = useRef<StreamingOverlay | null>(null);
    const streamingControllerRef = useRef<AbortController | null>(null);
    const streamOwnerRef = useRef<string | null>(null);
    const previousActiveThreadIdRef = useRef<string | null>(activeThreadId);

    const writeOverlay = useCallback(
        (updater: (prev: StreamingOverlay | null) => StreamingOverlay | null) => {
            const next = updater(overlayRef.current);
            overlayRef.current = next;
            setOverlay(next);
        },
        [],
    );

    const scheduleClearOverlay = useCallback(() => {
        overlayRef.current = null;
        // Defer the state update so the effect body never triggers a
        // synchronous cascading render.
        queueMicrotask(() => {
            if (overlayRef.current === null) setOverlay(null);
        });
    }, []);

    const threadsQuery = useInfiniteQuery({
        queryKey: ["coach", "threads"],
        queryFn: async ({ pageParam }) => {
            const res = await coachApi.listThreads(PAGE_SIZE, pageParam);
            if (!res.success || !res.data) {
                throw new Error(res.error || "Failed to load chat history");
            }
            return res.data;
        },
        initialPageParam: 0,
        getNextPageParam: (lastPage, allPages) =>
            lastPage.hasMore
                ? allPages.reduce((sum, page) => sum + page.threads.length, 0)
                : undefined,
        refetchOnMount: "always",
    });

    const activeThreadQuery = useQuery({
        queryKey: ["coach", "thread", activeThreadId],
        queryFn: async () => {
            if (!activeThreadId) throw new Error("No chat selected");
            const res = await coachApi.getThread(activeThreadId);
            if (!res.success || !res.data) {
                throw new Error(res.error || "Chat thread not found");
            }
            return res.data;
        },
        enabled: Boolean(activeThreadId),
        refetchOnMount: "always",
        staleTime: 0,
        retry: false,
        refetchInterval: (query) => {
            // This tab owns the live SSE stream for the active thread; polling is
            // only for recovering a server-side generation without a local stream.
            if (
                streamingControllerRef.current !== null &&
                streamOwnerRef.current === activeThreadId
            ) {
                return false;
            }
            const data = query.state.data as CoachThreadDetail | undefined;
            const last = data?.messages?.at(-1);
            if (!last || last.role !== "coach" || last.status !== "streaming") {
                return false;
            }
            if (isStaleStreaming(last.created_at)) return false;
            return STREAMING_POLL_MS;
        },
    });

    // One-time legacy localStorage migration (guarded across StrictMode mounts).
    useEffect(() => {
        let cancelled = false;
        void importLegacyOnce().then((imported) => {
            if (cancelled || !imported) return;
            void queryClient.invalidateQueries({ queryKey: ["coach", "threads"] });
        });
        return () => {
            cancelled = true;
        };
    }, [queryClient]);

    // Detach the UI listener when the user switches threads or starts a new
    // chat while streaming. The server keeps generating and saving the reply.
    useEffect(() => {
        const previous = previousActiveThreadIdRef.current;
        previousActiveThreadIdRef.current = activeThreadId;
        if (previous === activeThreadId) return;

        const controller = streamingControllerRef.current;
        const owner = streamOwnerRef.current;
        const currentOverlay = overlayRef.current;

        // Intentional null -> newThreadId transition triggered by onThreadCreated
        // for the same in-flight send: preserve the optimistic overlay/stream.
        if (controller && previous === null && owner !== null && owner === activeThreadId) {
            return;
        }

        if (controller) {
            controller.abort();
            streamingControllerRef.current = null;
            const detachedThreadId = owner ?? currentOverlay?.threadId ?? null;
            streamOwnerRef.current = null;
            if (detachedThreadId) {
                void queryClient.invalidateQueries({
                    queryKey: ["coach", "thread", detachedThreadId],
                });
            }
            void queryClient.invalidateQueries({ queryKey: ["coach", "threads"] });
            scheduleClearOverlay();
            return;
        }

        // No active network stream, but a completed/error/pre-turn overlay may
        // still be pinned: navigating away clears it unconditionally.
        if (currentOverlay) {
            streamOwnerRef.current = null;
            scheduleClearOverlay();
        }
    }, [activeThreadId, queryClient, scheduleClearOverlay]);

    useEffect(
        () => () => {
            streamingControllerRef.current?.abort();
            streamingControllerRef.current = null;
        },
        [],
    );

    const { hasNextPage, isFetchingNextPage, fetchNextPage } = threadsQuery;
    const loadMore = useCallback(() => {
        if (hasNextPage && !isFetchingNextPage) void fetchNextPage();
    }, [hasNextPage, isFetchingNextPage, fetchNextPage]);

    const deleteMutation = useMutation({
        mutationFn: async (id: string) => {
            const res = await coachApi.deleteThread(id);
            if (!res.success) throw new Error(res.error || "Failed to delete chat");
            return res.data;
        },
        onSuccess: (_data, id) => {
            queryClient.removeQueries({ queryKey: ["coach", "thread", id] });
            void queryClient.invalidateQueries({ queryKey: ["coach", "threads"] });
        },
    });
    const deleteMutate = deleteMutation.mutate;

    const deleteThread = useCallback(
        (id: string) => {
            setDeletingIds((prev) => {
                const next = new Set(prev);
                next.add(id);
                return next;
            });
            deleteMutate(id, {
                onSettled: () => {
                    setDeletingIds((prev) => {
                        const next = new Set(prev);
                        next.delete(id);
                        return next;
                    });
                },
            });
        },
        [deleteMutate],
    );

    const overlayForActive =
        overlay && overlayMatchesThread(overlay, activeThreadId) ? overlay : null;
    const persistedMessages = activeThreadId
        ? withInterruptedFallback(activeThreadQuery.data?.messages ?? [])
        : [];

    let messages: CoachMessage[] = [];
    if (overlayForActive) {
        const persistedWithoutOverlay = persistedMessages.filter(
            (message) =>
                message.id === undefined ||
                (message.id !== overlayForActive.userMessageId &&
                    message.id !== overlayForActive.assistantMessageId),
        );
        messages = [...persistedWithoutOverlay, ...overlayToMessages(overlayForActive)];
    } else if (activeThreadId) {
        messages = persistedMessages;
    }

    const lastMessage = messages[messages.length - 1];
    const persistedStreamingFresh =
        lastMessage?.role === "coach" &&
        lastMessage.status === "streaming" &&
        !isStaleStreaming(lastMessage.created_at);
    const typing = overlayForActive?.status === "streaming" || persistedStreamingFresh;

    const threadLoading =
        Boolean(activeThreadId) && activeThreadQuery.isLoading && !overlayForActive;
    const threadError =
        Boolean(activeThreadId) && activeThreadQuery.isError && !overlayForActive
            ? activeThreadQuery.error instanceof Error
                ? activeThreadQuery.error.message
                : "Chat thread not found"
            : null;

    const finishAndSyncTurn = useCallback(
        async (controller: AbortController) => {
            if (streamingControllerRef.current !== controller) return;
            const threadId = streamOwnerRef.current;
            if (threadId) {
                await Promise.all([
                    queryClient.invalidateQueries({ queryKey: ["coach", "thread", threadId] }),
                    queryClient.invalidateQueries({ queryKey: ["coach", "threads"] }),
                ]);
            } else {
                await queryClient.invalidateQueries({ queryKey: ["coach", "threads"] });
            }
            if (streamingControllerRef.current !== controller) return;
            streamingControllerRef.current = null;
            streamOwnerRef.current = null;
            writeOverlay(() => null);
        },
        [queryClient, writeOverlay],
    );

    const send = useCallback(
        (rawText: string) => {
            const clean = rawText.trim();
            // Block duplicate sends while local streaming, post-refresh polling
            // (typing), initial thread hydration, or a thread load error.
            if (
                !clean ||
                streamingControllerRef.current ||
                typing ||
                threadLoading ||
                Boolean(threadError)
            ) {
                return;
            }

            const controller = new AbortController();
            streamingControllerRef.current = controller;
            streamOwnerRef.current = activeThreadId;
            const originThreadId = activeThreadId;
            let turnCreated = false;

            writeOverlay(() => ({
                threadId: activeThreadId,
                originThreadId,
                userText: clean,
                text: "",
                reasoning: "",
                status: "streaming",
            }));

            coachApi
                .sendThreadMessageStream(
                    {
                        ...(activeThreadId ? { thread_id: activeThreadId } : {}),
                        message: clean,
                    },
                    (evt) => {
                        if (
                            controller.signal.aborted ||
                            streamingControllerRef.current !== controller
                        ) {
                            return;
                        }
                        if (evt.type === "thread") {
                            turnCreated = true;
                            streamOwnerRef.current = evt.thread.id;
                            writeOverlay((prev) =>
                                prev
                                    ? {
                                          ...prev,
                                          threadId: evt.thread.id,
                                          userMessageId: evt.user_message_id,
                                          assistantMessageId: evt.assistant_message_id,
                                      }
                                    : prev,
                            );
                            onThreadCreated(evt.thread.id);
                            void queryClient.invalidateQueries({
                                queryKey: ["coach", "threads"],
                            });
                        } else if (evt.type === "reasoning") {
                            writeOverlay((prev) =>
                                prev ? { ...prev, reasoning: prev.reasoning + evt.text } : prev,
                            );
                        } else if (evt.type === "content") {
                            writeOverlay((prev) =>
                                prev ? { ...prev, text: prev.text + evt.text } : prev,
                            );
                        } else if (evt.type === "plan_proposal") {
                            writeOverlay((prev) =>
                                prev ? { ...prev, proposal: evt.proposal } : prev,
                            );
                        } else if (evt.type === "session_prescription") {
                            writeOverlay((prev) =>
                                prev ? { ...prev, prescription: evt.prescription } : prev,
                            );
                        }
                    },
                    controller.signal,
                )
                .then(async () => {
                    if (
                        controller.signal.aborted ||
                        streamingControllerRef.current !== controller
                    ) {
                        return;
                    }
                    await finishAndSyncTurn(controller);
                })
                .catch(async (error: unknown) => {
                    if (
                        controller.signal.aborted ||
                        streamingControllerRef.current !== controller
                    ) {
                        return;
                    }
                    const message = error instanceof Error ? error.message : String(error);

                    if (turnCreated) {
                        // The server created the turn and persisted the error
                        // reply in Postgres; sync from cache, then clear overlay.
                        await finishAndSyncTurn(controller);
                    } else {
                        // Failed before a turn was created (400/409/502/network):
                        // keep the error visible inline so the user can retry or
                        // dismiss it explicitly.
                        streamingControllerRef.current = null;
                        streamOwnerRef.current = null;
                        writeOverlay((prev) =>
                            prev
                                ? {
                                      ...prev,
                                      status: "error",
                                      error: message,
                                      text: prev.text || `⚠️ ${message}`,
                                  }
                                : prev,
                        );
                    }
                });
        },
        [
            activeThreadId,
            finishAndSyncTurn,
            onThreadCreated,
            queryClient,
            threadError,
            threadLoading,
            typing,
            writeOverlay,
        ],
    );

    /** Clear the optimistic overlay and detach the UI stream when the user
     *  starts a new chat (the server still finishes and saves the thread). */
    const newChat = useCallback(() => {
        const controller = streamingControllerRef.current;
        const owner = streamOwnerRef.current ?? overlayRef.current?.threadId ?? null;
        if (controller) {
            controller.abort();
            streamingControllerRef.current = null;
            if (owner) {
                void queryClient.invalidateQueries({ queryKey: ["coach", "thread", owner] });
            }
            void queryClient.invalidateQueries({ queryKey: ["coach", "threads"] });
        }
        streamOwnerRef.current = null;
        overlayRef.current = null;
        setOverlay(null);
    }, [queryClient]);

    const threads = flattenThreadPages(threadsQuery.data?.pages ?? []);

    return {
        messages,
        send,
        newChat,
        typing,
        threads,
        threadsLoading: threadsQuery.isLoading,
        hasMore: Boolean(threadsQuery.hasNextPage),
        loadingMore: threadsQuery.isFetchingNextPage,
        loadMore,
        deleteThread,
        deletingIds,
        activeThread: activeThreadQuery.data?.thread ?? null,
        threadLoading,
        threadError,
    };
}
