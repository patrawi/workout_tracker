import { useState, useCallback, useRef, useEffect, useMemo, useId } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { DayPicker } from "react-day-picker";
import "react-day-picker/style.css";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useNutrition } from "@/features/nutrition/hooks/useNutrition";
import { useWater } from "@/features/nutrition/hooks/useWater";
import BottomSheet from "@/components/BottomSheet";
import NutritionReviewModal from "@/components/NutritionReviewModal";
import LogMealModal from "@/components/LogMealModal";
import { SHEET_CANCEL_BTN_CLASS } from "@/lib/sheet-styles";
import { queryKeys } from "@/lib/query-keys";
import { nutritionApi, foodCatalogApi } from "@/lib/api";
import { isImeComposing } from "@/lib/ime";
import { roundToWhole, roundToOneDecimal } from "@/features/nutrition-estimation/format";
import CopyFromRecentSheet from "@/features/nutrition/components/CopyFromRecentSheet";
import FoodRowActionSheet from "@/features/nutrition/components/FoodRowActionSheet";
import CopyToast, { type CopyToastState } from "@/features/nutrition/components/CopyToast";
import {
    MEALS,
    formatTargetLabel,
    fromYMD,
    rowToNutritionItem,
    shiftYMD,
    toYMD,
    todayYMD,
    type MealCopyConfig,
} from "@/features/nutrition/copy-helpers";
import type { NutritionRow, NutritionItem, MealType } from "@/types";

// ——— Local aliases mapped to the app's global theme tokens (keeps this page
// consistent with the rest of the app; only macro colors stay custom). ———
const PAGE_VARS = {
    "--accent": "var(--color-accent-400)",
    "--accent-soft": "oklch(0.72 0.19 160 / 0.12)",
    "--accent-line": "oklch(0.72 0.19 160 / 0.35)",
    "--accent-glow": "oklch(0.72 0.19 160 / 0.18)",
    "--carb": "var(--chart-4)",
    "--fat": "var(--chart-5)",
    "--alcohol": "oklch(0.74 0.13 225)",
    "--teal": "var(--color-glow-cyan)",
    "--card-2": "var(--color-surface-200)",
    "--text": "var(--foreground)",
    "--dim": "var(--muted-foreground)",
    "--faint": "oklch(0.45 0.01 260)",
    "--bg-2": "var(--background)",
} as React.CSSProperties;

// Shared rounding helpers (roundToWhole/roundToOneDecimal) come from
// features/nutrition-estimation/format — previously duplicated here as r0/r1.
const calcKcal = (p: number, c: number, f: number, a: number) => Math.round((p * 4 + c * 4 + f * 9 + a * 7) * 10) / 10;

// ——— Inline icons (subset of design's StrokeIcon) ———
function Icon({ name, size = 18, style }: { name: string; size?: number; style?: React.CSSProperties }) {
    const paths: Record<string, React.ReactNode> = {
        close: <path d="M6 6l12 12M18 6L6 18" />,
        check: <path d="M5 12l5 5 9-11" />,
        send: <path d="M5 12h13M12 6l6 6-6 6" />,
        arrowL: <path d="M15 6l-6 6 6 6" />,
        arrowR: <path d="M9 6l6 6-6 6" />,
        sync: <><path d="M4 12a8 8 0 0 1 13.7-5.7L20 8M20 4v4h-4" /><path d="M20 12a8 8 0 0 1-13.7 5.7L4 16M4 20v-4h4" /></>,
        calendar: <><rect x="3.5" y="5" width="17" height="16" rx="2.5" /><path d="M3.5 9.5h17M8 3.5v3M16 3.5v3" /></>,
        camera: <><path d="M8.5 7l1.3-2.2h4.4L15.5 7" /><rect x="3.5" y="7" width="17" height="12.5" rx="2.5" /><circle cx="12" cy="13" r="3.4" /></>,
        edit: <><path d="M4 20h4L18.5 9.5a2.1 2.1 0 0 0-3-3L5 17v3z" /><path d="M13.5 6.5l3 3" /></>,
        plus: <path d="M12 5v14M5 12h14" />,
        copy: <><rect x="8" y="8" width="11" height="11" rx="2" /><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" /></>,
        more: <><circle cx="5" cy="12" r="1.6" fill="currentColor" stroke="none" /><circle cx="12" cy="12" r="1.6" fill="currentColor" stroke="none" /><circle cx="19" cy="12" r="1.6" fill="currentColor" stroke="none" /></>,
    };
    return (
        <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" style={style} aria-hidden="true">
            {paths[name]}
        </svg>
    );
}

function Card({ children, style, className }: { children: React.ReactNode; style?: React.CSSProperties; className?: string }) {
    return (
        <div className={className ? `glass-card ${className}` : "glass-card"} style={style}>
            {children}
        </div>
    );
}

// ——— Horizontal date strip + calendar popover ———
function DateStrip({ selected, onSelect, loggedDates }: { selected: string; onSelect: (s: string) => void; loggedDates: string[] }) {
    const [anchor, setAnchor] = useState(selected);
    const [pickerOpen, setPickerOpen] = useState(false);
    useEffect(() => { setAnchor(selected); }, [selected]);

    const today = toYMD(new Date());
    const WD = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
    const week: string[] = [];
    for (let i = -3; i <= 3; i++) week.push(shiftYMD(anchor, i));
    const monthLbl = fromYMD(anchor).toLocaleDateString("en-US", { month: "long", year: "numeric" });
    const navBtn: React.CSSProperties = { width: 34, height: 34, borderRadius: 10, display: "grid", placeItems: "center", border: "1px solid var(--border)", background: "oklch(1 0 0 / .03)", color: "var(--dim)", cursor: "pointer" };

    // Close the calendar popover on outside click / Escape.
    const popRef = useRef<HTMLDivElement>(null);
    useEffect(() => {
        if (!pickerOpen) return;
        const onDoc = (e: MouseEvent) => { if (popRef.current && !popRef.current.contains(e.target as Node)) setPickerOpen(false); };
        const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setPickerOpen(false); };
        document.addEventListener("mousedown", onDoc);
        document.addEventListener("keydown", onKey);
        return () => { document.removeEventListener("mousedown", onDoc); document.removeEventListener("keydown", onKey); };
    }, [pickerOpen]);

    const logged = useMemo(() => loggedDates.map(fromYMD), [loggedDates]);
    const calVars = {
        "--rdp-accent-color": "var(--accent)",
        "--rdp-accent-background-color": "var(--accent-soft)",
        "--rdp-today-color": "var(--teal)",
        "--rdp-day-width": "38px",
        "--rdp-day-height": "38px",
    } as React.CSSProperties;

    return (
        // Lift this card's stacking context above sibling glass-cards (each makes
        // its own context via backdrop-filter) so the date popover isn't painted over.
        <Card className="nut-datecard" style={{ padding: "16px 18px", position: "relative", zIndex: pickerOpen ? 40 : undefined }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 10, marginBottom: 12 }}>
                <div style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: 10, minWidth: 0 }}>
                    <span style={{ fontSize: 16, fontWeight: 600, color: "var(--text)" }}>{monthLbl}</span>
                    {selected !== today && (
                        <button onClick={() => { onSelect(today); setAnchor(today); }}
                            style={{ padding: "5px 11px", borderRadius: 999, border: "1px solid var(--accent-line)", background: "var(--accent-soft)", color: "var(--accent)", fontWeight: 600, fontSize: 12, cursor: "pointer" }}>
                            Jump to today
                        </button>
                    )}
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 6, marginLeft: "auto" }}>
                    <button className="nut-tap" onClick={() => setAnchor((a) => shiftYMD(a, -7))} title="Previous week" aria-label="Previous week" style={navBtn}><Icon name="arrowL" size={16} /></button>
                    <div ref={popRef} style={{ position: "relative" }}>
                        <button className="nut-tap" onClick={() => setPickerOpen((o) => !o)} title="Pick a date" aria-label="Pick a date" aria-expanded={pickerOpen}
                            style={{ ...navBtn, color: pickerOpen ? "var(--accent)" : "var(--dim)", borderColor: pickerOpen ? "var(--accent-line)" : "var(--border)" }}>
                            <Icon name="calendar" size={16} />
                        </button>
                        {pickerOpen && (
                            // right: -50 aligns the popover's right edge with the
                            // calendar card's content edge (it sits above two 44px
                            // nav buttons); right: 0 pushed 35px off the left of a
                            // 360px viewport.
                            <div className="nut-daypicker" style={{
                                ...calVars, position: "absolute", top: 42, right: -50, zIndex: 60,
                                maxWidth: "calc(100vw - 32px)", overflowX: "auto",
                                background: "var(--card)", border: "1px solid var(--border)", borderRadius: 16,
                                padding: 10, boxShadow: "0 20px 50px oklch(0 0 0 / .5)", color: "var(--text)",
                            }}>
                                <DayPicker
                                    mode="single"
                                    selected={fromYMD(selected)}
                                    defaultMonth={fromYMD(selected)}
                                    onSelect={(d) => { if (d) { const s = toYMD(d); onSelect(s); setAnchor(s); setPickerOpen(false); } }}
                                    modifiers={{ logged }}
                                    modifiersClassNames={{ logged: "rdp-logged" }}
                                />
                            </div>
                        )}
                    </div>
                    <button className="nut-tap" onClick={() => setAnchor((a) => shiftYMD(a, 7))} title="Next week" aria-label="Next week" style={navBtn}><Icon name="arrowR" size={16} /></button>
                </div>
            </div>
            {/* minmax(0,1fr) so the 7 day tracks can shrink below the 44px coarse
                touch target; the button keeps its 44px height (min-block-size)
                while min-inline-size is released via .nut-day. */}
            <div className="nut-daygrid" style={{ display: "grid", gridTemplateColumns: "repeat(7, minmax(0, 1fr))", gap: 8 }}>
                {week.map((d) => {
                    const on = d === selected;
                    const isToday = d === today;
                    const future = d > today;
                    return (
                        <button key={d} className="nut-day" onClick={() => onSelect(d)} style={{
                            display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 4, padding: "10px 0 9px",
                            borderRadius: 14, cursor: "pointer", transition: "all .15s ease", minWidth: 0,
                            border: "1px solid " + (on ? "var(--accent-line)" : "transparent"),
                            background: on ? "var(--accent-soft)" : "transparent", opacity: future ? 0.45 : 1,
                        }}>
                            <span style={{ fontSize: 11, fontWeight: 600, letterSpacing: ".04em", textTransform: "uppercase", color: on ? "var(--accent)" : "var(--faint)" }}>{WD[fromYMD(d).getDay()]}</span>
                            <span style={{ fontSize: 20, fontWeight: 700, lineHeight: 1, color: on ? "var(--accent)" : "var(--text)", fontVariantNumeric: "tabular-nums" }}>{fromYMD(d).getDate()}</span>
                            <span style={{ width: 5, height: 5, borderRadius: 99, background: isToday ? (on ? "var(--accent)" : "var(--teal)") : "transparent" }} />
                        </button>
                    );
                })}
            </div>
        </Card>
    );
}

// Precomputed rounded ring tick coordinates so trig runs once at module load
const RING_TICKS = Array.from({ length: 64 }, (_, i) => {
    const ang = (i / 64) * 2 * Math.PI - Math.PI / 2;
    const cos = Math.cos(ang);
    const sin = Math.sin(ang);
    return {
        i,
        frac: i / 64,
        x1: Math.round((100 + 92 * cos) * 10) / 10,
        y1: Math.round((100 + 92 * sin) * 10) / 10,
        x2: Math.round((100 + 80 * cos) * 10) / 10,
        y2: Math.round((100 + 80 * sin) * 10) / 10,
    };
});

// ——— Calorie ring gauge (tick style) ———
function CalorieRing({ consumed, goal, size = 210 }: { consumed: number; goal: number; size?: number }) {
    const pct = goal > 0 ? Math.min(consumed / goal, 1) : 0;
    const over = goal > 0 && consumed > goal;
    const remaining = goal - consumed;
    return (
        <div style={{ position: "relative", width: size, height: size, maxWidth: "100%" }}>
            <svg viewBox="0 0 200 200" width={size} height={size} style={{ filter: "drop-shadow(0 0 14px var(--accent-glow))", maxWidth: "100%", height: "auto" }}>
                {RING_TICKS.map((t) => {
                    const active = goal > 0 && t.frac <= pct;
                    return (
                        <line
                            key={t.i}
                            x1={t.x1}
                            y1={t.y1}
                            x2={t.x2}
                            y2={t.y2}
                            stroke={active ? (over ? "var(--fat)" : "var(--accent)") : "oklch(1 0 0 / .10)"}
                            strokeWidth="3.2"
                            strokeLinecap="round"
                        />
                    );
                })}
            </svg>
            <div style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 2 }}>
                <div style={{ fontSize: 36, fontWeight: 800, letterSpacing: "-.02em", color: "var(--text)", fontVariantNumeric: "tabular-nums", lineHeight: 1 }}>
                    {goal > 0 ? roundToWhole(Math.abs(remaining)) : roundToWhole(consumed)}
                </div>
                <div style={{ fontSize: 12, color: over ? "var(--fat)" : "var(--dim)", fontWeight: 600 }}>
                    {goal > 0 ? (over ? "kcal over" : "kcal left") : "kcal eaten"}
                </div>
            </div>
        </div>
    );
}

// ——— Delta vs previous day (kept from original) ———
function DeltaBadge({ current, previous }: { current: number; previous: number }) {
    if (previous === 0) return null;
    const delta = current - previous;
    if (Math.abs(delta) < 0.5) return null;
    const pct = ((delta / previous) * 100).toFixed(0);
    const up = delta > 0;
    return (
        <span style={{ fontSize: 10, fontVariantNumeric: "tabular-nums", color: up ? "var(--accent)" : "var(--fat)", marginLeft: 6 }}>
            {up ? "▲" : "▼"} {Math.abs(delta).toFixed(0)} ({pct}%)
        </span>
    );
}

// ——— Macro bars ———
function MacroBars({ totals, goals, prev }: {
    totals: { p: number; c: number; f: number; a: number };
    goals: { protein: number; carbs: number; fat: number };
    prev: { p: number; c: number; f: number; a: number };
}) {
    const goalRows = [
        { k: "Protein", v: totals.p, g: goals.protein, color: "var(--accent)", pv: prev.p },
        { k: "Carbs", v: totals.c, g: goals.carbs, color: "var(--carb)", pv: prev.c },
        { k: "Fat", v: totals.f, g: goals.fat, color: "var(--fat)", pv: prev.f },
    ];
    return (
        <div style={{ display: "grid", gap: 15 }}>
            {goalRows.map((row) => {
                const pct = row.g > 0 ? Math.min(row.v / row.g, 1) : 0;
                const remain = row.g - row.v;
                return (
                    <div key={row.k}>
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 6 }}>
                            <span style={{ fontSize: 12, fontWeight: 600, color: "var(--dim)", textTransform: "uppercase", letterSpacing: ".04em" }}>{row.k}</span>
                            <span style={{ fontSize: 13, color: "var(--text)", fontVariantNumeric: "tabular-nums" }}>
                                <b style={{ color: row.color }}>{roundToOneDecimal(row.v)}</b>
                                {row.g > 0 && <span style={{ color: "var(--faint)" }}> / {row.g}g</span>}
                                <DeltaBadge current={row.v} previous={row.pv} />
                            </span>
                        </div>
                        <div style={{ height: 7, borderRadius: 99, background: "oklch(1 0 0 / .06)", overflow: "hidden" }}>
                            <div style={{ width: pct * 100 + "%", height: "100%", borderRadius: 99, background: row.color, transition: "width .6s cubic-bezier(.4,0,.2,1)" }} />
                        </div>
                        {row.g > 0 && (
                            <div style={{ fontSize: 11, color: "var(--faint)", marginTop: 4, textAlign: "right" }}>
                                {remain >= 0 ? roundToOneDecimal(remain) + "g left" : roundToOneDecimal(-remain) + "g over"}
                            </div>
                        )}
                    </div>
                );
            })}
            <div>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
                    <span style={{ fontSize: 12, fontWeight: 600, color: "var(--dim)", textTransform: "uppercase", letterSpacing: ".04em" }}>Alcohol</span>
                    <span style={{ fontSize: 13, color: "var(--text)", fontVariantNumeric: "tabular-nums" }}>
                        <b style={{ color: "var(--alcohol)" }}>{roundToOneDecimal(totals.a)}</b>
                        <span style={{ color: "var(--faint)" }}> g consumed</span>
                        <DeltaBadge current={totals.a} previous={prev.a} />
                    </span>
                </div>
            </div>
        </div>
    );
}

// ——— Water tracker ———
function Glass({ filled }: { filled: boolean }) {
    const clipId = useId();
    return (
        <svg viewBox="0 0 40 48" width="40" height="48" style={{ display: "block" }} aria-hidden="true">
            <defs>
                <clipPath id={clipId}><path d="M9 6 h22 l-2.5 36 a3 3 0 0 1 -3 2.6 h-11 a3 3 0 0 1 -3 -2.6 z" /></clipPath>
            </defs>
            <g clipPath={`url(#${clipId})`}>
                <rect x="0" y="0" width="40" height="48" fill="oklch(1 0 0 / .04)" />
                {filled ? <rect x="0" y="16" width="40" height="48" fill="var(--teal)" opacity="0.85" /> : null}
                {filled ? <rect x="0" y="16" width="40" height="4" fill="oklch(1 0 0)" opacity="0.25" /> : null}
            </g>
            <path d="M9 6 h22 l-2.5 36 a3 3 0 0 1 -3 2.6 h-11 a3 3 0 0 1 -3 -2.6 z" fill="none"
                stroke={filled ? "var(--teal)" : "oklch(1 0 0 / .18)"} strokeWidth="1.6" />
        </svg>
    );
}

function WaterCard({ glasses, goal, onSave, isSaving }: { glasses: number; goal: number; onSave: (n: number) => void; isSaving: boolean }) {
    const [draft, setDraft] = useState(glasses);
    useEffect(() => { setDraft(glasses); }, [glasses]);
    const dirty = draft !== glasses;
    const ml = draft * 250;
    const stepBtn: React.CSSProperties = { width: 34, height: 34, borderRadius: 10, border: "1px solid var(--border)", background: "oklch(1 0 0 / .03)", color: "var(--text)", fontSize: 18, fontWeight: 700, cursor: "pointer", display: "grid", placeItems: "center", lineHeight: 1 };
    return (
        <Card style={{ padding: 22, display: "flex", flexDirection: "column", gap: 16 }}>
            <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
                <div>
                    <div style={{ fontSize: 16, fontWeight: 700, color: "var(--text)" }}>Water intake</div>
                    <div style={{ fontSize: 12, color: "var(--faint)", marginTop: 2 }}>Goal {goal} glasses · {(goal * 250 / 1000).toFixed(1)} L</div>
                </div>
                <div style={{ textAlign: "right" }}>
                    <div style={{ fontSize: 22, fontWeight: 800, color: "var(--teal)", fontVariantNumeric: "tabular-nums", lineHeight: 1 }}>{(ml / 1000).toFixed(2)}L</div>
                    <div style={{ fontSize: 11, color: "var(--faint)", marginTop: 2 }}>{draft} of {goal}</div>
                </div>
            </div>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                {Array.from({ length: goal }).map((_, i) => (
                    <button key={i} onClick={() => setDraft(i + 1 === draft ? i : i + 1)} title={`${i + 1} glasses`}
                        style={{ display: "grid", placeItems: "center", background: "none", border: "none", padding: 0, cursor: "pointer", opacity: i < draft ? 1 : 0.55 }}>
                        <Glass filled={i < draft} />
                    </button>
                ))}
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                <button className="nut-tap" aria-label="Remove a glass" onClick={() => setDraft(Math.max(0, draft - 1))} style={stepBtn}>–</button>
                <input type="range" min="0" max={goal} value={draft} onChange={(e) => setDraft(+e.target.value)}
                    style={{ flex: 1, minWidth: 0, accentColor: "var(--teal)" }} />
                <button className="nut-tap" aria-label="Add a glass" onClick={() => setDraft(Math.min(goal, draft + 1))} style={stepBtn}>+</button>
            </div>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 12, minHeight: 36 }}>
                <span style={{ fontSize: 12, color: dirty ? "var(--dim)" : "var(--faint)" }}>
                    {dirty ? (draft > glasses ? `+${draft - glasses}` : draft - glasses) + " unsaved" : "All changes saved"}
                </span>
                <div style={{ display: "flex", gap: 8 }}>
                    {dirty && (
                        <button onClick={() => setDraft(glasses)} style={{ padding: "8px 13px", borderRadius: 10, border: "1px solid var(--border)", background: "transparent", color: "var(--dim)", fontWeight: 600, fontSize: 13, cursor: "pointer" }}>Reset</button>
                    )}
                    <button onClick={() => dirty && onSave(draft)} disabled={!dirty || isSaving} style={{
                        display: "inline-flex", alignItems: "center", gap: 7, padding: "8px 16px", borderRadius: 10, border: "none",
                        background: dirty ? "var(--teal)" : "oklch(1 0 0 / .05)", color: dirty ? "var(--primary-foreground)" : "var(--faint)",
                        fontWeight: 700, fontSize: 13, cursor: dirty && !isSaving ? "pointer" : "default", transition: "all .15s ease",
                    }}>
                        <Icon name="check" size={15} /> {isSaving ? "Saving…" : "Save"}
                    </button>
                </div>
            </div>
        </Card>
    );
}

// ——— AI paste input ———
function AIInput({ dateLabel, value, setValue, onParse, onManual, onPhotoLog, onCopyRecent, isParsing }: {
    dateLabel: string; value: string; setValue: (s: string) => void; onParse: () => void; onManual: () => void; onPhotoLog: () => void; onCopyRecent: () => void; isParsing: boolean;
}) {
    const taRef = useRef<HTMLTextAreaElement>(null);
    const [focused, setFocused] = useState(false);
    const onKey = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
        if (e.key === "Enter" && !e.shiftKey) {
            if (isImeComposing(e)) return;
            e.preventDefault();
            onParse();
        }
    };

    // Auto-grow with content (matches the home WorkoutInput), so the box is
    // never a tall empty void at rest and never clips long pastes.
    useEffect(() => {
        const ta = taRef.current;
        if (!ta) return;
        ta.style.height = "auto";
        ta.style.height = `${Math.min(ta.scrollHeight, 240)}px`;
    }, [value]);

    return (
        <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 12 }}>
            <div style={{
                position: "relative", borderRadius: 18, background: "var(--card)",
                border: `1px solid ${focused ? "var(--accent)" : "var(--accent-line)"}`,
                boxShadow: focused ? "0 0 0 3px var(--accent-glow), 0 0 26px var(--accent-glow)" : "0 0 20px var(--accent-glow)",
                transition: "border-color .18s ease, box-shadow .18s ease",
            }}>
                <label htmlFor="nutrition-ai-input" className="visually-hidden">
                    Food log notes
                </label>
                <textarea id="nutrition-ai-input" ref={taRef} value={value} onChange={(e) => setValue(e.target.value)} onKeyDown={onKey}
                    onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
                    enterKeyHint="send"
                    placeholder="Paste your food log… e.g. 'Breakfast: 2 eggs, 50g cereal for 40g serving…'"
                    rows={1} disabled={isParsing}
                    style={{ width: "100%", resize: "none", minHeight: 52, maxHeight: 240, overflowY: "auto", padding: "16px 70px 6px 20px", border: "none", outline: "none", background: "transparent", color: "var(--text)", fontSize: 16, lineHeight: 1.5, fontFamily: "inherit" }} />
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "0 16px 14px 20px" }}>
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 7, fontSize: 13, color: "var(--faint)" }}>
                        <Icon name="calendar" size={14} /> {dateLabel}
                    </span>
                    <button onClick={onParse} disabled={!value.trim() || isParsing} title="Parse with AI" style={{
                        position: "absolute", right: 16, bottom: 14, width: 44, height: 44, borderRadius: 13, border: "none",
                        background: "var(--accent)", color: "var(--primary-foreground)", display: "grid", placeItems: "center",
                        cursor: !value.trim() || isParsing ? "default" : "pointer", opacity: !value.trim() || isParsing ? 0.5 : 1, boxShadow: "0 6px 18px var(--accent-glow)",
                    }}>
                        {isParsing
                            ? <span style={{ width: 16, height: 16, border: "2px solid oklch(0 0 0 / .3)", borderTopColor: "var(--primary-foreground)", borderRadius: "50%", animation: "spin 0.6s linear infinite" }} />
                            : <Icon name="send" size={20} />}
                    </button>
                </div>
            </div>
            <div style={{ display: "grid", gap: 10 }}>
                <span style={{ fontSize: 12, color: "var(--faint)" }}>Paste in Thai or English · <span style={{ color: "var(--dim)" }}>Enter</span> to parse, <span style={{ color: "var(--dim)" }}>Shift+Enter</span> for newline.</span>
                <div role="group" aria-label="Food log actions" style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 8 }}>
                    <button type="button" className="nut-tap nut-strip-btn" onClick={onPhotoLog} title="Log meal with photo"
                        style={{ border: "1px solid var(--accent-line)", background: "var(--accent-soft)", color: "var(--accent)" }}>
                        <Icon name="camera" size={15} />
                        <span>Photo</span>
                        <span className="visually-hidden"> — log meal with photo</span>
                    </button>
                    <button type="button" className="nut-tap nut-strip-btn" onClick={onCopyRecent} title="Copy food from recent days"
                        style={{ border: "1px solid var(--border)", background: "var(--card-2)", color: "var(--text)" }}>
                        <Icon name="copy" size={15} />
                        <span>Copy recent</span>
                        <span className="visually-hidden"> — copy food from recent days</span>
                    </button>
                    <button type="button" className="nut-tap nut-strip-btn" onClick={onManual} title="Add a food manually"
                        style={{ border: "1px dashed var(--border)", background: "transparent", color: "var(--dim)" }}>
                        <Icon name="plus" size={15} />
                        <span>Manual</span>
                        <span className="visually-hidden"> — add a food manually</span>
                    </button>
                </div>
            </div>
        </div>
    );
}

// ——— Add / edit food modal ———
function AddFoodModal({ open, meal, initial, onClose, onSave, isSaving }: {
    open: boolean; meal: MealType; initial?: NutritionRow | null;
    onClose: () => void; onSave: (meal: MealType, f: { name: string; p: number; c: number; f: number; a: number; kcal: number }) => void; isSaving: boolean;
}) {
    // Fresh state each open — parent remounts via `key`, so init lazily from props.
    const [f, setF] = useState(() => initial
        ? { name: initial.food_name, meal: initial.meal, p: String(initial.protein), c: String(initial.carbs), f: String(initial.fat), a: String(initial.alcohol), kcal: String(initial.calories) }
        : { name: "", meal, p: "", c: "", f: "", a: "", kcal: "" });
    if (!open) return null;
    const num = (x: string) => (x === "" ? 0 : +x || 0);
    const autoKcal = calcKcal(num(f.p), num(f.c), num(f.f), num(f.a));
    const save = () => {
        if (!f.name.trim()) return;
        onSave(f.meal, { name: f.name.trim(), p: num(f.p), c: num(f.c), f: num(f.f), a: num(f.a), kcal: f.kcal === "" ? autoKcal : num(f.kcal) });
    };
    const fld: React.CSSProperties = { width: "100%", minWidth: 0, padding: "11px 12px", borderRadius: 10, border: "1px solid var(--border)", background: "var(--bg-2)", color: "var(--text)", fontSize: 16, fontFamily: "inherit" };
    const lbl: React.CSSProperties = { fontSize: 11, fontWeight: 600, color: "var(--faint)", textTransform: "uppercase", letterSpacing: ".04em", marginBottom: 5, display: "block" };
    return (
        <BottomSheet
            open
            onClose={onClose}
            title={initial ? "Edit food" : "Add food"}
            titleIcon="🍽️"
            ariaLabel={initial ? "Edit food" : "Add food"}
            maxWidthClass="max-w-[420px]"
            footer={(dismiss) => (
                // PAGE_VARS ride on the wrapper: the sheet renders inside a top-layer
                // <dialog>, which keeps inheritance from this page's token scope.
                <div style={PAGE_VARS} className="flex items-center justify-end gap-3">
                    <button
                        type="button"
                        onClick={dismiss}
                        className={`inline-flex ${SHEET_CANCEL_BTN_CLASS}`}
                    >
                        Cancel
                    </button>
                    <button
                        type="button"
                        onClick={save}
                        disabled={!f.name.trim() || isSaving}
                        className="btn-primary min-h-12 text-sm inline-flex items-center justify-center"
                        style={{ background: "var(--accent)", color: "var(--primary-foreground)" }}
                    >
                        {isSaving ? "Saving…" : initial ? "Save" : "Add food"}
                    </button>
                </div>
            )}
        >
            <div style={{ ...PAGE_VARS, display: "grid", gap: 14 }}>
                <div>
                    <label style={lbl} htmlFor="add-food-name">Food</label>
                    <input id="add-food-name" autoFocus value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="e.g. Grilled chicken breast" style={fld} />
                </div>
                <div>
                    <label style={lbl} htmlFor="add-food-meal">Meal</label>
                    <select id="add-food-meal" value={f.meal} onChange={(e) => setF({ ...f, meal: e.target.value as MealType })} style={fld}>
                        {MEALS.map((m) => <option key={m.id} value={m.id}>{m.id}</option>)}
                    </select>
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 10 }}>
                    <div><label style={lbl}>Protein</label><input inputMode="decimal" value={f.p} onChange={(e) => setF({ ...f, p: e.target.value })} placeholder="g" style={fld} /></div>
                    <div><label style={lbl}>Carbs</label><input inputMode="decimal" value={f.c} onChange={(e) => setF({ ...f, c: e.target.value })} placeholder="g" style={fld} /></div>
                    <div><label style={lbl}>Fat</label><input inputMode="decimal" value={f.f} onChange={(e) => setF({ ...f, f: e.target.value })} placeholder="g" style={fld} /></div>
                    <div><label style={lbl}>Alcohol</label><input inputMode="decimal" value={f.a} onChange={(e) => setF({ ...f, a: e.target.value })} placeholder="g" style={fld} /></div>
                </div>
                <div>
                    <label style={lbl}>Calories <span style={{ textTransform: "none", color: "var(--faint)" }}>(auto: {roundToWhole(autoKcal)} kcal)</span></label>
                    <input inputMode="decimal" value={f.kcal} onChange={(e) => setF({ ...f, kcal: e.target.value })} placeholder={String(roundToWhole(autoKcal))} style={fld} />
                </div>
            </div>
        </BottomSheet>
    );
}

// ——— Meal section ———
function ColHead() {
    return (
        <div className="nut-row" style={{ padding: "0 4px 7px", fontSize: 10, fontWeight: 700, letterSpacing: ".06em", textTransform: "uppercase", color: "var(--faint)" }}>
            <span>Item</span>
            <span className="nut-pcf" style={{ textAlign: "right" }}>P</span>
            <span className="nut-pcf" style={{ textAlign: "right" }}>C</span>
            <span className="nut-pcf" style={{ textAlign: "right" }}>F</span>
            <span className="nut-pcf" style={{ textAlign: "right" }}>A</span>
            <span style={{ textAlign: "right" }}>kcal</span>
        </div>
    );
}

function FoodRow({ it, duplicate, copyDisabled, onCopy, onRemove, onEdit, onOpenActions }: {
    it: NutritionRow;
    duplicate: boolean;
    copyDisabled: boolean;
    onCopy: () => void;
    onRemove: () => void;
    onEdit: () => void;
    onOpenActions: () => void;
}) {
    const actBtn: React.CSSProperties = { width: 28, height: 28, borderRadius: 7, border: "1px solid var(--border)", background: "var(--card-2)", color: "var(--dim)", cursor: "pointer", display: "grid", placeItems: "center" };
    const copyLabel = duplicate ? `Duplicate ${it.food_name}` : `Copy ${it.food_name} to today`;
    const copyTitle = duplicate ? "Duplicate on today" : "Copy to today";
    return (
        <div className="nut-row" style={{ padding: "11px 4px", borderTop: "1px solid var(--border)" }}>
            <div style={{ minWidth: 0, fontSize: 14, color: "var(--text)", fontWeight: 500, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{it.food_name}</div>
            <span className="nut-pcf" style={{ textAlign: "right", fontSize: 13, color: "var(--dim)", fontVariantNumeric: "tabular-nums" }}>{roundToOneDecimal(it.protein)}</span>
            <span className="nut-pcf" style={{ textAlign: "right", fontSize: 13, color: "var(--dim)", fontVariantNumeric: "tabular-nums" }}>{roundToOneDecimal(it.carbs)}</span>
            <span className="nut-pcf" style={{ textAlign: "right", fontSize: 13, color: "var(--dim)", fontVariantNumeric: "tabular-nums" }}>{roundToOneDecimal(it.fat)}</span>
            <span className="nut-pcf" style={{ textAlign: "right", fontSize: 13, color: "var(--dim)", fontVariantNumeric: "tabular-nums" }}>{roundToOneDecimal(it.alcohol)}</span>
            <span style={{ textAlign: "right", fontSize: 14, color: "var(--text)", fontWeight: 600, fontVariantNumeric: "tabular-nums" }}>{roundToWhole(it.calories)}</span>
            <div className="nut-actions">
                <button type="button" className="nut-tap" onClick={onCopy} disabled={copyDisabled} title={copyTitle} aria-label={copyLabel} style={{ ...actBtn, cursor: copyDisabled ? "not-allowed" : "pointer", opacity: copyDisabled ? 0.5 : 1 }}><Icon name="copy" size={13} /></button>
                <button type="button" className="nut-tap" onClick={onEdit} title="Edit" aria-label={`Edit ${it.food_name}`} style={actBtn}><Icon name="edit" size={13} /></button>
                <button type="button" className="nut-tap" onClick={onRemove} title="Remove" aria-label={`Remove ${it.food_name}`} style={actBtn}><Icon name="close" size={13} /></button>
            </div>
            <button type="button" className="nut-more-btn nut-tap" onClick={onOpenActions} title="More actions" aria-label={`More actions for ${it.food_name}`}>
                <Icon name="more" size={18} />
            </button>
        </div>
    );
}

function MealSection({ meal, emoji, items, copyDisabled, isTodayView, onAdd, onCopyMeal, onCopy, onOpenActions, onRemove, onEdit }: {
    meal: MealType; emoji: string; items: NutritionRow[];
    copyDisabled: boolean; isTodayView: boolean;
    onAdd: (m: MealType) => void;
    onCopyMeal: (m: MealType) => void;
    onCopy: (it: NutritionRow) => void;
    onOpenActions: (it: NutritionRow) => void;
    onRemove: (id: number) => void;
    onEdit: (it: NutritionRow) => void;
}) {
    const s = useMemo(() => items.reduce((a, i) => ({ p: a.p + i.protein, c: a.c + i.carbs, f: a.f + i.fat, alc: a.alc + i.alcohol, kcal: a.kcal + i.calories }), { p: 0, c: 0, f: 0, alc: 0, kcal: 0 }), [items]);
    const has = items.length > 0;
    const addMealBtn: React.CSSProperties = { width: 32, height: 32, borderRadius: 9, border: "1px solid var(--accent-line)", background: "var(--accent-soft)", color: "var(--accent)", fontSize: 19, fontWeight: 600, cursor: "pointer", display: "grid", placeItems: "center", lineHeight: 1 };
    const copyMealLabel = isTodayView ? `Copy meal — Duplicate ${meal}` : `Copy meal — Copy ${meal} to today`;
    return (
        <Card style={{ padding: "18px 20px" }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 12, marginBottom: has ? 12 : 0 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 11, minWidth: 0, flex: "1 1 auto" }}>
                    <span style={{ fontSize: 22 }}>{emoji}</span>
                    <div style={{ minWidth: 0 }}>
                        <div style={{ fontSize: 16, fontWeight: 700, color: "var(--text)" }}>{meal}</div>
                        {has && (
                            // Was one nowrap string: at 360px it pushed the kcal +
                            // add button past the card. Wrap between macro units.
                            <div style={{ display: "flex", flexWrap: "wrap", columnGap: 8, fontSize: 12, color: "var(--faint)", marginTop: 1 }}>
                                <span>P {roundToOneDecimal(s.p)}</span>
                                <span>C {roundToOneDecimal(s.c)}</span>
                                <span>F {roundToOneDecimal(s.f)}</span>
                                <span>A {roundToOneDecimal(s.alc)}</span>
                            </div>
                        )}
                    </div>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 8, flex: "0 0 auto", marginLeft: "auto" }}>
                    {has && <span style={{ fontSize: 16, fontWeight: 700, color: "var(--text)", fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" }}>{roundToWhole(s.kcal)}<span style={{ fontSize: 12, color: "var(--faint)", fontWeight: 500 }}> kcal</span></span>}
                    {has && (
                        <button type="button" className="nut-tap nut-meal-copy" onClick={() => onCopyMeal(meal)} aria-label={copyMealLabel} title={isTodayView ? `Duplicate ${meal} on today` : `Copy ${meal} to today`}>
                            <Icon name="copy" size={14} />
                            <span className="nut-meal-copy-label">Copy meal</span>
                        </button>
                    )}
                    <button className="nut-tap" onClick={() => onAdd(meal)} title={`Add to ${meal}`} aria-label={`Add to ${meal}`} style={addMealBtn}>+</button>
                </div>
            </div>
            {has ? (
                <div>
                    <ColHead />
                    {items.map((it) => (
                        <FoodRow key={it.id} it={it} duplicate={isTodayView} copyDisabled={copyDisabled}
                            onCopy={() => onCopy(it)}
                            onEdit={() => onEdit(it)}
                            onRemove={() => onRemove(it.id)}
                            onOpenActions={() => onOpenActions(it)} />
                    ))}
                </div>
            ) : (
                <button onClick={() => onAdd(meal)} style={{ width: "100%", marginTop: 12, padding: "14px", borderRadius: 12, border: "1px dashed var(--border)", background: "transparent", color: "var(--faint)", fontSize: 13, cursor: "pointer" }}>
                    Nothing logged — tap to add a {meal.toLowerCase()} item
                </button>
            )}
        </Card>
    );
}

// ——— Page ———
export default function NutritionPage() {
    const [searchParams] = useSearchParams();
    const initialDate = searchParams.get("date") || undefined;

    const {
        selectedDate, setSelectedDate, items, parsedItems, loggedDates, targets, calorieGoal, waterTarget,
        summary, isLoading, isParsing, isConfirming, parseText, confirmItems, copyItems, removeItems,
        cancelReview, deleteItem, updateItem, deleteDay, isCopying, error,
    } = useNutrition(initialDate);

    const { glasses, saveWater, isSaving: isSavingWater } = useWater(selectedDate);

    // Meal observations (Nutrition Estimation V1): photo logging modal.
    const [logModal, setLogModal] = useState<{ open: boolean; nonce: number }>({ open: false, nonce: 0 });
    const openLogModal = useCallback(() => setLogModal((m) => ({ open: true, nonce: m.nonce + 1 })), []);
    const closeLogModal = useCallback(() => setLogModal((m) => ({ ...m, open: false })), []);

    const [text, setText] = useState("");
    const [toast, setToast] = useState<CopyToastState | null>(null);
    const toastSeq = useRef(0);
    const toastIdRef = useRef<number | null>(null);
    const setActiveToast = useCallback((next: Omit<CopyToastState, "id">) => {
        toastSeq.current += 1;
        const id = toastSeq.current;
        toastIdRef.current = id;
        setToast({ id, ...next });
    }, []);
    const flash = useCallback((
        message: string,
        tone?: "success" | "error",
        extra?: Partial<Pick<CopyToastState, "undoIds" | "targetDate" | "showView">>,
    ) => {
        setActiveToast({ message, ...(tone ? { tone } : {}), ...extra });
    }, [setActiveToast]);
    const dismissToast = useCallback(() => {
        toastIdRef.current = null;
        setToast(null);
    }, []);

    // Catalog sync
    const [syncMsg, setSyncMsg] = useState<string | null>(null);
    const syncMutation = useMutation({
        mutationFn: async () => {
            const res = await foodCatalogApi.sync();
            if (res.success && res.data) return res.data;
            throw new Error(res.error ?? "Sync failed");
        },
        onSuccess: (d) => setSyncMsg(`Catalog synced — ${d.added} new, ${d.updated} updated, ${d.skipped} unchanged (${d.total} total)`),
        onError: (e) => setSyncMsg(e instanceof Error ? e.message : "Sync failed"),
    });

    // Previous day for macro deltas
    const prevDate = useMemo(() => shiftYMD(selectedDate, -1), [selectedDate]);
    const { data: prevItems = [] } = useQuery({
        queryKey: queryKeys.nutrition.byDate(prevDate),
        queryFn: async () => {
            const res = await nutritionApi.getByDate(prevDate);
            return res.success && res.data ? res.data : [];
        },
        staleTime: 1000 * 60 * 5,
    });
    const prevTotals = useMemo(() => prevItems.reduce((a, i) => ({ p: a.p + i.protein, c: a.c + i.carbs, f: a.f + i.fat, a: a.a + i.alcohol }), { p: 0, c: 0, f: 0, a: 0 }), [prevItems]);

    // Add / edit modal
    const [modal, setModal] = useState<{ open: boolean; meal: MealType; editing: NutritionRow | null; nonce: number }>({ open: false, meal: "Breakfast", editing: null, nonce: 0 });
    const openModal = useCallback((meal: MealType, editing: NutritionRow | null) =>
        setModal((m) => ({ open: true, meal, editing, nonce: m.nonce + 1 })), []);
    const closeModal = useCallback(() => setModal((m) => ({ ...m, open: false, editing: null })), []);

    const handleSubmit = useCallback(async () => {
        if (!text.trim() || isParsing) return;
        await parseText(text.trim());
    }, [text, isParsing, parseText]);

    const handleConfirmSave = useCallback(async (editedItems: NutritionItem[]) => {
        await confirmItems(editedItems);
        setText("");
        flash("Saved to log");
    }, [confirmItems, flash]);

    const handleModalSave = useCallback(async (meal: MealType, f: { name: string; p: number; c: number; f: number; a: number; kcal: number }) => {
        if (modal.editing) {
            await updateItem(modal.editing.id, {
                food_name: f.name, meal, protein: roundToOneDecimal(f.p), carbs: roundToOneDecimal(f.c), fat: roundToOneDecimal(f.f), alcohol: roundToOneDecimal(f.a), calories: roundToOneDecimal(f.kcal),
            });
            flash("Updated");
        } else {
            const item: NutritionItem = {
                food_name: f.name, meal, protein: roundToOneDecimal(f.p), carbs: roundToOneDecimal(f.c), fat: roundToOneDecimal(f.f), alcohol: roundToOneDecimal(f.a), calories: roundToOneDecimal(f.kcal),
                amount: 1, unit: "serving", has_missing_macros: false,
            };
            await confirmItems([item]);
            flash(`Added to ${meal}`);
        }
        closeModal();
    }, [modal.editing, updateItem, confirmItems, flash, closeModal]);

    // Copy from recent / copy meal sheet
    const [copySheet, setCopySheet] = useState<{ mealCopy: MealCopyConfig | null; seedRows: NutritionRow[] } | null>(null);
    const openCopyRecent = useCallback(() => setCopySheet({ mealCopy: null, seedRows: [] }), []);
    const openMealCopy = useCallback((meal: MealType) => {
        setCopySheet({
            mealCopy: { meal, sourceDate: selectedDate },
            seedRows: items.filter((item) => item.meal === meal),
        });
    }, [selectedDate, items]);
    const closeCopySheet = useCallback(() => setCopySheet(null), []);

    const handleCopyToDate = useCallback(async (targetDate: string, itemsToCopy: NutritionItem[]): Promise<void> => {
        const rows = await copyItems(targetDate, itemsToCopy);
        const count = itemsToCopy.length;
        setActiveToast({
            message: `Copied ${count} ${count === 1 ? "item" : "items"} to ${formatTargetLabel(targetDate)}`,
            undoIds: rows.map((r) => r.id).filter((id): id is number => typeof id === "number"),
            targetDate,
            showView: targetDate !== selectedDate,
        });
    }, [copyItems, selectedDate, setActiveToast]);

    // Single-row push copy: 1-tap clone to Today, guarded against double taps.
    const copyLockRef = useRef(false);
    const [copyingRowId, setCopyingRowId] = useState<number | null>(null);
    const handleCopyRow = useCallback(async (it: NutritionRow) => {
        if (copyLockRef.current) return;
        copyLockRef.current = true;
        setCopyingRowId(it.id);
        try {
            await handleCopyToDate(todayYMD(), [rowToNutritionItem(it)]);
        } catch (err) {
            flash(err instanceof Error ? err.message : "Copy failed", "error");
        } finally {
            copyLockRef.current = false;
            setCopyingRowId(null);
        }
    }, [handleCopyToDate, flash]);

    const [actionItem, setActionItem] = useState<NutritionRow | null>(null);

    // Undo deletes the exact inserted row ids returned by /nutrition/confirm.
    const [undoing, setUndoing] = useState(false);
    const undoLockRef = useRef(false);
    const handleUndo = useCallback(async () => {
        if (undoLockRef.current) return;
        const currentToast = toast;
        const ids = currentToast?.undoIds;
        if (!currentToast || !ids?.length) return;
        undoLockRef.current = true;
        setUndoing(true);
        try {
            const { failedIds } = await removeItems(ids);
            if (toastIdRef.current !== currentToast.id) return;
            if (failedIds.length === 0) {
                flash("Undone");
            } else {
                const failedCount = failedIds.length;
                flash(
                    failedCount === ids.length
                        ? "Undo failed — try again"
                        : `${failedCount} ${failedCount === 1 ? "item" : "items"} could not be undone — try again`,
                    "error",
                    { undoIds: failedIds, targetDate: currentToast.targetDate, showView: currentToast.showView },
                );
            }
        } catch (err) {
            if (toastIdRef.current !== currentToast.id) return;
            flash(err instanceof Error ? err.message : "Undo failed", "error", {
                undoIds: ids,
                targetDate: currentToast.targetDate,
                showView: currentToast.showView,
            });
        } finally {
            undoLockRef.current = false;
            setUndoing(false);
        }
    }, [toast, removeItems, flash]);

    const handleViewTarget = useCallback((targetDate: string) => {
        setSelectedDate(targetDate);
        dismissToast();
    }, [setSelectedDate, dismissToast]);

    const groupedItems = useMemo(
        () => MEALS.map((m) => ({ meal: m.id, emoji: m.emoji, items: items.filter((i) => i.meal === m.id) })),
        [items],
    );

    const dateLabel = fromYMD(selectedDate).toLocaleDateString("en-US", { weekday: "short", day: "numeric", month: "short" });
    const isTodayView = selectedDate === todayYMD();
    const copyDisabled = copyingRowId !== null || isCopying;

    return (
        <div style={{ ...PAGE_VARS, minHeight: "100dvh", color: "var(--text)" }}>
            {/* Calendar dot + container-query responsive rules (form-factor-adaptation) */}
            <style>{`
                .rdp-logged { position: relative; }
                .rdp-logged::after { content: ""; position: absolute; left: 50%; bottom: 5px; transform: translateX(-50%); width: 4px; height: 4px; border-radius: 99px; background: var(--teal); }
                .rdp-logged.rdp-selected::after { background: var(--primary-foreground); }

                /* Container-driven layout (modern-web-guidance responsive-design / form-factor-adaptation) */
                .nut-shell { container: nut-page / inline-size; min-width: 0; }
                .nut-summary { display: grid; grid-template-columns: minmax(0, 1.4fr) minmax(0, 1fr); gap: 16px; align-items: stretch; }
                @container nut-page (max-width: 720px) { .nut-summary { grid-template-columns: minmax(0, 1fr); } }

                /* Coarse-pointer phones: keep the 7 day cells inside the card.
                   The global rule forces min-inline-size: 44px on every button;
                   7x44 + gaps + card padding is wider than a 360px viewport, so
                   the day buttons release the inline floor here (their 44px
                   height is preserved, so the tap target stays 44 tall). */
                .nut-day { min-inline-size: 0; }
                @container nut-page (max-width: 400px) { .nut-daygrid { gap: 4px; } .nut-datecard { padding-inline: 12px !important; } }
                @media (pointer: coarse) {
                    .nut-day { min-block-size: 44px; }
                    /* Calendar popover days: 7 x 44 would widen the popover past
                       the viewport, so cap the inline size and keep the height. */
                    .nut-daypicker .rdp-root { --rdp-day-width: 34px; --rdp-day-height: 38px; }
                    .nut-daypicker .rdp-day_button { min-inline-size: 0; }
                }
                /* Narrow phones: shrink the calendar cells too, so the popover
                   still fits between the card padding and the viewport edge. */
                @container nut-page (max-width: 420px) {
                    .nut-daypicker .rdp-root { --rdp-day-width: 32px; --rdp-day-height: 36px; }
                }
                @container nut-page (max-width: 340px) {
                    .nut-daypicker .rdp-root { --rdp-day-width: 28px; --rdp-day-height: 34px; }
                }

                /* 3-up action strip under the AI input */
                .nut-strip-btn { min-width: 0; min-height: 40px; padding: 0 10px; border-radius: 12px; display: inline-flex; align-items: center; justify-content: center; gap: 6px; font-size: 13px; font-weight: 600; white-space: nowrap; cursor: pointer; transition: border-color .15s ease, background .15s ease, opacity .15s ease; }
                .nut-strip-btn:hover { filter: brightness(1.08); }
                @container nut-page (max-width: 400px) { .nut-strip-btn { font-size: 12px; gap: 4px; padding: 0 4px; } }
                @media (pointer: coarse) { .nut-strip-btn { min-height: 44px; } }

                /* Food rows: container-aware macro columns.
                   --act reserves room for Copy/Edit/Remove on desktop so they
                   never overlap kcal; touch collapses to a single 44px ⋯ button. */
                .nut-meal-list { container: nut-meal / inline-size; }
                .nut-row { display: grid; grid-template-columns: minmax(0, 1fr) 48px 48px 48px 48px 74px var(--act, 104px); align-items: center; position: relative; }
                @container nut-meal (max-width: 520px) { .nut-row { grid-template-columns: minmax(0, 1fr) auto var(--act, 104px); column-gap: 12px; } .nut-pcf { display: none; } }
                @media (pointer: coarse) { .nut-row { --act: 48px; } }

                /* Row actions: reveal on hover AND focus-within for keyboard users (WCAG 2.1.1 / 2.4.7) */
                .nut-actions { position: absolute; right: 4px; top: 0; bottom: 0; display: flex; align-items: center; justify-content: flex-end; gap: 4px; transition: opacity .15s; }
                @media (hover: hover) and (pointer: fine) {
                    .nut-actions { opacity: 0; }
                    .nut-row:hover .nut-actions, .nut-row:focus-within .nut-actions { opacity: 1; }
                }

                /* Touch: collapse row actions into one ⋯ button */
                .nut-more-btn { display: none; justify-self: end; width: 44px; height: 44px; border-radius: 10px; border: 1px solid var(--border); background: var(--card-2); color: var(--dim); cursor: pointer; place-items: center; }
                @media (pointer: coarse) {
                    .nut-actions { display: none; }
                    .nut-more-btn { display: grid; }
                }

                /* Meal header copy button */
                .nut-meal-copy { display: inline-flex; align-items: center; justify-content: center; gap: 6px; height: 32px; padding: 0 10px; border-radius: 9px; border: 1px solid var(--border); background: oklch(1 0 0 / .03); color: var(--dim); font-size: 12px; font-weight: 600; white-space: nowrap; cursor: pointer; }
                @container nut-meal (max-width: 360px) { .nut-meal-copy-label { display: none; } .nut-meal-copy { width: 32px; padding: 0; } }
                @media (pointer: coarse) {
                    .nut-meal-copy { width: 44px; height: 44px; padding: 0; }
                    .nut-meal-copy-label { display: none; }
                }

                /* Toast clears fixed mobile bottom tab bar */
                .nut-toast { bottom: calc(var(--mobile-tabbar-h) + 0.5rem); }
                @media (min-width: 640px) { .nut-toast { bottom: max(1.5rem, env(safe-area-inset-bottom, 0px)); } }

                /* Comfortable tap targets on touch devices (WCAG 2.5.5) */
                @media (pointer: coarse) { .nut-tap { min-width: 44px; min-height: 44px; } }
            `}</style>

            <main className="nut-shell" style={{
                width: "100%", maxWidth: 896, margin: "0 auto",
                paddingLeft: "max(16px, env(safe-area-inset-left))",
                paddingRight: "max(16px, env(safe-area-inset-right))",
                paddingTop: 8, paddingBottom: 48,
                display: "grid", gridTemplateColumns: "minmax(0, 1fr)", minWidth: 0, gap: 20,
            }}>
                {/* Header */}
                <div style={{ paddingTop: 8 }}>
                    <Link to="/" style={{ fontSize: 13, color: "var(--dim)", textDecoration: "none" }}>← Back to Tracker</Link>
                    <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", gap: 16, flexWrap: "wrap", marginTop: 8 }}>
                        <div>
                            <h1 className="page-title" style={{ margin: 0 }}>Nutrition</h1>
                            <p style={{ margin: "8px 0 0", color: "var(--dim)", fontSize: 14 }}>
                                Paste your food notes — the catalog fills in real label macros, AI scales the rest.
                            </p>
                        </div>
                        <button className="nut-tap" onClick={() => { setSyncMsg(null); syncMutation.mutate(); }} disabled={syncMutation.isPending}
                            style={{ display: "inline-flex", alignItems: "center", gap: 8, padding: "9px 15px", borderRadius: 999, border: "1px solid var(--border)", background: "oklch(1 0 0 / .03)", color: "var(--dim)", fontWeight: 600, fontSize: 13, cursor: "pointer", opacity: syncMutation.isPending ? 0.6 : 1 }}>
                            <Icon name="sync" size={15} style={syncMutation.isPending ? { animation: "spin 1s linear infinite" } : undefined} />
                            {syncMutation.isPending ? "Syncing…" : "Sync catalog"}
                        </button>
                    </div>
                    {syncMsg && <p style={{ fontSize: 11, color: "var(--faint)", marginTop: 8 }}>{syncMsg}</p>}
                </div>

                {error && (
                    <div style={{ padding: 12, borderRadius: 12, fontSize: 14, background: "oklch(0.55 0.2 25 / 0.1)", border: "1px solid oklch(0.55 0.2 25 / 0.3)", color: "oklch(0.75 0.12 25)" }}>{error}</div>
                )}

                <DateStrip selected={selectedDate} onSelect={setSelectedDate} loggedDates={loggedDates} />

                {/* Summary: ring + macros | water */}
                <div className="nut-summary">
                    <Card style={{ padding: 22, display: "flex", alignItems: "center", justifyContent: "center", gap: 28, flexWrap: "wrap" }}>
                        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 14 }}>
                            <CalorieRing consumed={summary.totalCalories} goal={calorieGoal} size={210} />
                            <div style={{ display: "flex", gap: 22 }}>
                                <div style={{ textAlign: "center" }}>
                                    <div style={{ fontSize: 19, fontWeight: 800, color: "var(--text)", fontVariantNumeric: "tabular-nums" }}>{roundToWhole(summary.totalCalories)}</div>
                                    <div style={{ fontSize: 11, color: "var(--faint)", marginTop: 2 }}>Consumed</div>
                                </div>
                                <div style={{ width: 1, background: "var(--border)" }} />
                                <div style={{ textAlign: "center" }}>
                                    <div style={{ fontSize: 19, fontWeight: 800, color: "var(--text)", fontVariantNumeric: "tabular-nums" }}>{calorieGoal > 0 ? roundToWhole(calorieGoal) : "—"}</div>
                                    <div style={{ fontSize: 11, color: "var(--faint)", marginTop: 2 }}>Goal</div>
                                </div>
                            </div>
                        </div>
                        <div style={{ flex: "1 1 220px", minWidth: 0 }}>
                            <MacroBars
                                totals={{ p: summary.totalProtein, c: summary.totalCarbs, f: summary.totalFat, a: summary.totalAlcohol }}
                                goals={{ protein: targets.protein_target, carbs: targets.carbs_target, fat: targets.fat_target }}
                                prev={prevTotals}
                            />
                            {targets.protein_target === 0 && targets.carbs_target === 0 && targets.fat_target === 0 && (
                                <div style={{ marginTop: 14 }}>
                                    <Link to="/profile" style={{ fontSize: 12, color: "var(--accent)" }}>Set your macro targets in Profile →</Link>
                                </div>
                            )}
                        </div>
                    </Card>
                    <WaterCard glasses={glasses} goal={waterTarget} onSave={(n) => { saveWater(n); flash("Water saved"); }} isSaving={isSavingWater} />
                </div>

                {/* Input */}
                <AIInput dateLabel={dateLabel} value={text} setValue={setText} onParse={handleSubmit} onManual={() => openModal("Breakfast", null)} onPhotoLog={openLogModal} onCopyRecent={openCopyRecent} isParsing={isParsing} />

                {/* Food log */}
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginTop: 4 }}>
                    <h2 style={{ margin: 0, fontSize: 20, fontWeight: 800, color: "var(--text)" }}>Food log</h2>
                    {items.length > 0 && (
                        <button onClick={() => { if (window.confirm("Clear all nutrition entries for this date?")) { deleteDay(); flash("Day cleared"); } }}
                            style={{ display: "inline-flex", alignItems: "center", gap: 7, background: "none", border: "none", color: "var(--faint)", fontWeight: 600, fontSize: 13, cursor: "pointer" }}>
                            <Icon name="close" size={14} /> Clear day
                        </button>
                    )}
                </div>

                {isLoading ? (
                    <div style={{ display: "grid", gap: 16 }}>
                        <div className="skeleton" style={{ height: 96, borderRadius: 18 }} />
                        <div className="skeleton" style={{ height: 96, borderRadius: 18 }} />
                    </div>
                ) : (
                    <div className="nut-meal-list" style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 16 }}>
                        {groupedItems.map((g) => (
                            <MealSection key={g.meal} meal={g.meal} emoji={g.emoji} items={g.items}
                                copyDisabled={copyDisabled}
                                isTodayView={isTodayView}
                                onAdd={(m) => openModal(m, null)}
                                onCopyMeal={openMealCopy}
                                onCopy={(it) => { void handleCopyRow(it); }}
                                onOpenActions={setActionItem}
                                onRemove={(id) => { deleteItem(id); }}
                                onEdit={(it) => openModal(it.meal, it)} />
                        ))}
                    </div>
                )}

                {/* Dataset attribution (CC BY-SA 4.0 + RepDB Free Tier obligations). */}
                <p style={{ marginTop: 24, fontSize: 11, lineHeight: 1.5, color: "var(--faint)" }}>
                    Nutrition reference data: Thai Food Composition Tables (INMU), ThaiFCD 2015 snapshot,
                    and ingredient data via the BaoWio datasets — CC BY-SA 4.0. Exercise data by{" "}
                    <a href="https://repdb.co" target="_blank" rel="noreferrer" style={{ color: "inherit", textDecoration: "underline" }}>
                        RepDB (repdb.co)
                    </a>
                    .
                </p>
            </main>

            <AddFoodModal key={modal.nonce} open={modal.open} meal={modal.meal} initial={modal.editing}
                onClose={closeModal}
                onSave={handleModalSave} isSaving={isConfirming} />

            <LogMealModal key={`log-${logModal.nonce}`} open={logModal.open}
                defaultDate={selectedDate} onClose={closeLogModal} onLogged={flash} />

            {copySheet && (
                <CopyFromRecentSheet
                    open
                    selectedDate={selectedDate}
                    loggedDates={loggedDates}
                    mealCopy={copySheet.mealCopy}
                    mealCopySeedRows={copySheet.seedRows}
                    onClose={closeCopySheet}
                    onConfirmCopy={handleCopyToDate}
                />
            )}

            {actionItem && (
                <FoodRowActionSheet
                    open
                    item={actionItem}
                    duplicate={isTodayView}
                    isCopying={copyDisabled}
                    onClose={() => setActionItem(null)}
                    onCopy={(it) => { void handleCopyRow(it); }}
                    onEdit={(it) => openModal(it.meal, it)}
                    onRemove={(it) => { deleteItem(it.id); }}
                />
            )}

            <CopyToast
                toast={toast}
                undoing={undoing}
                onUndo={() => { void handleUndo(); }}
                onView={handleViewTarget}
                onDismiss={dismissToast}
            />

            {parsedItems && (
                <NutritionReviewModal items={parsedItems} onConfirm={handleConfirmSave} onCancel={cancelReview} isSubmitting={isConfirming} />
            )}
        </div>
    );
}
