import { useState } from "react";
import { Link } from "react-router-dom";
import { Calendar, ChevronLeft, ChevronRight } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { historyApi, type HistoryDate } from "@/lib/api";
import { queryKeys } from "@/lib/query-keys";
import { formatHistoryDate } from "@/lib/date-utils";

const ITEMS_PER_PAGE = 10;
const TAG_PILL_BASE = "inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-0.5 rounded-full border";

export default function HistoryPage() {
    const [currentPage, setCurrentPage] = useState(1);

    const { data: dates = [], isLoading, error } = useQuery({
        queryKey: queryKeys.history.dates(),
        queryFn: async () => {
            const res = await historyApi.getDates();
            if (res.success && res.data) return res.data;
            throw new Error(res.error || "Failed to fetch history dates");
        },
    });

    const totalPages = Math.ceil(dates.length / ITEMS_PER_PAGE);
    const paginatedDates = dates.slice(
        (currentPage - 1) * ITEMS_PER_PAGE,
        currentPage * ITEMS_PER_PAGE
    );

    if (isLoading) {
        return (
            <main className="pt-2 sm:pt-4 pb-16 max-w-4xl mx-auto px-4 sm:px-6" aria-busy="true">
                <header className="mb-6">
                    <h1 className="page-title">History</h1>
                    <p className="text-sm text-[var(--muted-foreground)] mt-1.5">
                        Daily training, nutrition, and recovery log.
                    </p>
                </header>
                <div className="animate-pulse space-y-3">
                    {[0, 1, 2, 3, 4].map((i) => (
                        <div key={i} className="h-20 rounded-2xl bg-[var(--card)]/50 border border-[var(--border)]/40" />
                    ))}
                </div>
            </main>
        );
    }

    if (error) {
        return (
            <div className="pt-8 text-center" style={{ color: "oklch(0.75 0.15 25)" }}>
                <p>{error.message}</p>
            </div>
        );
    }

    if (dates.length === 0) {
        return (
            <div className="pt-24 text-center text-[var(--muted-foreground)] animate-fade-in">
                <div className="w-16 h-16 rounded-full mx-auto mb-6 flex items-center justify-center" style={{ background: "oklch(0.22 0.015 260 / 0.5)" }}>
                    <Calendar className="w-8 h-8 text-[var(--muted-foreground)] opacity-50" />
                </div>
                <h2 className="text-2xl font-bold text-[var(--foreground)] mb-2 tracking-tight">No History Yet</h2>
                <p>Log a workout or meal from the Home page to get started.</p>
            </div>
        );
    }

    return (
        <main className="pt-2 sm:pt-4 pb-16 animate-fade-in max-w-4xl mx-auto px-4 sm:px-6">
            <header className="mb-6">
                <h1 className="page-title">History</h1>
                <p className="text-sm text-[var(--muted-foreground)] mt-1.5">
                    Daily training, nutrition, and recovery log.
                </p>
            </header>

            <div className="flex flex-col gap-3 relative z-0">
                {paginatedDates.map((entry: HistoryDate, index: number) => {
                    const parts = formatHistoryDate(entry.date).split(",");
                    const weekday = parts[0];
                    const formattedDate = parts.slice(1).join(",");
                    const dayNum = entry.date.split("-")[2];

                    return (
                        <Link
                            key={entry.date}
                            to={`/history/${entry.date}`}
                            className={`block ${index >= 5 ? "deferred-list-item" : ""}`}
                        >
                            <div
                                className="relative group rounded-2xl p-4 sm:p-5 flex items-center justify-between transition-colors duration-200 cursor-pointer overflow-hidden bg-[var(--card)]/60 backdrop-blur-md border border-[var(--border)]/60 hover:border-[var(--accent-border)] hover:bg-[var(--color-surface-200)]/60"
                            >
                                <div className="flex items-center gap-3.5 sm:gap-5 relative z-10 w-full min-w-0">
                                    {/* Date Bubble */}
                                    <div className="flex flex-col items-center justify-center w-12 h-12 sm:w-14 sm:h-14 shrink-0 rounded-xl bg-[var(--color-surface-200)] border border-[var(--border)]">
                                        <span className="text-[11px] font-semibold text-[var(--muted-foreground)] uppercase tracking-wider leading-none">
                                            {weekday}
                                        </span>
                                        <span className="text-base sm:text-xl font-bold text-[var(--foreground)] tabular-nums mt-1 leading-none">
                                            {dayNum}
                                        </span>
                                    </div>

                                    {/* Main Content */}
                                    <div className="flex-1 min-w-0">
                                        <h2 className="text-base sm:text-lg font-bold text-[var(--foreground)] leading-snug">
                                            {formattedDate}
                                        </h2>

                                        {/* Activity Tags (emerald/cyan for workout & nutrition, purple for rest per DESIGN.md) */}
                                        <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                                            {entry.hasWorkout ? (
                                                <span className={`${TAG_PILL_BASE} bg-[var(--accent-surface)] text-[var(--color-glow-cyan)] border-[var(--accent-border)]`}>
                                                    Workout
                                                </span>
                                            ) : null}
                                            {entry.hasRestDay ? (
                                                <span className={`${TAG_PILL_BASE} bg-[var(--purple-surface)] text-purple-300 border-purple-400/30`}>
                                                    Rest Day
                                                </span>
                                            ) : null}
                                            {entry.hasNutrition ? (
                                                <span className={`${TAG_PILL_BASE} bg-[var(--accent-surface)] text-[var(--color-accent-400)] border-[var(--accent-border)]`}>
                                                    Nutrition
                                                </span>
                                            ) : null}
                                        </div>

                                        {/* Macro summary for dates with nutrition */}
                                        {entry.hasNutrition ? (
                                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-1.5 text-xs tabular-nums text-[var(--muted-foreground)]">
                                                <span style={{ color: "oklch(0.72 0.19 160 / 0.9)" }}>P: {entry.protein.toFixed(0)}</span>
                                                <span className="opacity-30" aria-hidden="true">|</span>
                                                <span style={{ color: "oklch(0.65 0.22 55 / 0.9)" }}>C: {entry.carbs.toFixed(0)}</span>
                                                <span className="opacity-30" aria-hidden="true">|</span>
                                                <span style={{ color: "oklch(0.65 0.2 330 / 0.9)" }}>F: {entry.fat.toFixed(0)}</span>
                                                <span className="opacity-30" aria-hidden="true">|</span>
                                                <span style={{ color: "oklch(0.74 0.13 225 / 0.9)" }}>A: {entry.alcohol.toFixed(0)}</span>
                                                <span className="opacity-30" aria-hidden="true">•</span>
                                                <span className="text-[var(--foreground)]/80 font-medium tabular-nums">{entry.calories.toFixed(0)} kcal</span>
                                            </div>
                                        ) : null}
                                    </div>

                                    {/* Action Icon */}
                                    <div
                                        aria-hidden="true"
                                        className="shrink-0 w-9 h-9 sm:w-10 sm:h-10 rounded-full flex items-center justify-center bg-[var(--color-surface-200)] border border-[var(--border)] opacity-60 group-hover:opacity-100 group-hover:border-[var(--accent-border)] transition-all duration-200"
                                    >
                                        <span className="text-[var(--muted-foreground)] group-hover:text-[var(--color-accent-400)] font-medium">→</span>
                                    </div>
                                </div>
                            </div>
                        </Link>
                    );
                })}
            </div>

            {/* Pagination Controls (>=44px touch targets) */}
            {totalPages > 1 ? (
                <div className="mt-10 flex items-center justify-center gap-4">
                    <button
                        type="button"
                        onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                        disabled={currentPage === 1}
                        className="grid place-items-center w-11 h-11 rounded-full bg-[var(--color-surface-200)] border border-[var(--border)] text-[var(--foreground)] transition-all active:scale-95 disabled:opacity-30 disabled:cursor-not-allowed"
                        aria-label="Previous page"
                    >
                        <ChevronLeft className="w-5 h-5" aria-hidden="true" />
                    </button>

                    <div className="flex items-center gap-1.5 px-4 min-h-11 rounded-full bg-[var(--color-surface-200)]/60 border border-[var(--border)]/60 tabular-nums">
                        <span className="text-sm font-semibold text-[var(--foreground)]">{currentPage}</span>
                        <span className="text-sm text-[var(--muted-foreground)]">/</span>
                        <span className="text-sm font-medium text-[var(--muted-foreground)]">{totalPages}</span>
                    </div>

                    <button
                        type="button"
                        onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                        disabled={currentPage === totalPages}
                        className="grid place-items-center w-11 h-11 rounded-full bg-[var(--color-surface-200)] border border-[var(--border)] text-[var(--foreground)] transition-all active:scale-95 disabled:opacity-30 disabled:cursor-not-allowed"
                        aria-label="Next page"
                    >
                        <ChevronRight className="w-5 h-5" aria-hidden="true" />
                    </button>
                </div>
            ) : null}
        </main>
    );
}
