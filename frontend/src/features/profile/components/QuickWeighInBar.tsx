import { useState } from "react";
import { Check, Loader2 } from "lucide-react";
import DatePicker from "@/components/DatePicker";
import { getLocalDateStr } from "@/lib/date-utils";
import { formatShortDate } from "@/features/profile/profile.utils";
import type { BodyweightPoint } from "@/features/profile/hooks/useProfile";

interface QuickWeighInBarProps {
  /** Latest saved weight — the input falls back to it whenever it is not being edited. */
  weightKg: number;
  latestLog: BodyweightPoint | null;
  loggedToday: boolean;
  weightDelta: number | null;
  /** Morning context still loading — say so rather than claiming "no weigh-ins". */
  contextLoading: boolean;
  saving: boolean;
  /** Transient (~2s) tick after a successful log. */
  saved: boolean;
  onLog: (weightKg: number, date: string) => Promise<boolean>;
}

/** Trim the trailing ".0" without hiding real decimals. */
function formatWeight(weightKg: number): string {
  if (!(weightKg > 0)) return "";
  return String(weightKg);
}

function formatChipDate(ymd: string, today: string): string {
  return ymd === today ? "Today" : formatShortDate(ymd);
}

/** "+0.1 kg vs prev" / "-0.2 kg vs prev" / "No change". */
function deltaLabel(delta: number | null): string | null {
  if (delta === null) return null;
  if (delta === 0) return "No change";
  return `${delta > 0 ? "+" : ""}${delta.toFixed(1)} kg vs prev`;
}

/**
 * Variant C quick-log bar: one row that logs today's weigh-in on `Enter` / the
 * iOS keyboard `Done` / the emerald check. The typed value is local state; once
 * the save lands it is dropped and the input shows the server value again, so
 * an outside weight update can never be overwritten by a stale draft.
 */
export default function QuickWeighInBar({
  weightKg,
  latestLog,
  loggedToday,
  weightDelta,
  contextLoading,
  saving,
  saved,
  onLog,
}: QuickWeighInBarProps) {
  const today = getLocalDateStr();
  const [date, setDate] = useState(today);
  const [draft, setDraft] = useState<string | null>(null);

  const value = draft ?? formatWeight(weightKg);
  const delta = deltaLabel(weightDelta);

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const weight = Number(value);
    if (!(weight > 0)) return;
    const logged = await onLog(weight, date);
    // Success: hand the field back to the server value. Failure: keep the draft.
    if (logged) setDraft(null);
  };

  return (
    <section aria-label="Quick weigh-in">
      <form onSubmit={handleSubmit} className="flex items-stretch gap-2">
        <div className="relative flex-1 min-w-0">
          <label htmlFor="quick-weigh-in-weight" className="visually-hidden">
            Bodyweight in kilograms
          </label>
          <input
            id="quick-weigh-in-weight"
            type="number"
            inputMode="decimal"
            enterKeyHint="done"
            step="0.1"
            min="0"
            placeholder="0.0"
            value={value}
            onChange={(event) => setDraft(event.target.value)}
            className="glass-input w-full min-h-12 pl-3 pr-9 text-2xl font-bold tabular-nums text-[var(--foreground)]"
          />
          <span
            aria-hidden="true"
            className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-[var(--muted-foreground)]"
          >
            kg
          </span>
        </div>

        <DatePicker
          value={date}
          onChange={setDate}
          label={formatChipDate(date, today)}
          className="glass-input min-h-12 px-3 text-xs whitespace-nowrap"
        />

        <button
          type="submit"
          disabled={saving || !(Number(value) > 0)}
          aria-label={saving ? "Saving weight" : saved ? "Weight logged" : "Log weight"}
          className={`grid place-items-center min-w-12 min-h-12 rounded-xl transition-all active:scale-95 disabled:opacity-60 ${
            saved ? "ring-2 ring-[oklch(0.72_0.19_160_/_0.45)] ring-offset-2 ring-offset-[var(--background)]" : ""
          }`}
          style={{ background: "oklch(0.72 0.19 160)", color: "oklch(0.15 0.02 160)" }}
        >
          {saving ? (
            <Loader2 className="w-5 h-5" style={{ animation: "spin 0.6s linear infinite" }} aria-hidden="true" />
          ) : (
            <Check className={`w-5 h-5 ${saved ? "animate-pop-in" : ""}`} aria-hidden="true" />
          )}
        </button>
      </form>

      <span className="visually-hidden" role="status">
        {saved ? "Weight logged" : ""}
      </span>

      {/* Status strip — the morning context in one line. */}
      <div
        aria-live="polite"
        className="mt-2 pb-3 flex items-center justify-between gap-3 px-1 text-xs border-b border-[var(--border)]/40"
      >
        <span className="text-[var(--muted-foreground)] truncate">
          {contextLoading
            ? "Checking weigh-ins…"
            : loggedToday
              ? "Logged today"
              : latestLog
                ? `Last logged ${latestLog.date}`
                : "No weigh-ins yet"}
        </span>
        {delta ? (
          <span
            className="shrink-0 px-2 py-0.5 rounded-full tabular-nums font-medium"
            style={
              weightDelta !== null && weightDelta < 0
                ? { background: "oklch(0.65 0.22 160 / 0.12)", color: "oklch(0.72 0.19 160)" }
                : weightDelta !== null && weightDelta > 0
                  ? { background: "oklch(0.65 0.22 55 / 0.12)", color: "oklch(0.7 0.2 55)" }
                  : { background: "oklch(0.25 0.01 260 / 0.5)", color: "var(--muted-foreground)" }
            }
          >
            {delta}
          </span>
        ) : null}
      </div>
    </section>
  );
}
