# PWA Rest Timers, Lock-Screen Notifications, and In-App Live Workout Tracking

## At a glance (as of 2026-12-25)

**Question.** Can a PWA today track set-by-set workouts with a live ticking lock-screen rest countdown and exact "next set" notifications like native apps (e.g., Strong / Hevy) — and what is the highest-leverage architecture to ship an in-app live workout tracker inside `workout_tracker`?

**Status.** Active — primary-source platform assessment and codebase audit are complete (`E1`–`E4`); implementation plan drafted for V1. Real-device iOS/Android PWA validation and optional V2 Web Push latency benchmarks remain pending.

**Results worth keeping.**
- **No native-style lock-screen countdown widget for PWAs:** Apple Live Activities (`ActivityKit` / `WidgetKit`) and Android 16 Live Updates (`POST_PROMOTED_NOTIFICATIONS`) are native-only APIs with no Web/PWA equivalent (`E1`).
- **No offline local scheduled notifications:** WICG Notification Triggers (`TimestampTrigger` / `showTrigger`) was discontinued by Chromium and never shipped in Chrome, Safari, or Firefox (`E1`).
- **Accurate foreground rest timer works well in PWAs:** Anchoring the countdown to an absolute timestamp (`restEndsAt = Date.now() + ms`) avoids background `setInterval` drift; **Screen Wake Lock API** reached Baseline Newly Available in March 2025 with iOS 18.4 fixing standalone Home Screen PWA support (WebKit Bug #254545) (`E2`).
- **Avoid the silent `<audio>` loop hack for gym apps:** It conflicts with or pauses Spotify / Apple Music and is still clamped by iOS background power management; use short on-demand Web Audio chimes (foreground only) + `navigator.vibrate()` on Android (unsupported on iOS Safari) (`E2`).
- **Server-scheduled Web Push is best-effort only:** Works on iOS 16.4+ Home Screen PWAs (and iOS 18.4+ Declarative Web Push) and Android Chrome, and this repo already has `web-push` + VAPID + `push_subscriptions` wired — but delivers only a static banner with network/Doze jitter, poorly suited to very short rests (e.g., 15s) (`E3`).
- **High existing codebase leverage:** `coach_plan` (`Push`/`Pull`/`Legs`/`Upper Flex`), Coach Chat `SessionPrescriptionCard`, `POST /api/confirm` (with ADR 0027 canonical exercise anchoring), `GET /api/exercises`, `WeightInput` (`kg ↔ lb`), and `BottomSheet` allow shipping the V1 live workout tracker with zero database schema migrations (`E4`).

## The story

The user wants the Strong/Hevy gym workflow inside Frictionless: load or add exercises into a workout, start training, tick sets completed, and (optionally) run a rest countdown with a "time for next set" alert. The immediate product question was whether a PWA can now match native Lock-Screen timers and local notifications (`E1`–`E3`), followed by designing a practical V1 centered on the in-app live workout tracker (`E4`).

Our primary-source audit confirmed a clean boundary: PWAs cannot render live ticking Lock-Screen widgets or fire offline local scheduled notifications, and hacky silent-audio workarounds degrade real gym usage (music interruption). By contrast, a **local-persisted in-app live workout tracker** paired with a **timestamp-anchored foreground rest timer** (Screen Wake Lock + Web Audio chime + `±15s` / `Skip`) satisfies the gym use case reliably, works offline, and plugs directly into `workout_tracker`'s existing Coach Plan and `POST /api/confirm` pipeline.

## Timeline

| id | day | what was tried | outcome |
|---|---|---|---|
| E1 | 2026-12-25 | Primary-source check of iOS Live Activities, Android 16 Live Updates, and WICG Notification Triggers for PWAs | Confirmed: none are available to web apps / PWAs |
| E2 | 2026-12-25 | Primary-source check of foreground timer accuracy, Screen Wake Lock (iOS 18.4), Web Audio suspension, and `navigator.vibrate()` | Confirmed: timestamp-anchored timer + Wake Lock + foreground Web Audio chime work; `vibrate()` is Android-only; avoid silent-audio background hacks |
| E3 | 2026-12-25 | Primary-source check of Web Push & iOS 18.4 Declarative Web Push + audit of repo push stack | Deferred to optional V2: static banners only, online-only, jittery for short (15s) rests |
| E4 | 2026-12-25 | Codebase audit of `coach_plan`, `SessionPrescriptionCard`, `POST /api/confirm`, `workouts` repo, and UI primitives | Accepted: zero-migration V1 architecture with 1 read-only history endpoint (`GET /api/workouts/latest-by-exercise`) |

## 1. Problem and setting

- **Product context (`PRODUCT.md`, `DESIGN.md`):** Frictionless is a dark-only, single-user gym companion ("The Instrument"). Standing in a gym under low ambient light with sweaty hands, every tap target must be `≥44×44px`, numeric data uses `tabular-nums`, and logging must stay fast and resilient to weak gym Wi-Fi or phone sleep.
- **Current workflow:** Users either type free-text workout logs (parsed by Gemini/DeepSeek → `ReviewModal` → `POST /api/confirm`) or ask AI Coach for a `Push`/`Pull`/`Legs` plan or `Upper Flex` prescription. There is currently no interactive mid-workout set checklist.
- **Target workflow:** Start a workout (from a saved Coach Plan, a Coach Chat prescription, or blank), add/reorder/edit exercises and sets in real time, tick `✓` on each completed set, get a lightweight foreground rest timer (auto-started on `✓`, adjustable), and save the completed session into the existing `sessions` + `workouts` tables so Analytics, History, Heatmap, and Coach feedback stay unified.

## 2. Related work notes

- **Native gym loggers (Strong, Hevy, Liftin'):** Combine a set-by-set checklist (`Set | Prev | Load | Reps | RPE | ✓`) with OS-level Live Activities (`ActivityKit`) and local `UNUserNotificationCenter` / `AlarmManager` alarms.
- **Existing repo infrastructure:**
  - Saved routines: `coach_plan` table (`backend/src/schema.ts`), rendered in `frontend/src/features/coach/components/PlanView.tsx`.
  - One-off prescriptions: `SessionPrescriptionCard` (`frontend/src/features/coach/components/ChatParts.tsx`), currently displaying a static `"Use Today"` badge.
  - Unified session persistence: `POST /api/confirm` (`backend/src/routes/workouts.routes.ts` → `backend/src/services/workout.service.ts` → `backend/src/repositories/workout.repository.ts`), which writes 1 `sessions` row + `N` `workouts` rows, attaches `gym_id` / `session_type` / recovery flags, and resolves canonical exercise anchors (ADR 0027).
  - Existing push notifications: `push_subscriptions` table + `web-push` VAPID setup in `backend/src/routes/notifications.ts`, `backend/src/routes/cron.ts`, `frontend/src/service-worker.ts`, and `frontend/src/components/PushNotificationToggle.tsx`.

## 3. Method (current state)

V1 implements an **offline-resilient, local-persisted in-app live workout tracker** with a **lightweight foreground rest timer**:

1. **Active session state (`localStorage`):** `ActiveWorkoutProvider` stores the active workout (`id`, `title`, `source`, `startedAt`, `exercises[]`, `restTimer`, `defaultRestSeconds`) synchronously in `localStorage` so ticking a set is 0ms instant and survives reloads, tab switching, phone lock, and basement gym signal loss.
2. **Entry points:** Start from Home (`StartWorkoutSheet`), Coach Plan cards (`Push`/`Pull`/`Legs`/`Upper Flex`), or Coach Chat `SessionPrescriptionCard` (`Use Today`), plus a persistent mini-bar above the mobile tab bar when navigating away mid-workout.
3. **Previous-set context & muscle groups:** A lightweight read-only endpoint `GET /api/workouts/latest-by-exercise` returns each previously logged exercise's most recent session sets and `muscle_group` (no schema migration required).
4. **Foreground rest timer:** Anchored to `restEndsAt = Date.now() + seconds * 1000` (recalculated on tick and `visibilitychange`), with `-15s` / `+15s` / `Skip`, preset durations (`15s`, `60s`, `90s`, `120s`, `180s`, `Off`), optional Screen Wake Lock (`navigator.wakeLock`), on-demand Web Audio chime (never a silent audio loop), Android `navigator.vibrate()`, and an emerald `DropToast` on completion.
5. **Save on Finish:** `FinishWorkoutSheet` collects `gym_id`, `session_type`, recovery checkboxes, and session notes, then posts all completed sets to existing `POST /api/confirm`, invalidates React Query caches, clears `localStorage`, and surfaces the existing `"Get coach feedback"` prompt on Home.

## 4. Experiment log

### 2026-12-25

**E1. Assess iOS & Android PWA lock-screen timer and Live Activity APIs.**

- **Question:** Can an installed PWA on iOS or Android render a live ticking Lock-Screen countdown or fire an offline local notification after `N` seconds?
- **Sources (accessed 2026-12-25):**
  - Apple Developer Documentation — ActivityKit / Live Activities (`developer.apple.com/documentation/activitykit`): Live Activities and Dynamic Island require native SwiftUI + `ActivityKit` + `WidgetKit` app extensions inside a compiled native app binary.
  - Android Developers — Live Updates in Android 16 (`developer.android.com`, `POST_PROMOTED_NOTIFICATIONS` / `EXTRA_REQUEST_PROMOTED_ONGOING`): promoted ongoing notifications require native `NotificationCompat` flags and manifest permission; Chrome WebAPKs map Web Notifications to standard channels and do not expose promoted Live Updates to web JS.
  - Chrome Developers / Chromium Status — WICG Notification Triggers API (`TimestampTrigger` / `showTrigger`): officially discontinued after origin trials (Chrome 80–86) because stale scheduled notifications could not be reliably pruned across platforms without background execution; never shipped in Chrome, Safari, or Firefox.
- **Interpretation:** Neither iOS nor Android PWAs can natively match Strong/Hevy's Lock-Screen ticking timer or local offline alarm. Delivering a true Dynamic Island / Lock-Screen Live Activity would require a native shell (e.g., Swift/Capacitor/TWA wrapper), which is out of scope for a pure PWA.
- **Outcome:** Confirmed platform hard boundary; do not design V1 around lock-screen live countdowns or local scheduled notifications.
- **Next:** Evaluate what *does* work reliably for foreground timers, Wake Lock, audio, and haptics (`E2`).

**E2. Assess foreground timer accuracy, Screen Wake Lock, Web Audio, haptics, and gym-music conflicts.**

- **Question:** How accurate and ergonomic can an in-app PWA rest timer be on iOS Safari and Android Chrome during a gym session?
- **Sources (accessed 2026-12-25):**
  - MDN Web Docs — Screen Wake Lock API (`developer.mozilla.org/en-US/docs/Web/API/Screen_Wake_Lock_API`): `navigator.wakeLock.request("screen")` prevents display dimming/sleep in secure contexts; locks automatically release when the document becomes hidden and must be re-acquired on `visibilitychange`.
  - Can I Use / Baseline / WebKit — Screen Wake Lock on iOS PWAs: achieved Baseline Newly Available in March 2025 when **iOS 18.4** fixed WebKit Bug #254545 for standalone Home Screen web apps (standard Safari tabs had support since iOS 16.4).
  - MDN Web Docs — Web Audio API & `AudioContext.state`: iOS Safari transitions `AudioContext` to `"interrupted"` or `"suspended"` when backgrounded/locked and suspends JS timers (`setInterval`/`setTimeout`); resuming requires `audioCtx.resume()` on user interaction / return.
  - MDN Web Docs — Vibration API (`developer.mozilla.org/en-US/docs/Web/API/Navigator/vibrate`): supported on Android Chrome (with sticky user activation); **not implemented / unsupported on iOS Safari and all iOS WebKit browsers**.
- **Interpretation & gym-specific caveat:**
  - Never count down by decrementing a React counter inside `setInterval`. Always compute `remainingMs = Math.max(0, restEndsAt - Date.now())` and force a recalculation on `visibilitychange`. If the user switches to Spotify or locks their screen and returns 12s later, the countdown snaps immediately to the true remaining second.
  - Avoid the "silent `<audio>` loop + `MediaSession`" background keep-alive hack: in a gym, users listen to music/podcasts, and a looping audio element hijacks the audio session or pauses playback while still remaining subject to iOS suspension.
  - A short Web Audio oscillator chime unlocked during the user's `✓` set tap works cleanly in the foreground without disrupting background music apps on most setups (and includes a 1-tap mute toggle).
- **Outcome:** Accepted for V1 foreground rest timer design.
- **Next:** Evaluate whether existing Web Push infrastructure is worthwhile for V1 background rest alerts (`E3`).

**E3. Assess Web Push (including iOS 18.4 Declarative Web Push) for short rest timers.**

- **Question:** Could our existing `web-push` backend send a reliable "Rest over — next set!" push notification after 15–180s when the phone is locked?
- **Sources (accessed 2026-12-25):**
  - WebKit Blog — *"Web Push for Web Apps on iOS and iPadOS"* (iOS 16.4+, Home Screen PWAs only, APNs delivery, appears on Lock Screen / Notification Center / Apple Watch, respects Focus modes).
  - WebKit Blog — *"Meet Declarative Web Push"* (`webkit.org/blog/16535/meet-declarative-web-push/`, Safari/iOS 18.4, March 2025): allows OS-rendered push notifications via standardized JSON (`"web_push": 8030`) without waking a Service Worker or risking the 30s SW execution timeout penalty.
  - Repo inspection (`backend/src/routes/notifications.ts`, `backend/src/routes/cron.ts`, `backend/src/schema.ts`, `frontend/src/service-worker.ts`, `frontend/src/components/PushNotificationToggle.tsx`): VAPID keys, `push_subscriptions`, and `web-push` delivery already exist, though `push_subscriptions` is not yet scoped by `user_id` and there is no delayed job queue for per-set timers.
- **Interpretation & limitations:**
  - Server-scheduled Web Push only produces a **static notification banner** (never a ticking timer), requires active internet connectivity (fragile in basement gyms), and routes through APNs/FCM + OS power management (Android Doze), adding unpredictable latency (commonly 1–5s, occasionally much longer).
  - For a 15-second rest, 3–5s of delivery jitter is 20–33% error; cancelling/rescheduling when the user taps `Skip` or `+15s` also adds backend state complexity (`user_id` scoping on `push_subscriptions` + scheduled timer cancellation).
- **Outcome:** Deferred from V1 per user priority ("noti + time is not important; in-app workout tracker is required"). Revisit as an opt-in V2 experiment for longer rests (60–180s) if wanted.
- **Next:** Audit existing `workout_tracker` modules to design the cleanest V1 live workout tracker (`E4`).

**E4. Audit `workout_tracker` leverage points for the V1 in-app live workout tracker.**

- **Question:** Which existing backend routes, database tables, and frontend primitives can we reuse so V1 ships cleanly without fragmenting workout history or duplicating schemas?
- **Codebase evidence (commit `e022f35`, inspected 2026-12-25):**
  - `backend/src/schema.ts` (`coachPlan`, `sessions`, `workouts`, `gyms`): `coach_plan` already holds per-user `Push`/`Pull`/`Legs` targets; `sessions` + `workouts` already represent completed sessions.
  - `backend/src/routes/workouts.routes.ts` (`POST /api/confirm`): accepts `{ raw_text, created_at, items[], activity }` where each item requires `muscle_group: string`, `variant_details: string`, `notes_thai: string`, `notes_english: string`, `tags: string[]`, and triggers ADR 0027 canonical exercise anchoring in `backend/src/services/workout.service.ts`.
  - `backend/src/repositories/workout.repository.ts`: `getRecent` defaults to `limit = 20`, which is too shallow to guarantee "Previous" set history for an exercise last performed 7–14 days ago. Adding a single read-only query `getLatestByExercise(userId)` exposes each logged exercise's latest session sets + `muscle_group` + `is_bodyweight`/`is_assisted` with zero DB schema migrations.
  - `frontend/src/features/coach/components/PlanView.tsx` & `ChatParts.tsx`: `PlanView` builds `Push`/`Pull`/`Legs` + `Upper Flex` cards; `SessionPrescriptionCard` already renders a static `"Use Today"` badge that can become an active launcher.
  - `frontend/src/components/BottomSheet.tsx`, `WeightInput.tsx`, `DropToast.tsx`, `hooks/useMobileKeyboardOpen.ts`, `lib/weight-unit.ts`: all mobile-first gym UX primitives (`≥44px` coarse touch targets, safe-area offsets, `kg ↔ lb` math, keyboard-aware bottom chrome hiding) already exist.
- **Outcome:** Accepted — V1 needs zero DB schema migrations, only 1 read-only backend endpoint (`GET /api/workouts/latest-by-exercise`), and a modular `frontend/src/features/live-workout/` feature wired into Home, Coach Plan, Coach Chat, and Layout.
- **Next:** Get user review and approval on the Implementation Plan artifact, then build and test V1.

## 5. Findings and limitations

- **Verified limitations:**
  - Pure PWAs cannot display native iOS Dynamic Island / Lock-Screen Live Activities or Android 16 Live Updates.
  - Pure PWAs cannot schedule offline local notifications (`Notification Triggers` is dead).
  - `navigator.vibrate()` does not work on iOS Safari.
  - `AudioContext` suspends when iOS Safari is backgrounded; foreground chimes only.
  - `Screen Wake Lock` requires iOS 18.4+ for standalone Home Screen PWAs (older iOS PWAs gracefully degrade without Wake Lock).
- **Unverified / pending measurements:**
  - Real-device iOS 18.4+ Home Screen PWA test confirming Wake Lock re-acquisition after app-switching and Web Audio chime behavior alongside Spotify/Apple Music.
  - Real-device APNs/FCM delivery latency distribution for short timers (only needed if V2 adds optional server-scheduled Web Push).

## 6. Next experiments

1. **V1 real-device gym smoke test:** After implementing V1, verify on iPhone Home Screen PWA and Android Chrome: (a) localStorage persistence across force-reload and airplane mode, (b) `visibilitychange` rest-timer catch-up accuracy after 30s backgrounded, (c) Wake Lock active during rest, and (d) Spotify/Apple Music uninterrupted when chime triggers.
2. **Optional V2 Web Push latency benchmark:** Only if background lock-screen rest banners are later requested — add `user_id` to `push_subscriptions`, send 20 timed pushes (15s, 60s, 90s) to iOS Declarative Web Push + Android FCM while locked, and measure median / p95 arrival jitter before deciding whether to ship.

## 7. Reproducibility

- **Repository revision:** `e022f35` (`patrawi/workout_tracker`, local workspace `$REPO`).
- **Source access date:** `2026-12-25`.
- **Primary references checked:**
  - Apple ActivityKit / Live Activities documentation (`developer.apple.com`)
  - WebKit Blog: *"Web Push for Web Apps on iOS and iPadOS"* (iOS 16.4) & *"Meet Declarative Web Push"* (`webkit.org/blog/16535/meet-declarative-web-push/`, Safari 18.4)
  - MDN Web Docs: Screen Wake Lock API, Web Audio API (`AudioContext.state`), Vibration API (`Navigator.vibrate`)
  - Chrome Developers / Chromium status: Notification Triggers API (`TimestampTrigger` / `showTrigger`, discontinued)
  - Android Developers: Android 16 Live Updates (`POST_PROMOTED_NOTIFICATIONS`)
- **Codebase files audited:**
  - `PRODUCT.md`, `DESIGN.md`
  - `backend/src/schema.ts`, `backend/src/app.ts`, `backend/src/constants.ts`, `backend/src/lib/defaults.ts`
  - `backend/src/routes/workouts.routes.ts`, `backend/src/routes/analytics.routes.ts`, `backend/src/routes/notifications.ts`, `backend/src/routes/cron.ts`
  - `backend/src/services/workout.service.ts`, `backend/src/repositories/workout.repository.ts`
  - `frontend/src/App.tsx`, `frontend/src/main.tsx`, `frontend/src/index.css`, `frontend/src/service-worker.ts`
  - `frontend/src/components/Layout.tsx`, `Header.tsx`, `BottomSheet.tsx`, `WeightInput.tsx`, `ReviewModal.tsx`, `DropToast.tsx`, `PushNotificationToggle.tsx`
  - `frontend/src/features/coach/components/PlanView.tsx`, `ChatParts.tsx`, `frontend/src/hooks/useMobileKeyboardOpen.ts`

## Figure index

| id | file | shows |
|---|---|---|
| — | — | No figures produced yet (reading and codebase audit phase). |
