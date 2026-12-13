# Profile page — 3 mobile-first redesign variants (Daedalus Canvas)

Design-only deliverable. No application source was changed in this task.

**Canvas document:** `daedalus://w/ws_DadqRpnwONLW3cEyDuNOsm/doc_Jh6twXyAmrIyEIO5E15gVu` (page 1, "Frictionless app screens")
Existing frames (`Profile` `aL6kKn`, `Mobile · Profile` `SA6LmP`) were left untouched. The new work sits on the same page in the free area at x ≈ 9340, below/right of the existing set.

## 1. Frames and coordinates

All three variants are 390 px wide and share the existing document tokens: `$bg #090B0F`, `$surface #0E1217`, `$surface-2 #171B22`, `$surface-3 #1D222C`, `$border #252930`, `$text #E1E5EB`, `$text-bright #EBF0F6`, `$text-soft #9CA3AF`, `$text-muted #6E7278`, `$text-dim #525866`, `$accent #00C77A`, `$accent-surface #0B221A`, `$accent-border #134E3A`, `$cyan`, `$amber`, `$amber-light`, `$radius-*`, `$font-body Inter`. Components reused: `Mobile / Bottom Tab Bar` `SPe2Aw`, `Mobile / KPI Tile` `ZYGdSW`. New component added: `Status Bar / iPhone` `2k392N`.

| Layer | ID | (x, y) | Size |
|---|---|---|---|
| Section label `Label / Profile redesigns` | `mBh8gC` | (9340, 0) | 1600 × 145 |
| **Variant A** `A · Weigh-In Hero + Trend First` | `RAbAXH` | (9340, 220) | 390 × 1633 |
| **Variant B** `B · Segmented Tabs` | `2NeHHc` | (9830, 220) | 390 × 1094 |
| **Variant C** `C · Quick-Log Bar + Bento` | `ja7USE` | (10320, 220) | 390 × 1215 |
| Caption A | `rqd3AC` | (9340, 1877) | 358 × 54 |
| Caption B | `m4JKiY` | (9830, 1338) | 358 × 54 |
| Caption C | `4oevXs` | (10320, 1459) | 358 × 54 |

Each frame also carries a small **`844 px`** fold tick placed to its right (at y = 834, outside the frame, so it never crosses content), marking where the first iPhone screen ends.

Structure shared by all three: `Status Bar / iPhone` (54 px, 9:41) → nav row (52 px) → a variant-specific body → `Mobile / Bottom Tab Bar` (76 px). Nothing sits under the status inset, no sticky blur layer covers the nav row, and the page title gets its own row instead of sharing space with "Back to Tracker".

Sample data used throughout: 68.8 kg, Sun Dec 13 2026, 180 cm, BMI 21.2 Normal, TDEE 2,400, target 2,000 kcal, −400 deficit, P 158 g / C 305 g / F 60 g, water 10 glasses / 2.50 L, trend 70.4 → 68.8 kg over 30 days.

### Variant A — `RAbAXH`, "Weigh-In Hero + Trend First"
- Above the fold: nav, `My Profile` + date subtitle, **Morning Weigh-In card** (38 px `68.8` field with inline emerald `Log` button, `Today · Dec 13` pill, `−0.2 kg vs yesterday` + `BMI 21.2 Normal` strip, "↩ Return saves instantly" hint), **Bodyweight Trend** card with 7D/30D/90D selector.
- Below the fold: `TARGETS & SETUP` divider, Nutrition Targets card with its own inline **Save targets** action (TDEE / daily target / deficit badge / macros / water), compact Body Info (height + BMI), Gyms, Push Notifications.
- Optimises for: one linear morning ritual — type, tap, glance at trend, leave. Single scroll, no hidden sections.

### Variant B — `2NeHHc`, "Segmented Tabs"
- Compact header (`‹` · `Profile` · gear) + 3-way segmented control, `Weigh-In` active in accent-surface.
- Active view above the fold: weight field + **±0.1 stepper** (plus/minus) + date selector + full-width **Save Weight** + delta line, then the **BMI / 7-day-average KPI tile pair** and the trend card.
- The `Targets` and `Setup` segments are previewed in a "One tap away · stays out of view" card (`2,000 kcal · deficit −400 · P/C/F`, `Height 180 cm · 2 gyms · notifications on`) with the note that switching segments never clears a typed weight.
- Optimises for: strict separation of daily vs monthly work; the morning flow is the only thing on screen, at the cost of one extra tap for anything else.

### Variant C — `ja7USE`, "Quick-Log Bar + Bento"
- Header row (back · `Profile` / timestamp · gear) then a **pinned-feel quick-log bar**: single row of `68.8 kg` field + `Today` chip + 52 px emerald check button, with a bottom hairline so it reads as chrome rather than a card.
- `Logged today 6:41 AM` + `−0.2 kg vs yesterday` strip, then a 2-column **bento**: BMI & Height, Calorie Target & deficit, a **macro donut** (2,392 kcal split 26 / 51 / 23 % with protein/carbs/fat legend) and Water target (10 glasses / 2.50 L), then trend, Gyms, Push Notifications.
- Optimises for: repeat speed and at-a-glance state — weight is one tap away at the top, and every target is a tile you tap to edit instead of a form you scroll through.

## 2. Comparison

| | A · Hero | B · Segmented | C · Quick-log + Bento |
|---|---|---|---|
| Taps to log a weigh-in from open | 2 (focus field → Log) | 2 (focus → Save Weight) | 2 (focus → check) |
| Field prominence | Very high (38 px, own card) | High (34 px) | High (26 px, compact bar) |
| Above the fold | weigh-in + trend | weigh-in + KPI pair + trend | bar + all targets + trend |
| Complete edit surface above fold | No | No | Yes (tiles) |
| Cognitive load | Lowest | Low, but two hidden states | Medium — dense, needs tap-to-edit affordance |
| Discoverability of targets/setup | High (visible cards) | Medium (segments) | High (visible tiles) |
| Best for | the single-purpose morning user | users who rarely touch targets | power users who read numbers daily |
| Risk | long scroll; save button lives in a distant card | two states hide settings from new users | density; bars need a clear edit affordance |

Recommendation: **A** as the shipping default (it fixes the weigh-in-inline problem without hiding any capability), taking C's quick-log bar only if the page is opened mainly from a homescreen shortcut, and B only if users report the settings cards as noise.

## 3. iPhone top-area blur / safe-area clipping — root cause and fix

Root cause, from `frontend/index.html`, `frontend/src/index.css`, `Header.tsx`, `ProfilePage.tsx`:

1. `viewport-fit=cover` + `apple-mobile-web-app-status-bar-style=black-translucent` puts the web view **under** the iOS status bar. The header is `position: sticky; top: 0`, so its blurred, 85 %-opaque background (`backdrop-blur-xl bg-[var(--background)]/85`) is painted from y = 0 — behind the status bar and notch, not below it.
2. `.header-safe` uses `padding-top: max(0.75rem, env(safe-area-inset-top, 0px))`. On iOS the inset wins, so the *content* moves down but the blur/background still covers the status-bar band. iOS adds its own scroll-edge translucency on top → two translucent bands over the logo (`Frictionless / AI TRACKER`), which is the smeared strip in the screenshots.
3. `backdrop-filter` on a sticky element means anything that scrolls under it (including the first row of the page) is blurred and dimmed instead of hidden. `ProfilePage`'s header is only `pt-2` and holds `← Back to Tracker` plus `<h1>My Profile</h1>`, so that first row lives inside the blurred band and reads as clipped/cut-off. There is no opaque cap and no `scroll-margin-top` on the title.

Recommended fix:

```css
/* index.css */
.header-safe {
  /* add the inset, don't just use the larger of the two */
  padding-top: calc(env(safe-area-inset-top, 0px) + 0.75rem);
  background: var(--background);   /* opaque: drop /85 */
  /* drop backdrop-blur-xl on the fixed bar */
  border-bottom: 1px solid var(--border);
}
/* opaque cap so iOS never shows a second translucent band */
:root::before {
  content: "";
  position: fixed; inset: 0 0 auto 0; z-index: 60;
  height: env(safe-area-inset-top, 0px);
  background: var(--background);
}
html { background: var(--background); overscroll-behavior-y: none; }
.page-title { scroll-margin-top: calc(env(safe-area-inset-top, 0px) + 4rem); }
```

and in `index.html`, if an opaque cap is not acceptable: `<meta name="apple-mobile-web-app-status-bar-style" content="black">` (iOS then reserves the status bar and the web view starts below it — the overlap disappears entirely).

In the page itself, put the back affordance in the nav row as a 44 px control instead of an inline `← Back to Tracker` text link above the `h1`, and give the in-page header real top padding (`pt-6`) below the nav. Variant A/B/C all demonstrate this hierarchy: status inset → 52 px nav row → title row → content.
