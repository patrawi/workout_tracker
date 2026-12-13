import { Link } from "react-router-dom";
import { useState } from "react";
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from "recharts";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { TIME_RANGES } from "@/lib/constants";
import { useProfile } from "@/features/profile/hooks/useProfile";
import QuickWeighInBar from "@/features/profile/components/QuickWeighInBar";
import ProfileBentoGrid from "@/features/profile/components/ProfileBentoGrid";
import HeightEditSheet from "@/features/profile/components/HeightEditSheet";
import NutritionTargetsSheet from "@/features/profile/components/NutritionTargetsSheet";
import { useGyms } from "@/features/workouts/hooks/useGyms";
import type { GymRow } from "@/lib/api/gyms";
import GymProfileSheet from "@/components/GymProfileSheet";
import PushNotificationToggle from "@/components/PushNotificationToggle";

type ActiveSheet = "height" | "nutrition" | null;

const CustomTooltip = ({
  active,
  payload,
  label,
}: {
  active?: boolean;
  payload?: Array<{ value: number; color: string }>;
  label?: string;
}) => {
  if (active && payload && payload.length) {
    return (
      <div className="bg-[var(--popover)] border border-[var(--border)] p-3 rounded-lg shadow-xl shadow-black/50">
        <p className="font-medium text-[var(--foreground)] mb-1">{label}</p>
        {payload.map((p, i) => (
          <div
            key={i}
            className="flex items-center gap-2 text-sm text-[var(--muted-foreground)]"
          >
            <div
              className="w-2 h-2 rounded-full"
              style={{ backgroundColor: p.color }}
            />
            <span>
              Bodyweight:{" "}
              <span className="font-medium text-[var(--foreground)]">{p.value} kg</span>
            </span>
          </div>
        ))}
      </div>
    );
  }
  return null;
};

export default function ProfilePage() {
  const {
    profile,
    bodyweights,
    selectedRange,
    setSelectedRange,
    isLoadingProfile,
    isLoadingBodyweights,
    isLoadingMorning,
    logWeight,
    isSavingWeight,
    weightSaved,
    saveProfileFields,
    isSavingFields,
    bmi,
    bmiLabel,
    latestLog,
    loggedToday,
    weightDelta,
  } = useProfile();
  const { gyms, updateEquipmentProfile, isSavingProfile } = useGyms();
  const [editingGym, setEditingGym] = useState<GymRow | null>(null);
  const [activeSheet, setActiveSheet] = useState<ActiveSheet>(null);

  return (
    <div className="min-h-[100dvh]">
      {/* Background ambient glow */}
      <div
        className="fixed inset-0 pointer-events-none -z-10"
        aria-hidden="true"
        style={{
          background:
            "radial-gradient(ellipse 60% 40% at 50% 0%, oklch(0.25 0.15 55 / 0.12), transparent), radial-gradient(ellipse 40% 50% at 80% 20%, oklch(0.3 0.15 160 / 0.1), transparent)",
        }}
      />

      <main className="max-w-4xl mx-auto px-4 sm:px-6 pb-16">
        {/* Header — the back link is desktop-only; phones use the tab bar. */}
        <header className="pt-2 sm:pt-4 pb-5 sm:pb-6">
          <Link
            to="/"
            className="hidden sm:inline-flex items-center gap-1 text-sm text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition-colors mb-2"
          >
            ← Back to Tracker
          </Link>
          <h1 className="page-title">My Profile</h1>
          <p className="text-[var(--muted-foreground)] text-xs sm:text-sm mt-1.5">
            Your body stats are used to calculate volume for bodyweight exercises.
          </p>
        </header>

        {isLoadingProfile ? (
          <div className="space-y-6">
            {/* Quick-log bar + status strip */}
            <div className="space-y-2">
              <div className="skeleton h-12 rounded-xl" />
              <div className="skeleton h-4 w-40 rounded" />
            </div>
            {/* Bento: 2×2 on phones, 4 across on desktop */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
              {[0, 1, 2, 3].map((tile) => (
                <div key={tile} className="skeleton h-32 rounded-2xl" />
              ))}
            </div>
            {/* Bodyweight trend */}
            <div className="skeleton h-80 rounded-xl" />
          </div>
        ) : (
          <div className="animate-slide-up space-y-6">
            <QuickWeighInBar
              weightKg={profile.weight_kg}
              latestLog={latestLog}
              loggedToday={loggedToday}
              weightDelta={weightDelta}
              contextLoading={isLoadingMorning}
              saving={isSavingWeight}
              saved={weightSaved}
              onLog={logWeight}
            />

            <ProfileBentoGrid
              profile={profile}
              bmi={bmi}
              bmiLabel={bmiLabel}
              onEditHeight={() => setActiveSheet("height")}
              onEditNutrition={() => setActiveSheet("nutrition")}
              onSaveWaterTarget={(glasses) =>
                saveProfileFields({ water_target_glasses: glasses })
              }
            />

            {/* Bodyweight trend */}
            <div>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-4 px-1">
                <h3 className="text-lg sm:text-xl font-bold text-[var(--foreground)] flex items-center gap-2">
                  ⚖️ Bodyweight Trend
                </h3>
                <Select value={selectedRange} onValueChange={setSelectedRange}>
                  <SelectTrigger className="w-full sm:w-[160px] glass-input text-[var(--foreground)]">
                    <SelectValue placeholder="Time Range" />
                  </SelectTrigger>
                  <SelectContent className="bg-[var(--card)] border-[var(--border)]">
                    {TIME_RANGES.filter((r) =>
                      ["7", "30", "90", "180", "0"].includes(r.value),
                    ).map((r) => (
                      <SelectItem
                        key={r.value}
                        value={r.value}
                        className="text-[var(--foreground)] hover:bg-[var(--accent)] focus:bg-[var(--accent)]"
                      >
                        {r.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {isLoadingBodyweights ? (
                <div className="glass-card p-4 sm:p-6">
                  <div className="skeleton h-72 rounded-xl" />
                </div>
              ) : bodyweights.length === 0 ? (
                <div className="glass-card p-12 text-center">
                  <p className="text-[var(--muted-foreground)]">
                    No historical data found in this time range.
                  </p>
                </div>
              ) : (
                <div className="glass-card">
                  <div className="px-4 sm:px-6 pt-6 pb-6">
                    <div className="h-72">
                      <ResponsiveContainer width="100%" height="100%">
                        <LineChart data={bodyweights}>
                          <CartesianGrid
                            strokeDasharray="3 3"
                            stroke="var(--border)"
                            opacity={0.4}
                          />
                          <XAxis
                            dataKey="date"
                            stroke="var(--muted-foreground)"
                            fontSize={12}
                            tickLine={false}
                          />
                          <YAxis
                            stroke="var(--muted-foreground)"
                            fontSize={12}
                            tickLine={false}
                            axisLine={false}
                            unit=" kg"
                            domain={["dataMin - 1", "dataMax + 1"]}
                          />
                          <Tooltip content={<CustomTooltip />} />
                          <Line
                            type="monotone"
                            dataKey="weight"
                            name="Bodyweight"
                            stroke="var(--chart-4)"
                            strokeWidth={3}
                            dot={{
                              r: 4,
                              fill: "var(--chart-4)",
                              stroke: "var(--card)",
                              strokeWidth: 2,
                            }}
                            activeDot={{
                              r: 6,
                              fill: "var(--chart-4)",
                              stroke: "var(--background)",
                              strokeWidth: 2,
                            }}
                          />
                        </LineChart>
                      </ResponsiveContainer>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Gyms (PAT-56 Phase 2): Gym Profile equipment editor */}
            <div className="glass-card p-5 sm:p-6 space-y-4">
              <h3 className="text-lg font-bold text-[var(--foreground)] flex items-center gap-2">
                🏋️ Gyms
              </h3>
              {gyms.length === 0 ? (
                <p className="text-sm text-[var(--muted-foreground)]">
                  ยังไม่มียิม — ยิมจะถูกเพิ่มอัตโนมัติเมื่อบันทึกซ้อมพร้อมระบุยิม
                </p>
              ) : (
                <div className="space-y-2">
                  {gyms.map((gym) => (
                    <button
                      key={gym.id}
                      onClick={() => setEditingGym(gym)}
                      className="w-full flex items-center justify-between px-4 py-3 rounded-lg text-left transition-all hover:opacity-90"
                      style={{
                        background: "oklch(0.22 0.015 260 / 0.4)",
                        border: "1px solid oklch(0.28 0.015 260 / 0.3)",
                      }}
                    >
                      <span className="text-sm text-[var(--foreground)] font-medium truncate">
                        {gym.name}
                      </span>
                      <span
                        className="text-xs px-2 py-0.5 rounded-full whitespace-nowrap ml-3"
                        style={
                          gym.equipment === null
                            ? { background: "oklch(0.25 0.01 260 / 0.5)", color: "var(--muted-foreground)" }
                            : { background: "oklch(0.65 0.22 160 / 0.12)", color: "oklch(0.72 0.19 160)" }
                        }
                      >
                        {gym.equipment === null
                          ? "ไม่จำกัด"
                          : `${gym.equipment.length} อุปกรณ์`}
                      </span>
                    </button>
                  ))}
                </div>
              )}
              <p className="text-xs text-[var(--muted-foreground)]">
                แตะยิมเพื่อตั้งโปรไฟล์อุปกรณ์ — โค้ชจะใช้เลือก/substitute ท่าตอนวางแผน
              </p>
            </div>

            {/* Push Notifications Settings */}
            <div className="glass-card p-5 sm:p-6 space-y-4">
              <h3 className="text-lg font-bold text-[var(--foreground)] flex items-center gap-2">
                🔔 Settings
              </h3>
              <PushNotificationToggle />
            </div>
          </div>
        )}
      </main>

      <HeightEditSheet
        open={activeSheet === "height"}
        onClose={() => setActiveSheet(null)}
        weightKg={profile.weight_kg}
        heightCm={profile.height_cm}
        saving={isSavingFields}
        onSave={(heightCm) => saveProfileFields({ height_cm: heightCm })}
      />

      <NutritionTargetsSheet
        open={activeSheet === "nutrition"}
        onClose={() => setActiveSheet(null)}
        profile={profile}
        saving={isSavingFields}
        onSave={(patch) => saveProfileFields(patch)}
      />

      {editingGym && (
        <GymProfileSheet
          gym={gyms.find((g) => g.id === editingGym.id) ?? editingGym}
          onClose={() => setEditingGym(null)}
          saving={isSavingProfile}
          onSave={async (equipment) => {
            await updateEquipmentProfile.mutateAsync({
              id: editingGym.id,
              equipment,
            });
            setEditingGym(null);
          }}
        />
      )}
    </div>
  );
}
