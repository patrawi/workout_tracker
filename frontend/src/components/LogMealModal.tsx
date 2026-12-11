import { useState, useCallback } from "react";
import { Pencil } from "lucide-react";
import BottomSheet from "@/components/BottomSheet";
import DropToast from "@/components/DropToast";
import BusyButton from "@/features/nutrition-estimation/components/BusyButton";
import CameraCapture from "@/features/nutrition-estimation/components/CameraCapture";
import ImageSlot, { type AttachedImage } from "@/features/nutrition-estimation/components/ImageSlot";
import { useMealObservations } from "@/features/nutrition-estimation/hooks/useMealObservations";
import { mealObservationApi } from "@/lib/api/mealObservations";
import { SHEET_CANCEL_BTN_CLASS } from "@/lib/sheet-styles";
import { estimateFromCreateOutcome, estimateFromRecalculation } from "@/features/nutrition-estimation/estimate";
import { roundToWhole, roundToOneDecimal } from "@/features/nutrition-estimation/format";
import type {
    CalculateObservationOutcome,
    CreateOutcome,
    MealComponentBreakdown,
    MealType,
    UpdateComponentMacrosInput,
} from "@/types";

// ——— Constants ———

const MEALS: MealType[] = ["Breakfast", "Lunch", "Dinner", "Snack"];

type Step = "photo" | "details" | "result";

// ——— Helpers ———

/** Per-component provenance as collapsed ingredient cards: each card shows the
 *  name over "kcal • grams"; tapping the pencil expands the card in place to
 *  reveal editable weight/macros — the fix is a direct macro edit (there is no
 *  reference picker on the user page); calories re-sync server-side (4/4/9/7). */
function ProvenanceList({
    perComponent,
    onSave,
    onSaveReference,
    saving,
}: {
    perComponent: MealComponentBreakdown[];
    onSave: (position: number, input: UpdateComponentMacrosInput) => Promise<void>;
    onSaveReference: (position: number, name: string) => Promise<void>;
    saving: boolean;
}) {
    const [openIndex, setOpenIndex] = useState<number | null>(null);
    const [draft, setDraft] = useState({ weight: "", protein: "", carbs: "", fat: "" });
    // "บันทึกเป็น reference" (ADR 0031): store this correction as the user's
    // own catalog row so the same dish prices correctly next time.
    const [saveRef, setSaveRef] = useState(false);
    const [refName, setRefName] = useState("");

    const openCard = (i: number, c: MealComponentBreakdown) => {
        if (openIndex === i) {
            setOpenIndex(null);
            return;
        }
        setDraft({
            weight: String(roundToWhole(c.consumed_weight_g.central)),
            protein: String(roundToOneDecimal(c.contribution.protein.central)),
            carbs: String(roundToOneDecimal(c.contribution.carbs.central)),
            fat: String(roundToOneDecimal(c.contribution.fat.central)),
        });
        setRefName(c.name);
        setOpenIndex(i);
    };

    const valid = [draft.weight, draft.protein, draft.carbs, draft.fat].every(
        (s) => s.trim() !== "" && Number.isFinite(Number(s)) && Number(s) >= 0,
    );

    const save = async () => {
        if (openIndex === null || saving || !valid) return;
        await onSave(openIndex, {
            weight_g: Number(draft.weight),
            protein_g: Number(draft.protein),
            carbs_g: Number(draft.carbs),
            fat_g: Number(draft.fat),
        });
        if (saveRef && refName.trim()) {
            await onSaveReference(openIndex, refName.trim());
        }
        setSaveRef(false);
        setOpenIndex(null);
    };

    if (perComponent.length === 0) return null;
    return (
        <div className="space-y-3">
            <span className="text-xs text-surface-400">Ingredients</span>
            <div className="space-y-2.5">
                {perComponent.map((c, i) => {
                    const open = openIndex === i;
                    return (
                        <div
                            key={`${c.name}-${i}`}
                            className="rounded-2xl border border-surface-300/20 bg-[var(--color-surface-100)]/40 overflow-hidden"
                        >
                            {/* Collapsed summary — mockup: name over kcal • grams. */}
                            <div className="flex items-center justify-between gap-3 px-4 py-3.5">
                                <button
                                    type="button"
                                    onClick={() => openCard(i, c)}
                                    aria-expanded={open}
                                    className="flex-1 min-w-0 text-left"
                                >
                                    <span className="block text-sm font-medium text-[var(--foreground)] truncate">{c.name}</span>
                                    <span className="block text-xs text-surface-400 mt-0.5 tabular-nums">
                                        {roundToWhole(c.contribution.calories.central)} kcal •{" "}
                                        {roundToWhole(c.consumed_weight_g.central)} g
                                    </span>
                                </button>
                                <button
                                    type="button"
                                    onClick={() => openCard(i, c)}
                                    aria-expanded={open}
                                    aria-label={`Edit ${c.name}`}
                                    className={`shrink-0 inline-flex items-center justify-center rounded-full p-2 transition active:scale-90 ${
                                        open ? "text-emerald-300 bg-emerald-500/10" : "text-surface-300 hover:bg-[var(--color-surface-200)]/60"
                                    }`}
                                >
                                    <Pencil size={16} aria-hidden />
                                </button>
                            </div>

                            {/* Expanded — editable weight/macros; Save persists the override. */}
                            {open && (
                                <div className="px-4 pb-3.5 space-y-2.5 border-t border-surface-300/10 animate-fade-in">
                                    <div className="flex items-center justify-between gap-2 pt-3">
                                        {c.estimated ? (
                                            <span className="tag-pill text-xs text-amber-300">estimated · kind prior</span>
                                        ) : (
                                            <span className="tag-pill text-xs text-emerald-300">
                                                reference ·{" "}
                                                {c.reference?.name_th ?? c.reference?.name_en ?? `#${c.reference?.id ?? "?"}`}
                                            </span>
                                        )}
                                    </div>

                                    <div className="grid grid-cols-2 gap-2">
                                        <MacroField label="Weight (g)" value={draft.weight} onChange={(v) => setDraft((d) => ({ ...d, weight: v }))} />
                                        <MacroField label="Protein (g)" value={draft.protein} onChange={(v) => setDraft((d) => ({ ...d, protein: v }))} />
                                        <MacroField label="Carbs (g)" value={draft.carbs} onChange={(v) => setDraft((d) => ({ ...d, carbs: v }))} />
                                        <MacroField label="Fat (g)" value={draft.fat} onChange={(v) => setDraft((d) => ({ ...d, fat: v }))} />
                                    </div>

                                    <label className="flex items-center gap-2 text-xs text-surface-300 cursor-pointer select-none">
                                        <input
                                            type="checkbox"
                                            checked={saveRef}
                                            onChange={(e) => setSaveRef(e.target.checked)}
                                            className="accent-emerald-400 h-4 w-4"
                                        />
                                        บันทึกเป็น reference เผื่อมื้อหน้า
                                    </label>
                                    {saveRef && (
                                        <input
                                            type="text"
                                            value={refName}
                                            onChange={(e) => setRefName(e.target.value)}
                                            placeholder="ชื่ออาหาร เช่น หมูแดดเดียว"
                                            maxLength={120}
                                            className="glass-input w-full px-3 py-2 text-sm text-[var(--foreground)]"
                                        />
                                    )}

                                    <button
                                        type="button"
                                        onClick={() => {
                                            void save();
                                        }}
                                        disabled={saving || !valid}
                                        className="btn-primary text-sm w-full transition active:scale-[0.97]"
                                    >
                                        {saving ? "Saving…" : "Save"}
                                    </button>
                                    <p className="text-[11px] text-surface-400">
                                        kcal จะคำนวณใหม่จาก macros อัตโนมัติ (4/4/9 กิโลแคลอรีต่อกรัม)
                                    </p>
                                </div>
                            )}
                        </div>
                    );
                })}
            </div>
        </div>
    );
}

/** One numeric macro/weight field (decimal keypad on mobile). */
function MacroField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
    return (
        <label className="block">
            <span className="block text-[11px] text-surface-400 mb-1">{label}</span>
            <input
                type="text"
                inputMode="decimal"
                value={value}
                onChange={(e) => onChange(e.target.value)}
                className="glass-input w-full px-3 py-2 text-sm text-[var(--foreground)] tabular-nums"
            />
        </label>
    );
}

// ——— Component ———

/** The captured meal photo, surfaced at the top of the step only once it
 *  exists — before that the step is just the live viewfinder (quick capture). */
function CapturedPhotoCard({
    label,
    image,
    onRemove,
}: {
    label: string;
    image: AttachedImage;
    onRemove: () => void;
}) {
    return (
        <div className="animate-pop-in rounded-xl border border-surface-300/20 p-2">
            <div className="flex items-center justify-between gap-1 mb-1.5">
                <span className="text-[11px] text-surface-400 truncate">{label}</span>
                <button
                    type="button"
                    onClick={onRemove}
                    className="text-red-400/70 hover:text-red-400 text-[11px] px-1 shrink-0 transition active:scale-90"
                    aria-label={`Remove ${label}`}
                >
                    ✕
                </button>
            </div>
            <img
                key={image.dataUrl}
                src={image.dataUrl}
                alt={`${label} preview`}
                className="h-20 w-full rounded-lg object-cover border border-surface-300/30"
            />
        </div>
    );
}

interface LogMealModalProps {
    open: boolean;
    onClose: () => void;
    /** Selected date on the Nutrition page (YYYY-MM-DD) — the default log date. */
    defaultDate: string;
    /** Flash a message on the page (success confirmations, reference-pending notice). */
    onLogged: (message: string) => void;
}

/**
 * Two-step meal logging (ADR 0030 + mobile redesign): step 1 is quick capture
 * — one photo of the meal before eating, live camera (auto-prompts permission)
 * or gallery; step 2 collects the details; then the VLM estimates → auto
 * create + confirm → result shows the photo and central nutrition numbers.
 * Steps push/pop with iOS-style spring motion. The after photo is deliberately
 * out of this flow — people photograph food before eating; a leftovers shot
 * only matters in retrospective review, which needs image persistence
 * (ADR 0013/0023) first. No portion modes, no range editing, no review step —
 * correction is post-hoc via the provenance list. Never-block: a failed
 * analysis stays on the details step for retry; a failed confirm keeps a
 * manual fallback button. All state lives here; the parent only opens/closes
 * (remount via key to reset).
 */
export default function LogMealModal({ open, onClose, defaultDate, onLogged }: LogMealModalProps) {
    const { interpret, create, confirm, updateMacros, isInterpreting, isCreating, isConfirming, isUpdatingMacros } =
        useMealObservations();

    const [step, setStep] = useState<Step>("photo");
    /** Push (forward) vs pop (back) — picks the step transition direction. */
    const [direction, setDirection] = useState<"forward" | "back">("forward");
    /** Top toast (drops in, auto-dismisses) — analysis failures, save failures. */
    const [toast, setToast] = useState<{ id: number; message: string } | null>(null);
    const [imageError, setImageError] = useState<string | null>(null);
    /** False until the auto (or manual) confirm dual-writes into nutrition_logs. */
    const [confirmed, setConfirmed] = useState(false);

    const showToast = useCallback((message: string) => {
        setToast({ id: Date.now(), message });
    }, []);

    // Form state
    const [menuName, setMenuName] = useState("");
    const [meal, setMeal] = useState<MealType>("Breakfast");
    const [date, setDate] = useState(defaultDate);
    const [mealSource, setMealSource] = useState("");
    /** Additional info from the user (ADR 0028) — authoritative anchors the VLM
     * must honor (e.g. weights they measured) and persisted with the observation. */
    const [userNote, setUserNote] = useState("");
    const [beforeImage, setBeforeImage] = useState<AttachedImage | null>(null);

    /** Quick capture fills the single meal-photo slot — a second capture
     *  retakes it (the camera stays live so retakes are one tap away). */
    const handleCaptured = useCallback((image: AttachedImage) => {
        setBeforeImage(image);
    }, []);

    // ——— Step navigation (drives the push/pop transition) ———

    const goDetails = useCallback(() => {
        setDirection("forward");
        setStep("details");
    }, []);

    const goBackToPhoto = useCallback(() => {
        setDirection("back");
        setStep("photo");
    }, []);

    // ——— Close: the shared shell animates out, then this runs ———

    const handleClose = useCallback(() => {
        // Drop any in-flight toast with the sheet — a stale one must not re-drop
        // when the modal is opened again.
        setToast(null);
        // The toast lands as the modal clears — the page behind shows fresh totals.
        if (confirmed) onLogged("Logged — daily totals updated");
        onClose();
    }, [confirmed, onLogged, onClose]);

    // Result state
    const [outcome, setOutcome] = useState<CreateOutcome | null>(null);
    /** Recalculated detail after a per-component resolve (ADR 0026) — wins
     * over the create outcome's estimate. */
    const [updated, setUpdated] = useState<CalculateObservationOutcome | null>(null);

    // ——— Analyze → create → confirm (the whole flow, ADR 0030) ———

    const handleAnalyze = useCallback(async () => {
        if (!beforeImage) {
            showToast("Attach a photo of the meal before eating.");
            return;
        }
        let res: CreateOutcome;
        try {
            const result = await interpret(
                menuName.trim(),
                beforeImage.base64,
                undefined,
                userNote.trim() || undefined,
            );
            if (result.status !== "ok" || result.proposal.components.length === 0) {
                showToast(
                    "Couldn't analyze the photo — try again (better light, full plate in frame) or add info describing the meal.",
                );
                return;
            }
            const proposal = result.proposal;
            // A low-confidence dish name arrives stripped to "" (ADR 0017).
            const dishName = proposal.dish_name.trim();
            if (!menuName.trim() && dishName) setMenuName(dishName);
            // Point weights only — the user never sees or edits ranges (ADR 0030);
            // the interval engine still runs (oil bands keep honest uncertainty).
            // No after image in this flow → consumed fractions default to All
            // (a valid ADR 0015 quartile).
            res = await create({
                date,
                meal,
                menu_name: menuName.trim() || dishName || "Logged meal",
                portion_mode: "estimated",
                ...(mealSource.trim() ? { meal_source: mealSource.trim() } : {}),
                ...(userNote.trim() ? { user_note: userNote.trim() } : {}),
                components: proposal.components.map((c) => ({
                    name: c.name,
                    kind: c.kind,
                    weight_g: { low: c.weight_g.central, central: c.weight_g.central, high: c.weight_g.central },
                    consumed_fraction: c.consumed_fraction ?? 1,
                    ...(c.latent_hints && c.latent_hints.length > 0 ? { latent_hints: c.latent_hints } : {}),
                })),
            });
        } catch {
            showToast("Couldn't analyze the photo — check your connection and try again.");
            return;
        }
        setOutcome(res);
        setDirection("forward");
        setStep("result");
        // Auto-confirm dual-writes the central values into nutrition_logs (ADR 0022).
        // On failure the result stays open with a manual fallback (never-block).
        try {
            await confirm(res.observation.id);
            setConfirmed(true);
        } catch (err) {
            showToast(
                err instanceof Error
                    ? `Saved as a draft, but logging failed: ${err.message} — press Confirm & log to retry.`
                    : "Saved as a draft, but logging failed — press Confirm & log to retry.",
            );
        }
    }, [menuName, beforeImage, userNote, date, meal, mealSource, interpret, create, confirm, showToast]);
    // ——— Result rendering ———

    const estimate = updated
        ? estimateFromRecalculation(updated)
        : outcome
            ? estimateFromCreateOutcome(outcome)
            : null;

    const handleSaveMacros = useCallback(
        async (position: number, input: UpdateComponentMacrosInput) => {
            if (!outcome) return;
            try {
                const res = await updateMacros(outcome.observation.id, position, input);
                setUpdated(res);
            } catch (err) {
                showToast(err instanceof Error ? err.message : "Failed to save the ingredient.");
            }
        },
        [outcome, updateMacros, showToast],
    );

    /** Persist the correction as the user's Manual Reference (ADR 0031) —
     *  fires after the macro save; failure surfaces a toast, never blocks. */
    const handleSaveReference = useCallback(
        async (position: number, name: string) => {
            if (!outcome) return;
            try {
                await mealObservationApi.saveComponentReference(outcome.observation.id, position, name);
                showToast(`บันทึก “${name}” เป็น reference แล้ว`);
            } catch (err) {
                showToast(err instanceof Error ? err.message : "Failed to save the reference.");
            }
        },
        [outcome, showToast],
    );

    /** Manual fallback when the auto-confirm failed (never-block, ADR 0030). */
    const handleConfirmRetry = useCallback(async () => {
        if (!outcome) return;
        try {
            await confirm(outcome.observation.id);
            setConfirmed(true);
        } catch (err) {
            showToast(err instanceof Error ? err.message : "Failed to confirm the meal.");
        }
    }, [outcome, confirm, showToast]);

    const stepLabels: Record<Step, string> = {
        photo: "Step 1 of 3 — Photo",
        details: "Step 2 of 3 — Details",
        result: "Step 3 of 3 — Result",
    };

    const busy = isInterpreting || isCreating || isConfirming || isUpdatingMacros;

    return (
        <BottomSheet
            open={open}
            onClose={handleClose}
            title="Log a meal"
            subtitle={stepLabels[step]}
            ariaLabel="Log a meal"
            overlay={
                toast ? (
                    <DropToast key={toast.id} message={toast.message} onDone={() => setToast(null)} />
                ) : null
            }
            footer={(dismiss) => (
                <div className="flex items-center justify-end gap-3">
                    {step === "photo" && (
                        <>
                            <button
                                type="button"
                                onClick={dismiss}
                                className={`inline-flex ${SHEET_CANCEL_BTN_CLASS}`}
                            >
                                Cancel
                            </button>
                            <button
                                type="button"
                                onClick={goDetails}
                                disabled={!beforeImage}
                                className="btn-primary min-h-11 text-sm transition active:scale-[0.97]"
                            >
                                Next
                            </button>
                        </>
                    )}

                    {step === "details" && (
                        <>
                            <button
                                type="button"
                                onClick={goBackToPhoto}
                                disabled={busy}
                                className={`inline-flex ${SHEET_CANCEL_BTN_CLASS}`}
                            >
                                Back
                            </button>
                            <BusyButton
                                onClick={handleAnalyze}
                                busy={busy}
                                busyLabel="Analyzing…"
                                disabled={busy || !beforeImage}
                                className="btn-primary min-h-11 text-sm flex items-center gap-2"
                            >
                                Analyze photo
                            </BusyButton>
                        </>
                    )}

                    {step === "result" && outcome && (
                        confirmed ? (
                            <button
                                type="button"
                                onClick={dismiss}
                                className={`inline-flex ${SHEET_CANCEL_BTN_CLASS}`}
                            >
                                Done
                            </button>
                        ) : (
                            <>
                                <button
                                    type="button"
                                    onClick={dismiss}
                                    className={`inline-flex ${SHEET_CANCEL_BTN_CLASS}`}
                                >
                                    Cancel
                                </button>
                                <BusyButton
                                    onClick={handleConfirmRetry}
                                    busy={isConfirming}
                                    busyLabel="Logging…"
                                    disabled={busy || !estimate}
                                    className="btn-primary min-h-11 text-sm flex items-center gap-2"
                                >
                                    Confirm &amp; log
                                </BusyButton>
                            </>
                        )
                    )}
                </div>
            )}
        >
            {/* Keyed remount per step drives the push/pop transition. */}
            <div key={step} className={`space-y-5 ${direction === "forward" ? "step-in-right" : "step-in-left"}`}>
                {/* ——— Step 1: photo ——— */}
                {step === "photo" && (
                    <div className="space-y-4">
                        {/* Camera-first capture (design: แนบรูป AI) — the
                            viewfinder owns the top of the step, always. */}
                        <CameraCapture onAttach={handleCaptured} onError={setImageError} />

                        {imageError && (
                            <p role="alert" className="text-xs text-amber-400">
                                {imageError}
                            </p>
                        )}

                        {/* The captured photo lands below the camera, appearing
                            only after a capture/pick — the camera never moves. */}
                        {beforeImage && (
                            <CapturedPhotoCard
                                label="รูปก่อนกิน"
                                image={beforeImage}
                                onRemove={() => setBeforeImage(null)}
                            />
                        )}
                    </div>
                )}

                {/* ——— Step 2: details ——— */}
                {step === "details" && (
                    <>
                    <div className="space-y-4">
                        <div>
                            <label htmlFor="log-meal-name" className="text-xs text-surface-400 block mb-1.5">
                                Menu name <span className="text-surface-300/60">(optional — the AI can name it)</span>
                            </label>
                            <input
                                id="log-meal-name"
                                type="text"
                                value={menuName}
                                onChange={(e) => setMenuName(e.target.value)}
                                placeholder="e.g. Khao man gai / ข้าวมันไก่"
                                className="glass-input w-full px-3 py-2.5 text-sm text-[var(--foreground)]"
                            />
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                            <div>
                                <label htmlFor="log-meal-type" className="text-xs text-surface-400 block mb-1.5">
                                    Meal
                                </label>
                                <select
                                    id="log-meal-type"
                                    value={meal}
                                    onChange={(e) => setMeal(e.target.value as MealType)}
                                    className="glass-input w-full px-3 py-2.5 text-sm text-[var(--foreground)]"
                                >
                                    {MEALS.map((m) => (
                                        <option key={m} value={m}>
                                            {m}
                                        </option>
                                    ))}
                                </select>
                            </div>
                            <div>
                                <label htmlFor="log-meal-date" className="text-xs text-surface-400 block mb-1.5">
                                    Date
                                </label>
                                <input
                                    id="log-meal-date"
                                    type="date"
                                    value={date}
                                    onChange={(e) => setDate(e.target.value)}
                                    className="glass-input w-full px-3 py-2 text-sm text-[var(--foreground)]"
                                />
                            </div>
                            <div>
                                <label htmlFor="log-meal-source" className="text-xs text-surface-400 block mb-1.5">
                                    Meal source <span className="text-surface-300/60">(optional)</span>
                                </label>
                                <input
                                    id="log-meal-source"
                                    type="text"
                                    value={mealSource}
                                    onChange={(e) => setMealSource(e.target.value)}
                                    placeholder="e.g. Canteen, home-cooked"
                                    className="glass-input w-full px-3 py-2.5 text-sm text-[var(--foreground)]"
                                />
                            </div>
                        </div>

                        {/* Additional info becomes authoritative constraints for the AI (ADR 0028). */}
                        <div>
                            <label htmlFor="log-user-note" className="text-xs text-surface-400 block mb-1.5">
                                Additional info <span className="text-surface-300/60">(optional — weights you know, what you skipped)</span>
                            </label>
                            <textarea
                                id="log-user-note"
                                value={userNote}
                                onChange={(e) => setUserNote(e.target.value)}
                                rows={2}
                                maxLength={500}
                                placeholder="e.g. ข้าวเหนียว 150 g, หมูพวง 180 g, ไม่กินน้ำจิ้ม"
                                className="glass-input w-full px-3 py-2.5 text-sm text-[var(--foreground)] resize-none"
                            />
                        </div>

                        <div className="space-y-3">
                            <ImageSlot
                                label="Before photo"
                                required
                                inputLabel="Before photo"
                                image={beforeImage}
                                onAttach={setBeforeImage}
                                onRemove={() => setBeforeImage(null)}
                                onError={setImageError}
                            />

                            {imageError && (
                                <p role="alert" className="text-xs text-amber-400">
                                    {imageError}
                                </p>
                            )}
                        </div>
                    </div>

                    <p className="text-[11px] text-surface-400">
                        Analyzing saves and logs the meal automatically with the AI's estimate —
                        adjust any component afterwards from its provenance row below.
                    </p>
                    </>
                )}

                {/* ——— Step 3: result ——— */}
                {step === "result" && outcome && (
                    <>
                    {confirmed ? (
                        <p className="text-xs text-emerald-300 flex items-center gap-1.5">
                            <span aria-hidden>✓</span> Logged — included in today's totals
                        </p>
                    ) : (
                        <p className="text-xs text-amber-300">
                            Saved as a draft — not in today's totals yet. Press Confirm &amp; log below.
                        </p>
                    )}

                    {outcome.match.tier === "gap" && (
                        <p className="text-xs text-surface-400">
                            Some components had no catalog match — their numbers are coarse
                            kind-prior estimates (marked below).
                        </p>
                    )}

                    {beforeImage && (
                        <img
                            src={beforeImage.dataUrl}
                            alt="Attached meal photo"
                            className="w-full max-h-64 object-cover rounded-xl border border-surface-300/20"
                        />
                    )}

                    {estimate && (
                        <div className="space-y-3">
                            {/* Central estimate only — no ranges (ADR 0030). */}
                            <div className="rounded-xl border border-surface-300/20 p-4">
                                <div className="flex items-baseline justify-between">
                                    <span className="text-3xl font-bold text-[var(--foreground)] tabular-nums">
                                        {roundToWhole(estimate.calculation.nutrients.calories.central)}
                                    </span>
                                    <span className="text-sm text-surface-400">kcal</span>
                                </div>
                                <div className="grid grid-cols-3 gap-2 mt-3">
                                    <div className="rounded-lg bg-surface-100/50 px-3 py-2">
                                        <span className="block text-[11px] text-surface-400">Protein</span>
                                        <span className="text-sm font-semibold text-[var(--foreground)] tabular-nums">
                                            {roundToOneDecimal(estimate.calculation.nutrients.protein.central)} g
                                        </span>
                                    </div>
                                    <div className="rounded-lg bg-surface-100/50 px-3 py-2">
                                        <span className="block text-[11px] text-surface-400">Carbs</span>
                                        <span className="text-sm font-semibold text-[var(--foreground)] tabular-nums">
                                            {roundToOneDecimal(estimate.calculation.nutrients.carbs.central)} g
                                        </span>
                                    </div>
                                    <div className="rounded-lg bg-surface-100/50 px-3 py-2">
                                        <span className="block text-[11px] text-surface-400">Fat</span>
                                        <span className="text-sm font-semibold text-[var(--foreground)] tabular-nums">
                                            {roundToOneDecimal(estimate.calculation.nutrients.fat.central)} g
                                        </span>
                                    </div>
                                </div>
                            </div>

                            <ProvenanceList
                                perComponent={
                                    (updated ?? outcome).observation.calculation?.per_component ?? []
                                }
                                onSave={handleSaveMacros}
                                onSaveReference={handleSaveReference}
                                saving={isUpdatingMacros}
                            />
                        </div>
                    )}
                    </>
                )}
            </div>
        </BottomSheet>
    );
}
