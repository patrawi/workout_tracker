import { useCallback, useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { coachApi } from "@/lib/api/coach";
import { clearLegacyLocalHistory, collectLegacyLocalSessions } from "../coachHistory";
import type {
    CoachMessage,
    CoachThreadDetail,
    CoachThreadListResponse,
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

export function useCoach(
    activeThreadId: string | null,
    onThreadCreated: (id: string) => void,
) {
    const queryClient = useQueryClient();
    const [limit, setLimit] = useState(PAGE_SIZE);
    const [overlay, setOverlay] = useState<StreamingOverlay | null>(null);
    const [deletingIds, setDeletingIds] = useState<Set<string>>(() => new Set());
    const streamingControllerRef = useRef<AbortController | null>(null);
    const streamOwnerRef = useRef<string | null>(null);
    const previousActiveThreadIdRef = useRef<string | null>(activeThreadId);

    const threadsQuery = useQuery({
        queryKey: ["coach", "threads", limit],
        queryFn: async () => {
            const res = await coachApi.listThreads(limit, 0);
            if (!res.success || !res.data) {
                throw new Error(res.error || "Failed to load chat history");
            }
            return res.data;
        },
        refetchOnMount: "always",
        placeholderData: (previousData: CoachThreadListResponse | undefined) => previousData,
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
        retry: false,
        refetchInterval: (query) => {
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
        if (!controller) return;
        const owner = streamOwnerRef.current;

        // URL catching up to the thread created/continued by this stream.
        if (owner !== null && owner === activeThreadId) return;
        // Pending new thread with URL still bare /coach.
        if (owner === null && activeThreadId === null) return;

        controller.abort();
        streamingControllerRef.current = null;
        streamOwnerRef.current = null;
        // Clear asynchronously so the effect body does not trigger a
        // synchronous cascading render; skip if a new stream already started.
        queueMicrotask(() => {
            if (streamingControllerRef.current === null) setOverlay(null);
        });
    }, [activeThreadId]);

    useEffect(
        () => () => {
            streamingControllerRef.current?.abort();
            streamingControllerRef.current = null;
        },
        [],
    );

    const loadMore = useCallback(() => {
        if (!threadsQuery.data?.hasMore || threadsQuery.isFetching) return;
        setLimit((current) => current + PAGE_SIZE);
    }, [threadsQuery.data?.hasMore, threadsQuery.isFetching]);

    const send = useCallback(
        (rawText: string) => {
            const clean = rawText.trim();
            if (!clean || streamingControllerRef.current) return;

            const controller = new AbortController();
            streamingControllerRef.current = controller;
            streamOwnerRef.current = activeThreadId;
            const originThreadId = activeThreadId;

            setOverlay(() => ({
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
                            streamOwnerRef.current = evt.thread.id;
                            setOverlay((prev) =>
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
                            setOverlay((prev) =>
                                prev ? { ...prev, reasoning: prev.reasoning + evt.text } : prev,
                            );
                        } else if (evt.type === "content") {
                            setOverlay((prev) =>
                                prev ? { ...prev, text: prev.text + evt.text } : prev,
                            );
                        } else if (evt.type === "plan_proposal") {
                            setOverlay((prev) =>
                                prev ? { ...prev, proposal: evt.proposal } : prev,
                            );
                        } else if (evt.type === "session_prescription") {
                            setOverlay((prev) =>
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
                    const threadId = streamOwnerRef.current;
                    if (threadId) {
                        await Promise.all([
                            queryClient.invalidateQueries({
                                queryKey: ["coach", "thread", threadId],
                            }),
                            queryClient.invalidateQueries({ queryKey: ["coach", "threads"] }),
                        ]);
                    } else {
                        await queryClient.invalidateQueries({ queryKey: ["coach", "threads"] });
                    }
                    if (streamingControllerRef.current !== controller) return;
                    streamingControllerRef.current = null;
                    streamOwnerRef.current = null;
                    setOverlay(() => null);
                })
                .catch(async (error: unknown) => {
                    if (
                        controller.signal.aborted ||
                        streamingControllerRef.current !== controller
                    ) {
                        return;
                    }
                    const message = error instanceof Error ? error.message : String(error);
                    const threadId = streamOwnerRef.current;
                    if (threadId) {
                        await Promise.all([
                            queryClient.invalidateQueries({
                                queryKey: ["coach", "thread", threadId],
                            }),
                            queryClient.invalidateQueries({ queryKey: ["coach", "threads"] }),
                        ]);
                        if (streamingControllerRef.current !== controller) return;
                        streamingControllerRef.current = null;
                        streamOwnerRef.current = null;
                        setOverlay(() => null);
                    } else {
                        // Failed before the server created a thread (validation,
                        // auth, config): show the error inline so the user can retry.
                        streamingControllerRef.current = null;
                        streamOwnerRef.current = null;
                        setOverlay((prev) =>
                            prev
                                ? {
                                      ...prev,
                                      status: "error",
                                      error: message,
                                      text: prev.text || `⚠️ ${message}`,
                                  }
                                : prev,
                        );
                        void queryClient.invalidateQueries({ queryKey: ["coach", "threads"] });
                    }
                });
        },
        [activeThreadId, onThreadCreated, queryClient],
    );

    /** Clear the optimistic overlay and detach the UI stream when the user
     *  starts a new chat (the server still finishes and saves the thread). */
    const newChat = useCallback(() => {
        const controller = streamingControllerRef.current;
        if (controller) {
            controller.abort();
            streamingControllerRef.current = null;
            streamOwnerRef.current = null;
            setOverlay(() => null);
        }
    }, []);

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

    return {
        messages,
        send,
        newChat,
        typing,
        threads: threadsQuery.data?.threads ?? [],
        threadsLoading: threadsQuery.isLoading,
        hasMore: threadsQuery.data?.hasMore ?? false,
        loadMore,
        deleteThread,
        deletingIds,
        activeThread: activeThreadQuery.data?.thread ?? null,
        threadLoading,
        threadError,
    };
}
