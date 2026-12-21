import { useEffect, useRef, type RefObject } from "react";

/**
 * Announce a loading state through a persistent visually-hidden live region.
 * The region must stay mounted outside the skeleton container; repeated
 * messages get a trailing no-break space so VoiceOver re-announces them.
 */
export function useLiveStatusAnnouncement<T extends HTMLElement>(
    statusRef: RefObject<T | null>,
    loading: boolean,
    message: string,
): void {
    const lastMessageRef = useRef("");

    useEffect(() => {
        const status = statusRef.current;
        if (!status) return;
        if (loading) {
            let next = message;
            if (next === lastMessageRef.current) next += "\u00A0";
            lastMessageRef.current = next;
            status.textContent = next;
        } else {
            status.textContent = "";
        }
    }, [loading, message, statusRef]);
}
