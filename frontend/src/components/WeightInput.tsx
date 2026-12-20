import { useState, useId } from "react";
import WeightUnitToggle from "@/components/WeightUnitToggle";
import { WEIGHT_ROW_LABEL_HEIGHT_CLASS } from "@/lib/sheet-styles";
import {
    formatWeightNum,
    isDecimalDraft,
    kgToLb,
    lbToKg,
    parseDecimalInput,
    type WeightUnit,
} from "@/lib/weight-unit";

interface WeightInputProps {
    id?: string;
    label: string;
    valueKg: number;
    onChangeKg: (kg: number) => void;
    initialUnit?: WeightUnit;
    initialInputWeight?: number;
    disabled?: boolean;
    placeholder?: string;
}

/**
 * Unit-aware workout weight input (kg | lb) that always emits canonical kg
 * while showing an instant live conversion readout underneath.
 */
export default function WeightInput({
    id,
    label,
    valueKg,
    onChangeKg,
    initialUnit = "kg",
    initialInputWeight,
    disabled = false,
    placeholder = "0",
}: WeightInputProps) {
    const generatedId = useId();
    const inputId = id ?? generatedId;
    const hintId = `${inputId}-conversion`;

    const [unit, setUnit] = useState<WeightUnit>(initialUnit);
    const [rawText, setRawText] = useState<string>(() => {
        if (initialUnit === "lb") {
            if (initialInputWeight != null && initialInputWeight > 0) {
                return formatWeightNum(initialInputWeight, 2);
            }
            return valueKg > 0 ? formatWeightNum(kgToLb(valueKg), 1) : "0";
        }
        return formatWeightNum(valueKg, 2);
    });

    const handleUnitSwitch = (nextUnit: WeightUnit) => {
        if (nextUnit === unit) return;
        setUnit(nextUnit);
        if (valueKg <= 0) {
            setRawText(rawText.trim() === "" ? "" : "0");
            return;
        }
        setRawText(
            nextUnit === "lb"
                ? formatWeightNum(kgToLb(valueKg), 1)
                : formatWeightNum(valueKg, 2),
        );
    };

    const handleChange = (nextRaw: string) => {
        if (!isDecimalDraft(nextRaw)) return;
        setRawText(nextRaw);
        const parsed = parseDecimalInput(nextRaw);
        if (parsed === null) {
            onChangeKg(0);
            return;
        }
        onChangeKg(unit === "lb" ? lbToKg(parsed) : parsed);
    };

    const showConversion = !disabled && valueKg > 0;
    const convertedSummary =
        unit === "lb"
            ? `= ${formatWeightNum(valueKg, 2)} kg (saved)`
            : `= ${formatWeightNum(kgToLb(valueKg), 1)} lb`;

    return (
        <div className="min-w-0">
            <div className={`flex items-center justify-between gap-2 mb-1.5 ${WEIGHT_ROW_LABEL_HEIGHT_CLASS}`}>
                <label
                    htmlFor={inputId}
                    className="min-w-0 truncate text-xs text-[var(--muted-foreground)]"
                >
                    {label}
                </label>

                {!disabled ? (
                    <WeightUnitToggle
                        value={unit}
                        onChange={handleUnitSwitch}
                        legend={`Weight unit for ${label}`}
                        idPrefix={`${inputId}-unit`}
                        size="xs"
                    />
                ) : null}
            </div>

            <div className="relative">
                <input
                    id={inputId}
                    type="text"
                    inputMode="decimal"
                    autoComplete="off"
                    autoCorrect="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    enterKeyHint="next"
                    value={disabled ? "0" : rawText}
                    onChange={(e) => handleChange(e.target.value)}
                    disabled={disabled}
                    placeholder={placeholder}
                    aria-describedby={showConversion ? hintId : undefined}
                    className="glass-input w-full pl-3 pr-9 min-h-11 text-base sm:text-sm text-[var(--foreground)] tabular-nums"
                />
                {!disabled ? (
                    <span
                        aria-hidden="true"
                        className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-[11px] font-medium text-[var(--muted-foreground)]"
                    >
                        {unit}
                    </span>
                ) : null}
            </div>

            {showConversion ? (
                <p
                    id={hintId}
                    className={`mt-1 text-[11px] tabular-nums ${
                        unit === "lb"
                            ? "text-[var(--color-accent-400)] font-medium"
                            : "text-[var(--muted-foreground)]"
                    }`}
                >
                    {convertedSummary}
                </p>
            ) : null}
        </div>
    );
}
