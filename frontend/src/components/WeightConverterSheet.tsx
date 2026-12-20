import { useState, useId } from "react";
import { ArrowLeftRight } from "lucide-react";
import BottomSheet from "@/components/BottomSheet";
import WeightUnitToggle from "@/components/WeightUnitToggle";
import {
    formatWeightNum,
    isDecimalDraft,
    kgToLb,
    lbToKg,
    parseDecimalInput,
    type WeightUnit,
} from "@/lib/weight-unit";

interface WeightConverterSheetProps {
    open: boolean;
    onClose: () => void;
}

const LB_PRESETS = [10, 15, 20, 25, 30, 35, 45, 50, 60, 70, 80, 90, 100, 120, 135] as const;
const KG_PRESETS = [5, 7.5, 10, 12.5, 15, 20, 25, 30, 40, 50, 60, 80, 100] as const;

/**
 * Quick gym lb ↔ kg converter sheet: instant two-way conversion with
 * one-tap common plate/dumbbell/cable-stack presets.
 */
export default function WeightConverterSheet({ open, onClose }: WeightConverterSheetProps) {
    const idPrefix = useId();
    const [lbText, setLbText] = useState("10");
    const [kgText, setKgText] = useState("4.54");
    const [activeSide, setActiveSide] = useState<WeightUnit>("lb");
    const [presetUnit, setPresetUnit] = useState<WeightUnit>("lb");

    const lbInputId = `${idPrefix}-lb`;
    const kgInputId = `${idPrefix}-kg`;

    const handleLbChange = (raw: string) => {
        if (!isDecimalDraft(raw)) return;
        setActiveSide("lb");
        setLbText(raw);
        const parsed = parseDecimalInput(raw);
        if (parsed === null) {
            setKgText("");
            return;
        }
        setKgText(parsed === 0 ? "0" : formatWeightNum(lbToKg(parsed), 2));
    };

    const handleKgChange = (raw: string) => {
        if (!isDecimalDraft(raw)) return;
        setActiveSide("kg");
        setKgText(raw);
        const parsed = parseDecimalInput(raw);
        if (parsed === null) {
            setLbText("");
            return;
        }
        setLbText(parsed === 0 ? "0" : formatWeightNum(kgToLb(parsed), 1));
    };

    const applyPreset = (value: number, unit: WeightUnit) => {
        setActiveSide(unit);
        if (unit === "lb") {
            setLbText(formatWeightNum(value, 1));
            setKgText(formatWeightNum(lbToKg(value), 2));
        } else {
            setKgText(formatWeightNum(value, 2));
            setLbText(formatWeightNum(kgToLb(value), 1));
        }
    };

    const presets = presetUnit === "lb" ? LB_PRESETS : KG_PRESETS;
    const activeNumber = parseDecimalInput(presetUnit === "lb" ? lbText : kgText);
    const parsedLb = parseDecimalInput(lbText);
    const parsedKg = parseDecimalInput(kgText);
    const displayLb = parsedLb === null ? "0" : formatWeightNum(parsedLb, 2);
    const displayKg = parsedKg === null ? "0" : formatWeightNum(parsedKg, 2);

    return (
        <BottomSheet
            open={open}
            onClose={onClose}
            title="Weight Converter"
            titleIcon={<ArrowLeftRight className="w-5 h-5 text-[var(--muted-foreground)]" aria-hidden="true" />}
            subtitle="Instant lb ↔ kg lookup · 1 lb = 0.4536 kg"
            ariaLabel="Weight converter between pounds and kilograms"
            maxWidthClass="max-w-md"
        >
            <div className="space-y-5">
                {/* Bidirectional lb ↔ kg inputs */}
                <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-end gap-2.5">
                    <div className="min-w-0">
                        <label
                            htmlFor={lbInputId}
                            className="block text-xs font-semibold uppercase tracking-wider text-[var(--muted-foreground)] mb-1.5"
                        >
                            Pounds (lb)
                        </label>
                        <div className="relative">
                            <input
                                id={lbInputId}
                                name="pounds"
                                type="text"
                                inputMode="decimal"
                                autoComplete="off"
                                autoCorrect="off"
                                autoCapitalize="none"
                                spellCheck={false}
                                enterKeyHint="done"
                                value={lbText}
                                onFocus={() => setActiveSide("lb")}
                                onChange={(e) => handleLbChange(e.target.value)}
                                placeholder="0"
                                className={`glass-input w-full pl-3.5 pr-10 min-h-13 text-2xl font-bold tabular-nums text-[var(--foreground)] transition-colors ${
                                    activeSide === "lb"
                                        ? "border-[var(--color-accent-400)]/60 bg-[var(--accent-surface)]/40"
                                        : ""
                                }`}
                            />
                            <span
                                aria-hidden="true"
                                className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-[var(--muted-foreground)]"
                            >
                                lb
                            </span>
                        </div>
                    </div>

                    <div
                        aria-hidden="true"
                        className="grid place-items-center w-8 h-13 text-[var(--muted-foreground)]"
                    >
                        <ArrowLeftRight className="w-4 h-4" />
                    </div>

                    <div className="min-w-0">
                        <label
                            htmlFor={kgInputId}
                            className="block text-xs font-semibold uppercase tracking-wider text-[var(--muted-foreground)] mb-1.5"
                        >
                            Kilograms (kg)
                        </label>
                        <div className="relative">
                            <input
                                id={kgInputId}
                                name="kilograms"
                                type="text"
                                inputMode="decimal"
                                autoComplete="off"
                                autoCorrect="off"
                                autoCapitalize="none"
                                spellCheck={false}
                                enterKeyHint="done"
                                value={kgText}
                                onFocus={() => setActiveSide("kg")}
                                onChange={(e) => handleKgChange(e.target.value)}
                                placeholder="0"
                                className={`glass-input w-full pl-3.5 pr-10 min-h-13 text-2xl font-bold tabular-nums text-[var(--foreground)] transition-colors ${
                                    activeSide === "kg"
                                        ? "border-[var(--color-accent-400)]/60 bg-[var(--accent-surface)]/40"
                                        : ""
                                }`}
                            />
                            <span
                                aria-hidden="true"
                                className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-[var(--muted-foreground)]"
                            >
                                kg
                            </span>
                        </div>
                    </div>
                </div>

                {/* Live conversion readout */}
                <div className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border)] bg-[var(--color-surface-200)]/50 px-3.5 py-2.5 text-sm tabular-nums">
                    <span
                        role="status"
                        aria-live="polite"
                        className="text-[var(--foreground)] font-medium"
                    >
                        {displayLb} lb{" "}
                        <span className="text-[var(--muted-foreground)] mx-1">=</span>{" "}
                        <span className="text-[var(--color-accent-400)] font-bold">
                            {displayKg} kg
                        </span>
                    </span>
                    {(lbText || kgText) ? (
                        <button
                            type="button"
                            onClick={() => {
                                setLbText("");
                                setKgText("");
                            }}
                            className="inline-flex items-center justify-center min-h-11 min-w-11 sm:min-h-8 sm:min-w-0 [@media(pointer:coarse)]:min-h-11 [@media(pointer:coarse)]:min-w-11 -my-2 sm:my-0 [@media(pointer:coarse)]:-my-2 px-2.5 rounded-lg text-xs font-medium text-[var(--muted-foreground)] hover:text-[var(--foreground)] hover:bg-[var(--color-surface-200)] transition-colors"
                        >
                            Clear
                        </button>
                    ) : null}
                </div>

                {/* Quick gym presets */}
                <div>
                    <div className="flex items-center justify-between gap-2 mb-2.5">
                        <span className="text-xs font-semibold uppercase tracking-wider text-[var(--muted-foreground)]">
                            Quick gym weights
                        </span>
                        <WeightUnitToggle
                            value={presetUnit}
                            onChange={setPresetUnit}
                            legend="Preset unit"
                            idPrefix={`${idPrefix}-preset`}
                            order={["lb", "kg"]}
                        />
                    </div>

                    <div className="grid grid-cols-5 gap-1.5">
                        {presets.map((val) => {
                            const isSelected = activeNumber === val;
                            return (
                                <button
                                    key={`${presetUnit}-${val}`}
                                    type="button"
                                    onClick={() => applyPreset(val, presetUnit)}
                                    className={`min-h-11 rounded-xl border text-xs font-semibold tabular-nums transition-colors ${
                                        isSelected
                                            ? "border-[var(--accent-border)] bg-[var(--accent-surface)] text-[var(--color-accent-400)]"
                                            : "border-[var(--border)] bg-[var(--color-surface-200)]/40 text-[var(--foreground)] hover:border-[var(--color-accent-400)]/40 hover:bg-[var(--color-surface-200)]"
                                    }`}
                                >
                                    {val}
                                    <span className="text-[10px] font-normal text-[var(--muted-foreground)] ml-0.5">
                                        {presetUnit}
                                    </span>
                                </button>
                            );
                        })}
                    </div>
                </div>

                <p className="text-xs text-[var(--muted-foreground)] leading-relaxed">
                    Tip: You can also log directly in pounds like{" "}
                    <code className="px-1.5 py-0.5 rounded bg-[var(--color-surface-200)] text-[var(--foreground)] font-mono text-[11px]">
                        10lbx12 @8
                    </code>{" "}
                    — workouts are auto-converted to kg before saving.
                </p>
            </div>
        </BottomSheet>
    );
}
