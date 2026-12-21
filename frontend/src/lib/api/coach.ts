import { api } from "../api-client";
import type {
    CoachKnowledgeRow,
    CoachMessage,
    CoachPlanGrouped,
    CoachStreamEvent,
    CoachThreadDetail,
    CoachThreadListResponse,
    LegacyImportSession,
    PlanExercise,
    SessionPrescription,
} from "@/features/coach/coach.types";

async function readErrorMessage(res: Response): Promise<string> {
    const fallback = `Stream failed: ${res.status}`;
    try {
        const body = await res.json();
        if (body && typeof body === "object") {
            const error = (body as { error?: unknown }).error;
            if (typeof error === "string" && error.trim()) return error;
            const message = (body as { message?: unknown }).message;
            if (typeof message === "string" && message.trim()) return message;
        }
    } catch {
        // Non-JSON error body — use the status fallback.
    }
    return fallback;
}

export const coachApi = {
    chat: (messages: CoachMessage[]) =>
        api.post<{ reply: string; reasoning?: string; proposal?: { day_type: string; exercises: PlanExercise[] }; prescription?: SessionPrescription }>("/coach/chat", { messages }),

    getPlan: () => api.get<CoachPlanGrouped>("/coach/plan"),

    savePlan: (dayType: string, exercises: PlanExercise[]) =>
        api.put("/coach/plan", { day_type: dayType, exercises }),

    listKnowledge: () =>
        api.get<CoachKnowledgeRow[]>("/coach/knowledge"),

    addKnowledge: (title: string, body: string) =>
        api.post<CoachKnowledgeRow>("/coach/knowledge", { title, body }),

    updateKnowledge: (id: number, data: { title?: string; body?: string }) =>
        api.put<CoachKnowledgeRow>(`/coach/knowledge/${id}`, data),

    deleteKnowledge: (id: number) =>
        api.del(`/coach/knowledge/${id}`),

    reorderKnowledge: (ids: number[]) =>
        api.put("/coach/knowledge/reorder", { ids }),

    listThreads: (limit = 50, offset = 0) =>
        api.get<CoachThreadListResponse>(`/coach/threads?limit=${limit}&offset=${offset}`),

    getThread: (id: string) =>
        api.get<CoachThreadDetail>(`/coach/threads/${encodeURIComponent(id)}`),

    deleteThread: (id: string) =>
        api.del<{ ok: true }>(`/coach/threads/${encodeURIComponent(id)}`),

    importThreads: (sessions: LegacyImportSession[]) =>
        api.post<{ imported: number }>("/coach/threads/import", { sessions }),

    chatStream: async (
        messages: CoachMessage[],
        onEvent: (evt: CoachStreamEvent) => void,
    ): Promise<void> => {
        const res = await fetch("/api/coach/chat/stream", {
            method: "POST",
            credentials: "include",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ messages }),
        });
        if (!res.ok || !res.body) throw new Error(`Stream failed: ${res.status}`);

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            buffer += decoder.decode(value, { stream: true });
            const frames = buffer.split("\n\n");
            buffer = frames.pop() ?? "";
            for (const frame of frames) {
                const line = frame.trim();
                if (!line.startsWith("data:")) continue;
                const evt = JSON.parse(line.slice(5).trim());
                if (evt.error) throw new Error(evt.error);
                if (evt.done) return;
                if (evt.type === "plan_proposal" && evt.proposal) {
                    onEvent({ type: "plan_proposal", proposal: evt.proposal });
                } else if (evt.type === "session_prescription" && evt.prescription) {
                    onEvent({ type: "session_prescription", prescription: evt.prescription });
                } else if (evt.type && evt.text) {
                    onEvent({ type: evt.type, text: evt.text } as CoachStreamEvent);
                }
            }
        }
    },

    sendThreadMessageStream: async (
        payload: { thread_id?: string; message: string },
        onEvent: (evt: CoachStreamEvent) => void,
        signal?: AbortSignal,
    ): Promise<void> => {
        const res = await fetch("/api/coach/threads/stream", {
            method: "POST",
            credentials: "include",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
            signal,
        });
        if (!res.ok) throw new Error(await readErrorMessage(res));
        if (!res.body) throw new Error(`Stream failed: ${res.status}`);

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        try {
            while (true) {
                const { done, value } = await reader.read();
                if (done) break;
                buffer += decoder.decode(value, { stream: true });
                const frames = buffer.split("\n\n");
                buffer = frames.pop() ?? "";
                for (const frame of frames) {
                    const line = frame.trim();
                    if (!line.startsWith("data:")) continue;
                    const evt = JSON.parse(line.slice(5).trim());
                    if (evt.error) throw new Error(evt.error);
                    if (evt.done) return;
                    if (evt.type === "thread" && evt.thread) {
                        onEvent({
                            type: "thread",
                            thread: evt.thread,
                            user_message_id: evt.user_message_id,
                            assistant_message_id: evt.assistant_message_id,
                        });
                    } else if (evt.type === "plan_proposal" && evt.proposal) {
                        onEvent({ type: "plan_proposal", proposal: evt.proposal });
                    } else if (evt.type === "session_prescription" && evt.prescription) {
                        onEvent({ type: "session_prescription", prescription: evt.prescription });
                    } else if (evt.type && evt.text) {
                        onEvent({ type: evt.type, text: evt.text } as CoachStreamEvent);
                    }
                }
            }
        } finally {
            reader.releaseLock();
        }
    },
};
