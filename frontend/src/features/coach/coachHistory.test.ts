import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import {
    LEGACY_MSGS_KEY,
    LEGACY_SESSIONS_KEY,
    clearLegacyLocalHistory,
    collectLegacyLocalSessions,
    sessionFromMessages,
    titleFromMessages,
    upsertSession,
    type CoachChatSession,
} from "./coachHistory";
import type { CoachMessage } from "./coach.types";

const user = (text: string): CoachMessage => ({ role: "user", text });
const coach = (text: string): CoachMessage => ({ role: "coach", text });

describe("titleFromMessages", () => {
    test("uses the first user line and trims to 60 chars with an ellipsis", () => {
        const long = "a".repeat(80);
        expect(titleFromMessages([user(long)])).toHaveLength(60);
        expect(titleFromMessages([user(long)])!.endsWith("…")).toBe(true);
        expect(titleFromMessages([user("สวัสดีครับ"), coach("hi")])).toBe("สวัสดีครับ");
    });

    test("falls back to 'New chat' when there is no user text", () => {
        expect(titleFromMessages([coach("welcome")])).toBe("New chat");
        expect(titleFromMessages([])).toBe("New chat");
    });
});

describe("upsertSession", () => {
    const session = (id: string): CoachChatSession => ({
        id,
        title: `t-${id}`,
        updatedAt: 0,
        messages: [user("hi")],
    });

    test("prepends new sessions and keeps the newest first", () => {
        const list = upsertSession(upsertSession([], session("a")), session("b"));
        expect(list.map((s) => s.id)).toEqual(["b", "a"]);
    });

    test("re-upserting the same id replaces in place at the top, never duplicates", () => {
        let list = upsertSession(upsertSession([], session("a")), session("b"));
        list = upsertSession(list, session("a"));
        expect(list.map((s) => s.id)).toEqual(["a", "b"]);
    });

    test("caps the archive at 20 sessions, dropping the oldest", () => {
        let list: CoachChatSession[] = [];
        for (let i = 0; i < 25; i++) list = upsertSession(list, session(`s${i}`));
        expect(list).toHaveLength(20);
        expect(list.map((s) => s.id)).not.toContain("s0");
        expect(list[0]!.id).toBe("s24");
    });
});

describe("sessionFromMessages", () => {
    test("skips the empty streaming placeholder and returns null for an empty chat", () => {
        expect(sessionFromMessages("x", [coach("")])).toBeNull();
        expect(sessionFromMessages("x", [])).toBeNull();
    });

    test("keeps chats that only carry a proposal or prescription (no text)", () => {
        const s = sessionFromMessages("x", [
            user("plan"),
            { role: "coach", text: "", proposal: { day_type: "Push", exercises: [] } },
        ]);
        expect(s).not.toBeNull();
        expect(s!.title).toBe("plan");
        expect(s!.messages).toHaveLength(2);
    });
});

function createMemoryStorage(): Storage {
    const map = new Map<string, string>();
    return {
        get length() {
            return map.size;
        },
        clear() {
            map.clear();
        },
        getItem(key: string) {
            return map.has(key) ? map.get(key)! : null;
        },
        key(index: number) {
            return Array.from(map.keys())[index] ?? null;
        },
        removeItem(key: string) {
            map.delete(key);
        },
        setItem(key: string, value: string) {
            map.set(key, value);
        },
    };
}

describe("collectLegacyLocalSessions", () => {
    let storage: Storage;
    const originalLocalStorage = globalThis.localStorage;

    beforeEach(() => {
        storage = createMemoryStorage();
        Object.defineProperty(globalThis, "localStorage", {
            value: storage,
            configurable: true,
            writable: true,
        });
    });

    afterEach(() => {
        Object.defineProperty(globalThis, "localStorage", {
            value: originalLocalStorage,
            configurable: true,
            writable: true,
        });
    });

    test("merges coach:msgs and coach.chatSessions, dropping empty placeholders", () => {
        storage.setItem(
            LEGACY_MSGS_KEY,
            JSON.stringify([user("active question"), coach("active answer"), coach("")]),
        );
        storage.setItem(
            LEGACY_SESSIONS_KEY,
            JSON.stringify([
                {
                    id: "s1",
                    title: "Older chat",
                    updatedAt: 1_700_000_000_000,
                    messages: [user("old q"), coach(""), coach("old a")],
                },
                {
                    // Duplicate id — deduplicated.
                    id: "s1",
                    title: "Duplicate",
                    updatedAt: 1_700_000_000_001,
                    messages: [user("other q"), coach("other a")],
                },
                {
                    id: "empty",
                    title: "Nothing here",
                    updatedAt: 1_700_000_000_002,
                    messages: [coach(""), { role: "coach", text: "", reasoning: "   " }],
                },
            ]),
        );

        const sessions = collectLegacyLocalSessions();

        expect(sessions).toHaveLength(2);
        expect(sessions[0]).toMatchObject({ title: "active question" });
        expect(sessions[0]!.messages).toEqual([
            user("active question"),
            coach("active answer"),
        ]);
        expect(sessions[1]).toMatchObject({
            title: "Older chat",
            updatedAt: 1_700_000_000_000,
        });
        expect(sessions[1]!.messages).toEqual([user("old q"), coach("old a")]);
    });

    test("handles malformed JSON and malformed entries without throwing", () => {
        storage.setItem(LEGACY_MSGS_KEY, "{not json");
        storage.setItem(LEGACY_SESSIONS_KEY, "[{\"id\":\"x\",\"messages\":\"nope\"}, null, 5");

        expect(collectLegacyLocalSessions()).toEqual([]);

        storage.setItem(
            LEGACY_SESSIONS_KEY,
            JSON.stringify([
                { id: "x", messages: "nope" },
                null,
                {
                    title: "no title needed",
                    messages: [user("hi"), { role: "assistant", text: "coerced to coach" }],
                },
            ]),
        );
        const sessions = collectLegacyLocalSessions();
        expect(sessions).toHaveLength(1);
        expect(sessions[0]!.messages.map((m) => m.role)).toEqual(["user", "coach"]);
    });

    test("skips wholly empty stores and truncates overly long titles", () => {
        storage.setItem(LEGACY_MSGS_KEY, JSON.stringify([coach("")]));
        storage.setItem(
            LEGACY_SESSIONS_KEY,
            JSON.stringify([
                { id: "long", title: "z".repeat(90), messages: [user("hi")] },
            ]),
        );

        const sessions = collectLegacyLocalSessions();
        expect(sessions).toHaveLength(1);
        expect(sessions[0]!.title).toHaveLength(60);
        expect(sessions[0]!.title.endsWith("…")).toBe(true);
    });

    test("clearLegacyLocalHistory removes both legacy keys only", () => {
        storage.setItem(LEGACY_MSGS_KEY, "[]");
        storage.setItem(LEGACY_SESSIONS_KEY, "[]");
        storage.setItem("other-key", "keep");

        clearLegacyLocalHistory();

        expect(storage.getItem(LEGACY_MSGS_KEY)).toBeNull();
        expect(storage.getItem(LEGACY_SESSIONS_KEY)).toBeNull();
        expect(storage.getItem("other-key")).toBe("keep");
    });
});
