import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Minus, Pencil, Plus } from "lucide-react";
import type { ProfileData } from "@/types";
import {
  getBMIBadgeStyle,
  getCalorieBalanceStyle,
  MACRO_COLORS,
  type BmiCategory,
} from "@/features/profile/profile.utils";

/** Rapid water taps batch into one PUT: 400ms after the last tap. */
const WATER_SAVE_DEBOUNCE_MS = 400;

interface ProfileBentoGridProps {
  profile: ProfileData;
  bmi: number;
  bmiLabel: BmiCategory | null;
  onEditHeight: () => void;
  onEditNutrition: () => void;
  /** Persists the water target; the tile already updated itself optimistically. */
  onSaveWaterTarget: (glasses: number) => Promise<boolean>;
}

function formatNumber(value: number): string {
  return Math.round(value).toLocaleString("en-US");
}

/** Card shell. Pass `onClick` to make the whole tile a tap-to-edit target. */
function Tile({
  onClick,
  ariaLabel,
  children,
}: {
  onClick?: () => void;
  ariaLabel?: string;
  children: ReactNode;
}) {
  const className =
    "glass-card p-4 flex flex-col gap-1.5 text-left w-full h-full";
  if (!onClick) return <div className={className}>{children}</div>;
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={ariaLabel}
      className={`${className} transition-colors hover:border-[var(--color-accent-400)]/40`}
    >
      {children}
    </button>
  );
}

function TileHeader({ label, editable = false }: { label: string; editable?: boolean }) {
  return (
    <span className="flex items-center justify-between gap-2">
      <span className="text-[10px] uppercase tracking-wider font-medium text-[var(--muted-foreground)]">
        {label}
      </span>
      {editable ? (
        <Pencil className="w-3 h-3 text-[var(--muted-foreground)]/70" aria-hidden="true" />
      ) : null}
    </span>
  );
}

/** Compact donut of the protein/carbs/fat calorie split (r = 15.9155 ⇒ 100 units). */
function MacroDonut({
  protein,
  carbs,
  fat,
}: {
  protein: number;
  carbs: number;
  fat: number;
}) {
  const segments = [
    { key: "protein", kcal: Math.max(0, protein) * 4, color: MACRO_COLORS.protein },
    { key: "carbs", kcal: Math.max(0, carbs) * 4, color: MACRO_COLORS.carbs },
    { key: "fat", kcal: Math.max(0, fat) * 9, color: MACRO_COLORS.fat },
  ];
  const total = segments.reduce((sum, segment) => sum + segment.kcal, 0);

  let consumed = 0;
  const arcs = segments.map((segment) => {
    const share = total > 0 ? (segment.kcal / total) * 100 : 0;
    const arc = { ...segment, share, start: consumed };
    consumed += share;
    return arc;
  });

  return (
    <svg
      viewBox="0 0 42 42"
      className="w-14 h-14 shrink-0"
      role="img"
      aria-label={`Macro split: protein ${protein} g, carbs ${carbs} g, fat ${fat} g`}
    >
      <circle
        cx="21"
        cy="21"
        r="15.9155"
        fill="none"
        stroke="var(--color-surface-300)"
        strokeWidth="6"
      />
      {arcs.map((arc) =>
        arc.share > 0 ? (
          <circle
            key={arc.key}
            cx="21"
            cy="21"
            r="15.9155"
            fill="none"
            stroke={arc.color}
            strokeWidth="6"
            strokeDasharray={`${arc.share} ${100 - arc.share}`}
            strokeDashoffset={-arc.start}
            transform="rotate(-90 21 21)"
          />
        ) : null,
      )}
    </svg>
  );
}

function MacroLegend({ color, label, grams }: { color: string; label: string; grams: number }) {
  return (
    <span className="flex items-center gap-1 text-[var(--muted-foreground)] tabular-nums">
      <span
        aria-hidden="true"
        className="w-1.5 h-1.5 rounded-full shrink-0"
        style={{ background: color }}
      />
      <span className="font-medium text-[var(--foreground)]">{label}</span>
      <span>{formatNumber(grams)}g</span>
    </span>
  );
}

/** Water tile: inline stepper, optimistic value, debounced auto-save. */
function WaterTile({
  targetGlasses,
  onSave,
}: {
  targetGlasses: number;
  onSave: (glasses: number) => Promise<boolean>;
}) {
  const [pending, setPending] = useState<number | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** Latest PUT sequence — only the newest settled request may clear `pending`. */
  const requestSeq = useRef(0);
  /** Value whose debounced save is still queued (flushed on unmount). */
  const queuedValue = useRef<number | null>(null);
  const mounted = useRef(true);
  // The flush path runs from an unmount cleanup, so it must not capture a stale
  // `onSave` (callers pass an inline arrow) nor re-run the cleanup every render.
  const onSaveRef = useRef(onSave);

  useEffect(() => {
    onSaveRef.current = onSave;
  }, [onSave]);

  const flushSave = useCallback((value: number) => {
    const seq = requestSeq.current + 1;
    requestSeq.current = seq;
    void onSaveRef.current(value)
      .catch(() => false)
      .finally(() => {
        // Release the optimistic value only when BOTH hold: this request is the
        // newest intent, and no newer tap is still sitting in the debounce
        // window. Otherwise the settling PUT would snap the tile back from the
        // value the user just tapped.
        if (
          mounted.current &&
          requestSeq.current === seq &&
          queuedValue.current === null
        ) {
          setPending(null);
        }
      });
  }, []);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      if (timer.current) clearTimeout(timer.current);
      timer.current = null;
      // Leaving within the debounce window must not discard the tap: flush it.
      const queued = queuedValue.current;
      queuedValue.current = null;
      if (queued !== null) flushSave(queued);
    };
  }, [flushSave]);

  const glasses = pending ?? targetGlasses;
  const liters = ((glasses * 250) / 1000).toFixed(2);

  const step = (delta: number) => {
    const next = Math.max(0, glasses + delta);
    setPending(next);
    queuedValue.current = next;
    // A new tap supersedes every in-flight PUT: bump the sequence so a settling
    // request from an earlier batch can no longer own `pending`.
    requestSeq.current += 1;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      timer.current = null;
      const queued = queuedValue.current;
      queuedValue.current = null;
      if (queued !== null) flushSave(queued);
    }, WATER_SAVE_DEBOUNCE_MS);
  };

  return (
    <Tile>
      <TileHeader label="Water" />
      <p className="text-xl font-bold tabular-nums text-[var(--foreground)] leading-none">
        {glasses}{" "}
        <span className="text-xs font-normal text-[var(--muted-foreground)]">glasses</span>
      </p>
      <p className="text-[10px] text-[var(--muted-foreground)] tabular-nums">
        {liters} L · 250 ml each
      </p>
      <div className="mt-auto pt-2 flex items-center justify-between gap-1">
        <button
          type="button"
          onClick={() => step(-1)}
          disabled={glasses <= 0}
          aria-label="Decrease water target"
          className="grid place-items-center min-h-11 min-w-11 rounded-lg border border-[var(--border)] bg-[var(--color-surface-200)]/60 text-[var(--foreground)] transition-colors hover:bg-[var(--color-surface-200)] disabled:opacity-40"
        >
          <Minus className="w-4 h-4" aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={() => step(1)}
          aria-label="Increase water target"
          className="grid place-items-center min-h-11 min-w-11 rounded-lg border border-[var(--border)] bg-[var(--color-surface-200)]/60 text-[var(--foreground)] transition-colors hover:bg-[var(--color-surface-200)]"
        >
          <Plus className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>
    </Tile>
  );
}

/**
 * Variant C Bento: four tap-to-edit tiles (BMI/Height, Calories, Macros, Water).
 * Two columns on phones, four from lg so every tile stays readable and every
 * tap target stays ≥44px.
 */
export default function ProfileBentoGrid({
  profile,
  bmi,
  bmiLabel,
  onEditHeight,
  onEditNutrition,
  onSaveWaterTarget,
}: ProfileBentoGridProps) {
  const calorieDelta =
    profile.tdee > 0 && profile.calories_intake > 0
      ? Math.round(profile.calories_intake - profile.tdee)
      : null;

  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
      <Tile onClick={onEditHeight} ariaLabel="Edit height and BMI">
        <TileHeader label="BMI" editable />
        <span className="block text-2xl font-bold tabular-nums text-[var(--foreground)] leading-none">
          {bmi > 0 ? bmi.toFixed(1) : "—"}
        </span>
        <span className="mt-auto pt-2 flex items-center justify-between gap-2">
          <span className="text-xs text-[var(--muted-foreground)] tabular-nums">
            {profile.height_cm > 0 ? `${profile.height_cm} cm` : "Add height"}
          </span>
          {bmi > 0 && bmiLabel ? (
            <span
              className="shrink-0 text-[10px] font-medium px-1.5 py-0.5 rounded-full"
              style={getBMIBadgeStyle(bmiLabel)}
            >
              {bmiLabel}
            </span>
          ) : null}
        </span>
      </Tile>

      <Tile onClick={onEditNutrition} ariaLabel="Edit calorie target">
        <TileHeader label="Calories" editable />
        <span className="block text-2xl font-bold tabular-nums text-[var(--foreground)] leading-none">
          {formatNumber(profile.calories_intake)}{" "}
          <span className="text-xs font-normal text-[var(--muted-foreground)]">kcal</span>
        </span>
        <span className="mt-auto pt-2 flex items-center justify-between gap-2">
          <span className="text-[11px] text-[var(--muted-foreground)] tabular-nums">
            {profile.tdee > 0 ? `TDEE ${formatNumber(profile.tdee)}` : "TDEE —"}
          </span>
          {calorieDelta !== null ? (
            <span
              className="shrink-0 text-[10px] font-medium px-1.5 py-0.5 rounded-full tabular-nums"
              style={getCalorieBalanceStyle(calorieDelta)}
            >
              {calorieDelta >= 0 ? "+" : ""}
              {calorieDelta} kcal
            </span>
          ) : null}
        </span>
      </Tile>

      <Tile onClick={onEditNutrition} ariaLabel="Edit macro targets">
        <TileHeader label="Macros" editable />
        <span className="mt-auto flex items-center gap-2.5">
          <MacroDonut
            protein={profile.protein_target}
            carbs={profile.carbs_target}
            fat={profile.fat_target}
          />
          <span className="min-w-0 flex flex-col gap-0.5 text-[11px]">
            <MacroLegend color={MACRO_COLORS.protein} label="P" grams={profile.protein_target} />
            <MacroLegend color={MACRO_COLORS.carbs} label="C" grams={profile.carbs_target} />
            <MacroLegend color={MACRO_COLORS.fat} label="F" grams={profile.fat_target} />
          </span>
        </span>
      </Tile>

      <WaterTile targetGlasses={profile.water_target_glasses} onSave={onSaveWaterTarget} />
    </div>
  );
}
