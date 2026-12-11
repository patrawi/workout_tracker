import { useState } from "react";
import BottomSheet from "@/components/BottomSheet";
import type { GymRow } from "@/lib/api/gyms";
import { EQUIPMENT_GROUPS } from "@/features/workouts/equipment-catalog";

interface GymProfileSheetProps {
    gym: GymRow;
    onClose: () => void;
    onSave: (equipment: string[] | null) => Promise<void>;
    saving: boolean;
}

/**
 * Gym Profile editor (PAT-56 Phase 2, ADR 0027): three equipment groups with
 * per-machine ticks. Tapping a group header presets the whole group, then
 * untick what that gym lacks — setup is one pass per gym. `null` ticks = no
 * profile (the gym is unrestricted); an empty tick list is a real profile
 * with nothing available.
 *
 * Bottom-to-top sheet on phones, centered glass modal on sm+.
 */
export default function GymProfileSheet({ gym, onClose, onSave, saving }: GymProfileSheetProps) {
    // null = untouched profile; array = what will be saved.
    const [ticks, setTicks] = useState<string[] | null>(gym.equipment);
    // Group collapse state (expanded by default); the group NAME is the
    // whole-group preset tap, the chevron alone collapses — two separate
    // targets so a preset never hides the machines.
    const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});

    const hasProfile = ticks !== null;

    function toggleItem(value: string) {
        setTicks((prev) => {
            const base = prev ?? [];
            return base.includes(value)
                ? base.filter((v) => v !== value)
                : [...base, value];
        });
    }

    function toggleGroup(values: string[]) {
        setTicks((prev) => {
            const base = prev ?? [];
            const allTicked = values.every((v) => base.includes(v));
            return allTicked
                ? base.filter((v) => !values.includes(v))
                : [...new Set([...base, ...values])];
        });
    }

    return (
        <BottomSheet
            open
            onClose={onClose}
            title={gym.name}
            titleIcon="🏋️"
            subtitle={
                hasProfile
                    ? `โปรไฟล์อุปกรณ์ · ${ticks.length} รายการ`
                    : "ยังไม่มีโปรไฟล์ — โค้ชจะไม่จำกัดอุปกรณ์ที่ยิมนี้"
            }
            ariaLabel={`Gym profile for ${gym.name}`}
            maxWidthClass="max-w-xl"
            footer={() => (
                <div className="flex items-center justify-between gap-3">
                    <button
                        type="button"
                        onClick={() => setTicks(null)}
                        disabled={!hasProfile || saving}
                        className="inline-flex items-center justify-center min-h-11 px-2 rounded-xl text-xs text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition-colors disabled:opacity-40"
                    >
                        ล้างโปรไฟล์ (ไม่จำกัด)
                    </button>
                    <div className="flex items-center gap-2">
                        <button
                            type="button"
                            onClick={() => onSave(ticks)}
                            disabled={saving}
                            className="min-h-12 px-5 rounded-xl text-sm font-bold transition-opacity hover:opacity-90 disabled:opacity-50"
                            style={{ background: "oklch(0.72 0.19 160)", color: "oklch(0.15 0.02 160)" }}
                        >
                            {saving ? "กำลังบันทึก…" : hasProfile ? `บันทึก (${ticks.length} อุปกรณ์)` : "บันทึก"}
                        </button>
                    </div>
                </div>
            )}
        >
            <div className="space-y-5">
                {!hasProfile && (
                    <div
                        className="rounded-lg px-4 py-3 text-xs text-[var(--muted-foreground)]"
                        style={{ background: "oklch(0.22 0.015 260 / 0.4)", border: "1px solid oklch(0.28 0.015 260 / 0.3)" }}
                    >
                        ติ๊กอุปกรณ์ที่ยิมนี้มี แล้วกดบันทึก — โค้ชจะเลือก/substitute ท่าตามที่ติ๊กเท่านั้น
                        (ท่าที่เคยเล่นที่ยิมนี้ถือว่าเล่นได้อยู่แล้ว)
                    </div>
                )}

                {/* Equipment groups */}
                <div className="space-y-5">
                    {EQUIPMENT_GROUPS.map((group) => {
                        const values = group.items.map((i) => i.value);
                        const tickedCount = hasProfile
                            ? values.filter((v) => ticks.includes(v)).length
                            : 0;
                        const isCollapsed = collapsed[group.key] ?? false;
                        return (
                            <div key={group.key}>
                                <div className="flex items-center justify-between gap-2 mb-2">
                                    <div className="flex items-center gap-1 min-w-0">
                                        <button
                                            type="button"
                                            onClick={() => toggleGroup(values)}
                                            className="min-h-11 text-sm font-bold text-[var(--foreground)] hover:opacity-80 transition-opacity truncate"
                                            title="แตะเพื่อติ๊ก/ล้างทั้งกลุ่ม"
                                        >
                                            {group.label}
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() =>
                                                setCollapsed((prev) => ({ ...prev, [group.key]: !isCollapsed }))
                                            }
                                            className="grid place-items-center w-11 h-11 sm:w-9 sm:h-9 shrink-0 text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition-colors text-xs"
                                            aria-label={isCollapsed ? "ขยายกลุ่ม" : "พับกลุ่ม"}
                                        >
                                            {isCollapsed ? "▸" : "▾"}
                                        </button>
                                    </div>
                                    <span
                                        className="shrink-0 text-xs px-2 py-0.5 rounded-full tabular-nums"
                                        style={
                                            tickedCount > 0
                                                ? { background: "oklch(0.65 0.22 160 / 0.12)", color: "oklch(0.72 0.19 160)" }
                                                : { background: "oklch(0.25 0.01 260 / 0.5)", color: "var(--muted-foreground)" }
                                        }
                                    >
                                        {tickedCount}/{values.length}
                                    </span>
                                </div>
                                {!isCollapsed && (
                                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                                        {group.items.map((item) => {
                                            const ticked = hasProfile && ticks.includes(item.value);
                                            return (
                                                <button
                                                    key={item.value}
                                                    type="button"
                                                    onClick={() => toggleItem(item.value)}
                                                    className="text-left text-xs px-3 min-h-11 rounded-lg transition-all break-words"
                                                    style={
                                                        ticked
                                                            ? {
                                                                  background: "oklch(0.65 0.22 160 / 0.12)",
                                                                  border: "1px solid oklch(0.72 0.19 160 / 0.4)",
                                                                  color: "oklch(0.72 0.19 160)",
                                                              }
                                                            : {
                                                                  background: "oklch(0.22 0.015 260 / 0.4)",
                                                                  border: "1px solid oklch(0.28 0.015 260 / 0.3)",
                                                                  color: "var(--muted-foreground)",
                                                              }
                                                    }
                                                >
                                                    {ticked ? "✓ " : ""}
                                                    {item.label}
                                                </button>
                                            );
                                        })}
                                    </div>
                                )}
                            </div>
                        );
                    })}
                </div>
            </div>
        </BottomSheet>
    );
}
