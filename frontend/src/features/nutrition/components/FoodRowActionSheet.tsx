import { Copy, Edit3, Trash2 } from "lucide-react";
import BottomSheet from "@/components/BottomSheet";
import { roundToOneDecimal, roundToWhole } from "@/features/nutrition-estimation/format";
import type { NutritionRow } from "@/types";

interface FoodRowActionSheetProps {
    open: boolean;
    item: NutritionRow | null;
    duplicate: boolean;
    isCopying?: boolean;
    onClose: () => void;
    onCopy: (item: NutritionRow) => void;
    onEdit: (item: NutritionRow) => void;
    onRemove: (item: NutritionRow) => void;
}

const ACTION_BTN_STYLE = {
    width: "100%",
    minHeight: 48,
    padding: "12px 16px",
    borderRadius: 12,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    gap: 9,
    fontSize: 15,
    fontWeight: 600,
    cursor: "pointer",
} as const;

/** Touch row action menu: Copy / Edit / Remove in a comfortable bottom sheet. */
export default function FoodRowActionSheet({
    open,
    item,
    duplicate,
    isCopying = false,
    onClose,
    onCopy,
    onEdit,
    onRemove,
}: FoodRowActionSheetProps) {
    if (!item) return null;

    const subtitle = `${item.meal} · ${roundToWhole(item.calories)} kcal · P ${roundToOneDecimal(item.protein)}g · C ${roundToOneDecimal(item.carbs)}g · F ${roundToOneDecimal(item.fat)}g`;

    return (
        <BottomSheet
            open={open}
            onClose={onClose}
            title={item.food_name}
            subtitle={subtitle}
            titleIcon="🍽️"
            ariaLabel={`Actions for ${item.food_name}`}
            maxWidthClass="max-w-[420px]"
        >
            <div style={{ display: "grid", gap: 10 }}>
                <button
                    type="button"
                    disabled={isCopying}
                    onClick={() => {
                        onClose();
                        onCopy(item);
                    }}
                    style={{
                        ...ACTION_BTN_STYLE,
                        border: "1px solid oklch(0.72 0.19 160 / 0.45)",
                        background: "oklch(0.72 0.19 160 / 0.14)",
                        color: "var(--color-accent-400)",
                        opacity: isCopying ? 0.5 : 1,
                        cursor: isCopying ? "default" : "pointer",
                    }}
                >
                    <Copy size={18} aria-hidden="true" />
                    {duplicate ? "Duplicate on Today" : "Copy to Today"}
                </button>
                <button
                    type="button"
                    onClick={() => {
                        onClose();
                        onEdit(item);
                    }}
                    style={{
                        ...ACTION_BTN_STYLE,
                        border: "1px solid var(--border)",
                        background: "oklch(1 0 0 / 0.04)",
                        color: "var(--foreground)",
                    }}
                >
                    <Edit3 size={18} aria-hidden="true" />
                    Edit food
                </button>
                <button
                    type="button"
                    onClick={() => {
                        onClose();
                        onRemove(item);
                    }}
                    style={{
                        ...ACTION_BTN_STYLE,
                        border: "1px solid oklch(0.55 0.2 25 / 0.35)",
                        background: "oklch(0.55 0.2 25 / 0.12)",
                        color: "oklch(0.78 0.13 25)",
                    }}
                >
                    <Trash2 size={18} aria-hidden="true" />
                    Remove item
                </button>
            </div>
        </BottomSheet>
    );
}
