/** The three optional recovery activities — one key per rest-day boolean. */
export type RecoveryKey = "walked_10k" | "did_liss" | "did_stretch";

export type RecoveryState = Record<RecoveryKey, boolean>;

/** Nothing done yet — a fresh form, and the state after a successful save. */
export const NO_RECOVERY: RecoveryState = {
    walked_10k: false,
    did_liss: false,
    did_stretch: false,
};

export interface RecoveryActivity {
    key: RecoveryKey;
    label: string;
    emoji: string;
}

/** Single source for the recovery labels (form chips, review toggles, toast). */
export const RECOVERY_ACTIVITIES: readonly RecoveryActivity[] = [
    { key: "walked_10k", label: "10K Steps", emoji: "🚶" },
    { key: "did_liss", label: "LISS Cardio", emoji: "🏃" },
    { key: "did_stretch", label: "Stretching", emoji: "🧎" },
];

/** Labels for the activities that were done, e.g. ["10K Steps", "Stretching"]. */
export function recoveryLabels(state: RecoveryState): string[] {
    return RECOVERY_ACTIVITIES.filter((activity) => state[activity.key]).map((activity) => activity.label);
}
