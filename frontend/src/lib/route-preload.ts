export const routeLoaders = {
  "/analytics": () => import("@/pages/AnalyticsPage.tsx"),
  "/profile": () => import("@/pages/ProfilePage.tsx"),
  "/history": () => import("@/pages/HistoryPage.tsx"),
  "/history/:date": () => import("@/pages/DailyWorkoutPage.tsx"),
  "/nutrition": () => import("@/pages/NutritionPage.tsx"),
  "/coach": () => import("@/pages/CoachPage.tsx"),
  "/workout/live": () => import("@/pages/LiveWorkoutPage.tsx"),
} as const;

export type PreloadablePath = keyof typeof routeLoaders;

const preloaded = new Set<PreloadablePath>();

export function preloadRoute(path: PreloadablePath) {
  if (preloaded.has(path)) return;
  preloaded.add(path);
  void routeLoaders[path]();
}
