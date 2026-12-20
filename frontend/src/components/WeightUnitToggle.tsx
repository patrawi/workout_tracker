import { useId } from "react";
import type { WeightUnit } from "@/lib/weight-unit";

interface WeightUnitToggleProps {
    value: WeightUnit;
    onChange: (unit: WeightUnit) => void;
    legend: string;
    idPrefix?: string;
    order?: readonly WeightUnit[];
    size?: "xs" | "sm";
    className?: string;
}

const DEFAULT_ORDER: readonly WeightUnit[] = ["kg", "lb"];

/**
 * Shared accessible kg | lb segmented radio toggle. Uses Tailwind `sr-only`
 * (never `.visually-hidden`, which unhides skip-link targets on focus/click)
 * and guarantees 44×44px touch targets on coarse/mobile viewports while
 * staying compact on desktop.
 */
export default function WeightUnitToggle({
    value,
    onChange,
    legend,
    idPrefix,
    order = DEFAULT_ORDER,
    size = "sm",
    className = "",
}: WeightUnitToggleProps) {
    const generatedId = useId();
    const prefix = idPrefix ?? generatedId;
    const groupName = `${prefix}-group`;

    return (
        <fieldset
            className={`inline-flex shrink-0 items-center rounded-lg border border-[var(--border)] bg-[var(--color-surface-200)]/70 p-0.5 ${className}`}
        >
            <legend className="sr-only">{legend}</legend>
            {order.map((unit) => {
                const radioId = `${prefix}-${unit}`;
                const checked = value === unit;
                return (
                    <span key={unit} className="inline-flex">
                        <input
                            id={radioId}
                            type="radio"
                            name={groupName}
                            value={unit}
                            checked={checked}
                            onChange={() => onChange(unit)}
                            className="sr-only peer"
                        />
                        <label
                            htmlFor={radioId}
                            className={`inline-flex cursor-pointer select-none items-center justify-center rounded-md font-semibold leading-none transition-colors min-h-11 min-w-11 sm:min-h-7 sm:min-w-8 [@media(pointer:coarse)]:min-h-11 [@media(pointer:coarse)]:min-w-11 ${
                                size === "xs" ? "px-2 text-[11px]" : "px-2.5 text-xs"
                            } peer-focus-visible:outline-2 peer-focus-visible:outline-offset-1 peer-focus-visible:outline-[var(--color-accent-400)] ${
                                checked
                                    ? "bg-[var(--accent-surface)] text-[var(--color-accent-400)]"
                                    : "text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
                            }`}
                        >
                            {unit}
                        </label>
                    </span>
                );
            })}
        </fieldset>
    );
}
