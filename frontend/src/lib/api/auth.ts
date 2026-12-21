import { api } from "../api-client";

function clearPrivateBrowserState() {
    // Coach history migrated to Postgres; both legacy stores may still hold
    // another user's drafts on this device, so logout must clear them too.
    try {
        localStorage.removeItem("coach:msgs");
        localStorage.removeItem("coach.chatSessions");
    } catch {
        // Storage unavailable — nothing to clear.
    }
    navigator.serviceWorker?.controller?.postMessage({ type: "CLEAR_PRIVATE_CACHES" });
}

export const authApi = {
    verify: () => api.get<{ authenticated: boolean }>("/auth/verify"),

    login: (password: string) =>
        api.post<{ success: boolean }>("/auth/login", { password }),

    googleConfig: () => api.get<{ google_client_id: string | null }>("/auth/google-config"),

    googleLogin: (idToken: string) =>
        api.post<{ success: boolean }>("/auth/google", { id_token: idToken }),

    logout: async () => {
        const res = await api.post<void>("/auth/logout", {});
        clearPrivateBrowserState();
        return res;
    },
};
