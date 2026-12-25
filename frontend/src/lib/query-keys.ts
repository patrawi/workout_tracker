export const queryKeys = {
    workouts: {
        all: ["workouts"] as const,
        list: () => [...queryKeys.workouts.all, "list"] as const,
        byDate: (date: string) => [...queryKeys.workouts.all, "byDate", date] as const,
        latestByExercise: () => [...queryKeys.workouts.all, "latestByExercise"] as const,
    },
    profile: {
        all: ["profile"] as const,
    },
    bodyweight: {
        all: ["bodyweight"] as const,
        list: (range: string) => [...queryKeys.bodyweight.all, "list", range] as const,
    },
    nutrition: {
        all: ["nutrition"] as const,
        byDate: (date: string) => [...queryKeys.nutrition.all, "byDate", date] as const,
        dates: () => [...queryKeys.nutrition.all, "dates"] as const,
    },
    water: {
        all: ["water"] as const,
        byDate: (date: string) => [...queryKeys.water.all, "byDate", date] as const,
    },
    analytics: {
        all: ["analytics"] as const,
        exercises: () => [...queryKeys.analytics.all, "exercises"] as const,
        exerciseData: (exercise: string, range: string) =>
            [...queryKeys.analytics.all, "exerciseData", exercise, range] as const,
        notes: (exercise: string) =>
            [...queryKeys.analytics.all, "notes", exercise] as const,
        volume: (days: string) => [...queryKeys.analytics.all, "volume", days] as const,
    },
    heatmap: {
        all: ["heatmap"] as const,
    },
    history: {
        all: ["history"] as const,
        dates: () => [...queryKeys.history.all, "dates"] as const,
        detail: (date: string) => [...queryKeys.history.all, "detail", date] as const,
    },
    mealObservations: {
        all: ["mealObservations"] as const,
        pending: () => [...queryKeys.mealObservations.all, "pending"] as const,
        /** id may be null while the consuming query is disabled — never a fake id. */
        detail: (id: number | null) => [...queryKeys.mealObservations.all, "detail", id] as const,
        referenceSearch: (q: string) =>
            [...queryKeys.mealObservations.all, "referenceSearch", q] as const,
    },
    gyms: {
        all: ["gyms"] as const,
        list: () => [...queryKeys.gyms.all, "list"] as const,
    },
};
