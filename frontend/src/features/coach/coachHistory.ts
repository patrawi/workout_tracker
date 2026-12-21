// Legacy device-local coach chat history migration helpers. Chat history now
// lives in Postgres (see useCoach / coachApi thread endpoints); this module
// reads old localStorage chats into the server on first visit.
import type { CoachMessage, LegacyImportSession } from "./coach.types";

export const LEGACY_MSGS_KEY = "coach:msgs";
export const LEGACY_SESSIONS_KEY = "coach.chatSessions";

const TITLE_MAX_CHARS = 60;

/** Chat title = the first user line, trimmed to TITLE_MAX_CHARS. */
export function titleFromMessages(messages: CoachMessage[]): string {
    const first = messages.find((m) => m.role === "user")?.text.trim() ?? "";
    if (!first) return "New chat";
    return first.length > TITLE_MAX_CHARS ? first.slice(0, TITLE_MAX_CHARS - 1) + "…" : first;
}

function readStorage(key: string): string | null {
    try {
        if (typeof localStorage === "undefined") return null;
        return localStorage.getItem(key);
    } catch {
        return null;
    }
}

function readStorageJson(key: string): unknown {
    const raw = readStorage(key);
    if (!raw) return null;
    try {
        return JSON.parse(raw);
    } catch {
        return null;
    }
}

function isMeaningfulMessage(message: CoachMessage): boolean {
    return (
        (typeof message.text === "string" && message.text.trim() !== "") ||
        (typeof message.reasoning === "string" && message.reasoning.trim() !== "") ||
        Boolean(message.proposal) ||
        Boolean(message.prescription)
    );
}

function sanitizeLegacyMessages(raw: unknown): CoachMessage[] {
    if (!Array.isArray(raw)) return [];
    const messages: CoachMessage[] = [];
    for (const item of raw) {
        if (!item || typeof item !== "object") continue;
        const candidate = item as Partial<CoachMessage>;
        const rawRole = (candidate as { role?: string }).role;
        const role: "user" | "coach" | null =
            rawRole === "user" ? "user" : rawRole === "coach" || rawRole === "assistant" ? "coach" : null;
        if (!role) continue;
        const message: CoachMessage = {
            role,
            text: typeof candidate.text === "string" ? candidate.text : "",
            ...(typeof candidate.reasoning === "string" ? { reasoning: candidate.reasoning } : {}),
            ...(candidate.proposal ? { proposal: candidate.proposal } : {}),
            ...(candidate.prescription ? { prescription: candidate.prescription } : {}),
        };
        if (!isMeaningfulMessage(message)) continue;
        messages.push(message);
    }
    return messages;
}

function normalizeLegacyTitle(rawTitle: string | undefined, messages: CoachMessage[]): string {
    const clean = typeof rawTitle === "string" ? rawTitle.trim() : "";
    if (!clean) return titleFromMessages(messages);
    return clean.length > TITLE_MAX_CHARS ? clean.slice(0, TITLE_MAX_CHARS - 1) + "…" : clean;
}

/**
 * Read both legacy localStorage stores and return the deduplicated sessions
 * to import into Postgres. Corrupt JSON or malformed entries are ignored;
 * empty placeholder bubbles are dropped. Never throws.
 */
export function collectLegacyLocalSessions(): LegacyImportSession[] {
    const sessions: LegacyImportSession[] = [];
    const seenIds = new Set<string>();
    const seenFingerprints = new Set<string>();

    const pushSession = (session: LegacyImportSession, id?: string) => {
        if (session.messages.length === 0) return;
        if (id) {
            if (seenIds.has(id)) return;
            seenIds.add(id);
        }
        const fingerprint = session.messages
            .map((m) => `${m.role}\u0000${m.text}\u0000${m.reasoning ?? ""}`)
            .join("\u0001");
        if (seenFingerprints.has(fingerprint)) return;
        seenFingerprints.add(fingerprint);
        sessions.push(session);
    };

    const activeMessages = sanitizeLegacyMessages(readStorageJson(LEGACY_MSGS_KEY));
    if (activeMessages.length > 0) {
        pushSession({
            title: titleFromMessages(activeMessages),
            updatedAt: Date.now(),
            messages: activeMessages,
        });
    }

    const archived = readStorageJson(LEGACY_SESSIONS_KEY);
    if (Array.isArray(archived)) {
        for (const item of archived) {
            if (!item || typeof item !== "object") continue;
            const entry = item as Record<string, unknown>;
            const messages = sanitizeLegacyMessages(entry.messages);
            if (messages.length === 0) continue;
            const id =
                typeof entry.id === "string" && entry.id.trim() !== ""
                    ? entry.id.trim()
                    : undefined;
            const rawUpdatedAt = entry.updatedAt;
            const updatedAt =
                typeof rawUpdatedAt === "number" && Number.isFinite(rawUpdatedAt)
                    ? rawUpdatedAt
                    : typeof rawUpdatedAt === "string" && rawUpdatedAt.trim() !== ""
                      ? rawUpdatedAt
                      : undefined;
            pushSession(
                {
                    title: normalizeLegacyTitle(
                        typeof entry.title === "string" ? entry.title : undefined,
                        messages,
                    ),
                    ...(updatedAt !== undefined ? { updatedAt } : {}),
                    messages,
                },
                id,
            );
        }
    }

    return sessions;
}

/** Remove both legacy localStorage stores (call only after a successful import
 * or on logout). */
export function clearLegacyLocalHistory(): void {
    try {
        if (typeof localStorage === "undefined") return;
        localStorage.removeItem(LEGACY_MSGS_KEY);
        localStorage.removeItem(LEGACY_SESSIONS_KEY);
    } catch {
        // Storage unavailable — nothing to clear.
    }
}
