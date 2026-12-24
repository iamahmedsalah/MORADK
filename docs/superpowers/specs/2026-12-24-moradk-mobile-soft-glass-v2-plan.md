# MORADK Mobile — V2 Live-Device Redline Audit & Icon-First UI Plan

**Date:** 2026-12-24  
**Status:** Proposed Plan — built directly from 6 live Expo Go Android screenshots vs. Liquid Glass Reference & HTML Mockup  
**Skills Applied:** `superpowers:brainstorming`, `unslop` (+ `rtl.md`), `ponytail`, `expo-ui`, `moradk-bilingual-ui-ux`

---

## 1. Live Screenshot Audit (`unslop` Redline Pass)

Testing on a real Android phone in Expo Go exposed **3 layout/rendering bugs** and **5 text-heavy UI gaps** compared to the approved mockup and Liquid Glass reference:

### A. Critical Rendering & Layout Bugs
1. **Cart Giant White Box (`purchase.tsx` + `commerce-ui.tsx` — Screenshot 4):**
   - **Symptom:** Opening `السلة` renders a ~700px empty white card with `تغيير العنوان` at top-left and pushes the store icon below the bottom dock.
   - **Root Cause:** `DetailRow` puts `styles.headerTitle` (`flex: 1`) inside `styles.spread` (`flexWrap: 'wrap'`). Under React Native Fabric (SDK 58), `flex: 1` inside a wrapping row expands along the cross/vertical axis.
   - **Fix:** Replace `flex: 1` inside `DetailRow` / wrapped rows with `flexShrink: 1` and `flexWrap: 'nowrap'` on single-line headers.
2. **Inner White Rectangle Artifact Inside Every Glass Card (`theme.tsx` — Screenshots 2, 3, 4, 6):**
   - **Symptom:** Every translucent card shows a grey outer border/padding rim with a sharp opaque white rectangle behind the inner children.
   - **Root Cause:** On Android, applying `elevation: 2` to a `View` with a semi-transparent `rgba(...)` background causes Android's hardware shadow outline to draw an inner shadow plate artifact.
   - **Fix:** Set `elevation: 0` on translucent surfaces on Android (relying on hairline borders + `BlurView` layering, per `soft-glass.md` §10: *"Use blur + layering instead of heavy shadows"*), and wrap card surfaces cleanly with `overflow: 'hidden'`.
3. **Buyer Floating Dock Missing `BlurTargetView`, `DockInset` & Safe Area (`application.tsx` + `screens.tsx`):**
   - **Symptom:** Content scrolls behind the dock without bottom clearance, and the dock sits too close to the Android gesture bar without blurring live buyer content underneath.
   - **Root Cause:** `application.tsx` rendered `<TabBar />` as a sibling without passing buyer screens as `children`, bypassing `BlurTargetView` and `DockInset`.
   - **Fix:** Wrap buyer tab content inside `<TabBar>...</TabBar>` (matching `supplier.tsx`) and offset `bottom` by `Math.max(insets.bottom, 10)`.

---

### B. Icon-First & Minimal-Copy Redesign Gaps (Matching Reference 1 & Mockup)

4. **Top Header & Search Bar Duplication (Screenshots 2, 3, 6):**
   - **Current Slop:** 5 stacked bars above the fold! `Mic` appears twice (top circular button + giant blue `"صوتي"` button inside search), `Filter` appears twice (`SlidersHorizontal` inside search + wide `"تصفية النتائج ▾"` button below), and `[المتجر]` stretches across a full separate row.
   - **V2 Fix (Exact Reference 1 Rhythm):**
     - **Row 1:** Store/User capsule pill on start (`store` icon + store name + `chevron-down`, tapping opens Account/Profile) + **3 circular icon-only glass buttons** on end (`search` toggles/focuses search on Home, `cart` with badge, `mic` opens Voice).
     - **Row 2:** Compact Address capsule (`map-pin` + address label + `chevron-down`) on start + **Live Cart Total / Balance Capsule** (gold/amber hairline ring + `banknote` icon + `0 ج.م` / live EGP total) + circular `history` (Orders) icon button on end.
     - **Search Bar:** Compact single glass capsule with **icon-only** filter (`SlidersHorizontal` + count dot) and **icon-only** clear (`X`) — **delete** the duplicate `"صوتي"` blue text pill inside search and **delete** the duplicate `"تصفية النتائج ▾"` button row!
5. **Home Visual Hierarchy (`WholesaleBanner` → Visual Tiles + Status Strip + Spotlight Card — Screenshot 2):**
   - **Current Slop:** `QuickActionsStrip` has 4 small icons, followed by a verbose 3-line blue text block (`عروض الجملة اليوم في المتجر — توصيل سريع · دفع نقداً...`).
   - **V2 Fix:**
     - **5 Soft-Tinted Squircle Tiles (`54×54`, `borderRadius: 18`):** `الأصناف`, `عروض`, `صوت`, `السلة`, `طلباتي` — 1 word each, expressive Lucide icons.
     - **Compact Live Status Capsule:** Green live dot + `توصيل سريع · نقداً` (2–3 words max) + circular arrow icon button.
     - **Centered Visual Spotlight Card:** Expressive `truck` / `offer` icon badge, 3-word title (`عروض الجملة اليوم`), single dark/primary capsule CTA button, and 3 minimal pagination dots.
6. **Product Cards (`CatalogTile` — Screenshot 2):**
   - **Current Slop:** Multi-line grey text `"عرض الموردين والعبوات"` + giant wide blue button `"+ تفاصيل المنتج"`.
   - **V2 Fix (Icon-First):** Compact horizontal glass card (`padding: 12`): square artwork (`60×60`) + bold title + 1-line brand/pack badge + bold EGP price (or compact `store` count badge when viewing offers) + **44×44 circular `+` icon button** (zero wordy CTA text!).
7. **Category Grid Icons & Arabic Line-Height (`DepartmentTiles` — Screenshot 3):**
   - **Current Slop:** Every category tile renders the same box icon, and `"مشروبات ساخنة"` clips on line 2.
   - **V2 Fix:** Add distinct Lucide icons (`coffee` for hot drinks, `droplets` for oils, `wheat` for rice/grains, `milk` for dairy, `sparkles` for cleaning, `candy`/`cookie` for snacks, `package` fallback) + fix Arabic line-height (`fontSize: 12, lineHeight: 20`, `paddingVertical: 14`) so 2-line Arabic labels never clip.
8. **Filters Inline Wall → Slide-Up Bottom Sheet (Screenshot 6) & Clean Orders Tab (Screenshot 5):**
   - **Current Slop:** Tapping filter dumps 20 buttons inline into the scroll view; `Orders` repeats the full Home brand/address header and puts a trailing period on `"لا توجد طلبات بعد."`.
   - **V2 Fix:**
     - Move all catalog filters into a **Slide-Up Bottom Sheet** (using `@expo/ui` universal `BottomSheet` if compatible with the current Expo Go SDK 58 runtime, or a crisp native-animated glass `Modal` bottom sheet) with icon chips and a single capsule `"عرض النتائج"` button.
     - Give `Orders` a clean single-row header (`الطلبات` + count badge pill), glass icon filter pills (`الكل`, `قيد التنفيذ`, `تم التوصيل`), and remove trailing periods from empty-state titles (`"لا توجد طلبات"` + circular/capsule browse icon button).

---

## 2. `@expo/ui` Evaluation (`expo-ui` + `ponytail`)

- **Option 1 — Pure Expo Go Safe Glass Sheet & Controls (Recommended for Zero Friction):** Keep existing Expo Go bundle working immediately without native module surprises by building a reusable 60-line `GlassBottomSheet` (`Modal` + native-driver spring slide + backdrop tap) for Filters, Address Picker, and Image Source Picker.
- **Option 2 — Install `@expo/ui` (`npx --yes @expo/agent-cli@latest install @expo/ui`):** Use universal `<Host><BottomSheet isPresented={...} onDismiss={...}>` (SwiftUI on iOS / Jetpack Compose on Android) for Filters & Sheets, and `<Switch>` in Security settings. *(Requires verifying `@expo/ui` ships inside the user's installed Expo Go Android client version).*

---

## 3. File-by-File Execution Plan (5 Focused Steps)

1. **Step 1 — Fix Android Glass Card Artifact, Cart Flex Bug & Safe-Area Dock:**
   - `apps/mobile/src/theme.tsx`: Fix Android `rgba` + `elevation` inner-white-box artifact; refine glass borders & card radii.
   - `apps/mobile/src/commerce-ui.tsx` & `apps/mobile/src/purchase.tsx`: Fix `DetailRow` `flex: 1` inside wrapped `spread` (eliminating the 700px empty white Cart box).
   - `apps/mobile/src/screens.tsx` & `apps/mobile/src/application.tsx`: Wrap Buyer tabs in `<TabBar>` for real `BlurTargetView` + `DockInset` + `useSafeAreaInsets().bottom`.
2. **Step 2 — Icon-First 2-Row Header & Deduplicated Search Bar:**
   - `apps/mobile/src/app-header.tsx`: Store/Account capsule (`أحمد • المتجر ▾`) + 3 circular icon buttons (`search`, `cart`, `mic`) on Row 1; compact Address pill + accent-bordered Cart Total EGP pill + circular `history` button on Row 2.
   - `apps/mobile/src/catalog-discovery.tsx`: Remove duplicate `"صوتي"` text button from `CatalogSearchBar` (keep crisp icon-only filter + clear), and remove the duplicate `"تصفية النتائج ▾"` row in `purchase.tsx`.
3. **Step 3 — Visual Home (5 Squircle Tiles, Live Status Bar, Spotlight Card & Distinct Category Icons):**
   - `apps/mobile/src/icons.tsx`: Add category Lucide icons (`coffee`, `droplets`, `wheat`, `milk`, `sparkles`).
   - `apps/mobile/src/catalog-discovery.tsx`: Upgrade `QuickActionsStrip` to 5 squircle visual tiles, replace verbose `WholesaleBanner` with `StatusStrip` + centered visual `SpotlightCard` with dots, map distinct icons per category with non-clipping Arabic `lineHeight: 20`, and replace `"عرض الموردين..."` + `"+ تفاصيل المنتج"` on `CatalogTile` with a circular `+` icon button.
4. **Step 4 — Filter Bottom Sheet & Clean Orders / Empty States:**
   - Extract the inline filter wall in `apps/mobile/src/purchase.tsx` into a clean slide-up `BottomSheet` (via `@expo/ui` or `GlassBottomSheet`).
   - Clean up `Orders` header (no duplicate Home brand/address bar), strip trailing periods in `messages.ts` / `screen-messages.ts` (`"لا توجد طلبات"`), and tighten spacing across Account/Cart.
5. **Step 5 — Verification:**
   - Run `oxfmt`, `oxlint`, `tsc --noEmit`, unit tests, and `pnpm graphify:update`, ready for instant reload in Expo Go!
