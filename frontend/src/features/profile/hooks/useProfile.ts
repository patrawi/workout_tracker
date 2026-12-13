import { useState, useCallback, useEffect, useRef, useMemo } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { profileApi, bodyweightApi, type BodyweightRecord } from "@/lib/api";
import { queryKeys } from "@/lib/query-keys";
import type { ProfileData, ProfileRow } from "@/types";
import { getLocalDateStr } from "@/lib/date-utils";
import {
  calculateBmi,
  formatShortDate,
  type BmiCategory,
} from "@/features/profile/profile.utils";

/** How long the quick-log bar keeps its "saved" tick after a successful log. */
const WEIGHT_SAVED_FLASH_MS = 2000;

/** Range that means "all logs" — the morning context is never range-filtered. */
const ALL_TIME_RANGE = "0";

const DEFAULT_PROFILE: ProfileData = {
  weight_kg: 0,
  height_cm: 0,
  tdee: 0,
  calories_intake: 0,
  protein_target: 0,
  carbs_target: 0,
  fat_target: 0,
  water_target_glasses: 10,
};

/** One bodyweight entry: the stored date plus its short chart label. */
export interface BodyweightPoint {
  /** `bodyweight_logs.date` — "YYYY-MM-DD", used for today/last-logged checks. */
  rawDate: string;
  /** Short chart label, e.g. "Dec 12". */
  date: string;
  weight: number;
}

interface UseProfileReturn {
  profile: ProfileData;
  /** Chart series for `selectedRange`. */
  bodyweights: BodyweightPoint[];
  selectedRange: string;
  setSelectedRange: (range: string) => void;
  /** Profile row only — gates the page skeleton. */
  isLoadingProfile: boolean;
  /** Chart series only — gates the Bodyweight Trend body, never the page. */
  isLoadingBodyweights: boolean;
  /** All-time series behind the status strip — must not gate the page. */
  isLoadingMorning: boolean;
  /** Explicit daily weigh-in: writes `bodyweight_logs` for the given date. */
  logWeight: (weightKg: number, date: string) => Promise<boolean>;
  isSavingWeight: boolean;
  /** Transient (~2s) confirmation for the quick-log bar. */
  weightSaved: boolean;
  /** Saves profile fields without touching bodyweight history. */
  saveProfileFields: (patch: Partial<ProfileData>) => Promise<boolean>;
  isSavingFields: boolean;
  bmi: number;
  bmiLabel: BmiCategory | null;
  latestLog: BodyweightPoint | null;
  loggedToday: boolean;
  /** Latest minus previous weigh-in, 1 decimal; null with fewer than 2 logs. */
  weightDelta: number | null;
}

function normalizeProfile(data: ProfileData | null | undefined): ProfileData {
  if (!data) return DEFAULT_PROFILE;
  return {
    weight_kg: data.weight_kg,
    height_cm: data.height_cm,
    tdee: data.tdee,
    calories_intake: data.calories_intake,
    protein_target: data.protein_target,
    carbs_target: data.carbs_target,
    fat_target: data.fat_target,
    water_target_glasses: data.water_target_glasses,
  };
}

/** Bodyweight rows for one range, mapped for the chart (API order: date asc). */
async function fetchBodyweight(days: string): Promise<BodyweightPoint[]> {
  const res = await bodyweightApi.list(days);
  if (!res.success || !res.data) return [];
  return res.data.map(
    (r: BodyweightRecord): BodyweightPoint => ({
      rawDate: r.date,
      date: formatShortDate(r.date),
      weight: r.weight_kg,
    }),
  );
}

export function useProfile(): UseProfileReturn {
  const queryClient = useQueryClient();
  const [selectedRange, setSelectedRange] = useState("180");
  const [weightSaved, setWeightSaved] = useState(false);
  const savedTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // The flash is the only timer here: never let it fire after unmount.
  useEffect(
    () => () => {
      if (savedTimer.current) clearTimeout(savedTimer.current);
    },
    [],
  );

  const { data: profileData, isLoading: isLoadingProfile } = useQuery({
    queryKey: queryKeys.profile.all,
    queryFn: async () => {
      const res = await profileApi.get();
      if (res.success && res.data) return res.data;
      return null;
    },
  });

  const serverProfile = useMemo(() => normalizeProfile(profileData), [profileData]);

  // Chart series — follows the range selector.
  const { data: bodyweightsData, isLoading: isLoadingBodyweights } = useQuery({
    queryKey: queryKeys.bodyweight.list(selectedRange),
    queryFn: () => fetchBodyweight(selectedRange),
  });
  const bodyweights = bodyweightsData ?? [];

  // Morning context — deliberately range-independent: switching the chart to
  // 7 days must never turn the status strip into "No weigh-ins yet" for a log
  // that happened last month.
  const { data: allBodyweightsData, isLoading: isLoadingMorning } = useQuery({
    queryKey: queryKeys.bodyweight.list(ALL_TIME_RANGE),
    queryFn: () => fetchBodyweight(ALL_TIME_RANGE),
  });
  const allBodyweights = allBodyweightsData ?? [];

  const latestLog =
    allBodyweights.length > 0 ? allBodyweights[allBodyweights.length - 1] : null;
  const previousLog =
    allBodyweights.length > 1 ? allBodyweights[allBodyweights.length - 2] : null;
  const weightDelta =
    latestLog && previousLog
      ? Math.round((latestLog.weight - previousLog.weight) * 10) / 10
      : null;
  const today = getLocalDateStr();
  const loggedToday = allBodyweights.some((point) => point.rawDate === today);

  const cacheSavedProfile = useCallback(
    (saved: ProfileRow | undefined) => {
      if (!saved) return;
      queryClient.setQueryData<ProfileRow | null>(queryKeys.profile.all, saved);
    },
    [queryClient],
  );

  /**
   * Freshest profile to merge a partial update onto: the cache holds the last
   * server row, so a debounced water save can never resurrect a stale height
   * that another save already committed.
   */
  const latestProfile = useCallback((): ProfileData => {
    const cached = queryClient.getQueryData<ProfileRow | null>(queryKeys.profile.all);
    return cached ? normalizeProfile(cached) : serverProfile;
  }, [queryClient, serverProfile]);

  const { mutateAsync: runLogWeight, isPending: isSavingWeight } = useMutation({
    mutationFn: async (data: ProfileData & { bodyweight_date: string }) => {
      const res = await profileApi.update(data);
      if (!res.success) throw new Error(res.error ?? "Failed to log weight");
      return res.data;
    },
    // Transient UI only: observer callbacks are skipped once the page is gone,
    // so durable cache work lives in the action below instead.
    onSuccess: () => {
      setWeightSaved(true);
      if (savedTimer.current) clearTimeout(savedTimer.current);
      savedTimer.current = setTimeout(() => {
        savedTimer.current = null;
        setWeightSaved(false);
      }, WEIGHT_SAVED_FLASH_MS);
    },
  });

  const { mutateAsync: runSaveFields, isPending: isSavingFields } = useMutation({
    mutationFn: async (data: ProfileData) => {
      const res = await profileApi.update(data);
      if (!res.success) throw new Error(res.error ?? "Failed to save profile");
      return res.data;
    },
  });

  const logWeight = useCallback(
    async (weightKg: number, date: string): Promise<boolean> => {
      if (!(weightKg > 0)) return false;
      try {
        // No `bodyweight_date` fallback here: the bar always states the day it
        // is logging, even when the weight equals the stored profile weight.
        const saved = await runLogWeight({
          ...latestProfile(),
          weight_kg: weightKg,
          bodyweight_date: date,
        });
        // Written from the action, not `onSuccess`: a weigh-in flushed as the
        // page unmounts must still land in the cache for the next visit.
        cacheSavedProfile(saved);
        // The weigh-in is a new point for the chart and for the morning strip,
        // which are separate queries: invalidate the whole bodyweight domain.
        void queryClient.invalidateQueries({ queryKey: queryKeys.bodyweight.all });
        return true;
      } catch {
        return false;
      }
    },
    [cacheSavedProfile, latestProfile, queryClient, runLogWeight],
  );

  const saveProfileFields = useCallback(
    async (patch: Partial<ProfileData>): Promise<boolean> => {
      try {
        // Deliberately no `bodyweight_date`: editing height, targets or water
        // must never write a weigh-in for today.
        const saved = await runSaveFields({ ...latestProfile(), ...patch });
        // Durable even when the debounced save is flushed from an unmount.
        cacheSavedProfile(saved);
        return true;
      } catch {
        return false;
      }
    },
    [cacheSavedProfile, latestProfile, runSaveFields],
  );

  const { bmi, label: bmiLabel } = calculateBmi(
    serverProfile.weight_kg,
    serverProfile.height_cm,
  );

  return {
    profile: serverProfile,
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
  };
}
