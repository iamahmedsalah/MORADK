# MORADK Mobile — Soft Glass UI/UX Redesign & Media Upload Spec

**Date:** 2026-12-24  
**Status:** Draft — awaiting approval before implementation plan (`superpowers:writing-plans`)  
**Target App:** `apps/mobile` (MORADK Expo Buyer & Supplier App)  
**References:** [MORADK Mobile Design](../../design/moradk-mobile.md), [Soft Glass Reference](../../design/soft-glass.md), plus user-supplied B2B wholesale, dense category grid, supplier card, and order tracking references.

---

## 1. Intent & Why

MORADK's mobile buyer and supplier flows already have a working Soft Glass seed (`Glass` + `Backdrop` in `apps/mobile/src/theme.tsx`) and real backend contracts for catalog search, recommendations, voice search, cart/checkout quotes, supplier comparison, and orders. However, the current screens feel sparse and vertically wasteful:

- Only the header and tab bar use real blur; cards, search bars, chips, and steppers sit as flat solid boxes.
- Each cart line stacks a wide stepper plus 3 separate buttons (`Save`, `Reset`, `Remove`), wasting ~40% of vertical screen space.
- Voice search shows a static waveform array and exposes provider/mode controls prominently above the fold.
- Discovery stacks recommendation cards vertically instead of using a scannable **3-column visual category grid** and **horizontal recommendation shelves**.
- Product and document image upload does not exist yet in `apps/mobile` or `apps/api`.

This redesign upgrades the entire mobile experience into a cohesive, production-ready **Soft Glass** wholesale commerce app that combines the high information density and scannability of Egyptian B2B wholesale references (3-column category tiles, structured supplier cards, crisp order tracking rows) with MORADK's calm translucent blue-and-mint visual identity.

---

## 2. Design Direction (`unslop`)

- **Product:** A bilingual (Arabic RTL / English LTR) B2B wholesale ordering app for Egyptian retailers and distributors to discover stock, order by voice or catalog, compare suppliers, and track deliveries.
- **Character:** Crisp, translucent, space-smart, trustworthy.
- **World:** Frosted glass over cool daylight paper and mint-tinted warehouse ledger surfaces.
- **Moments:**
  1. The **3-column visual category grid & real product photography** floating cleanly over soft frosted cards.
  2. The **live voice search waveform & glass mic core** that reacts to speech in real time.
- **Signature:** Hairline-bordered Soft Glass surfaces (`0.08` border opacity) with a consistent floating glass pill for active totals/actions (Header cart total pill + Sticky Checkout Bar).

---

## 3. Goals, Non-Goals & Anti-Goals

### Goals
- Unify all buyer and supplier screens on a 3-tier Soft Glass surface hierarchy (`background` → `glassSurface` → `glassElevated`) with automatic solid fallback for iOS Reduce Transparency and Android < 12.
- Maximize usable screen space: compact single-row cart counters, 3-column visual category grid, horizontal recommendation shelves, and clean filter/sort bottom sheets.
- Upgrade Voice Search with live animated waveform bars and a clutter-free primary recording focus.
- Add a clean, reusable **Image Upload** flow (`ImageUploadSheet` + `MediaGrid`) for product images and business/warehouse documents.
- Deliver purposeful, 60fps-safe motion (180–260ms) honoring `Reduce Motion` and RTL/LTR direction.
- Preserve 100% of existing API contracts, quote safety, Arabic/English localization, and Cairo typography.

### Non-Goals
- Rewriting backend pricing, quote expiration, or supplier allocation business logic.
- Replicating any competitor's brand colors, logos, or untranslated English status badges (e.g. raw `OrderPlaced` strings).
- Adding heavy 3D shaders or unnecessary animation libraries unless explicitly chosen.

### Anti-Goals (What would make this fail)
- Low-contrast text over overly transparent blur layers (must maintain ≥ 4.5:1 body contrast).
- AI-slop neon glows, rainbow gradients, emoji icons, or looping animations on static elements.
- Touch targets smaller than 44pt (iOS) / 48dp (Android) or clipped Arabic text at large system font sizes.

---

## 4. Approaches Considered

| Approach | Summary | Tradeoffs | Status |
| :--- | :--- | :--- | :--- |
| **A — Soft Glass Native (`expo-blur` + RN `Animated` + `expo-image-picker`)** | Extends existing `theme.tsx` (`Glass`) and `motion.tsx` (native-driver `Animated`) with zero Reanimated overhead. Adds `expo-image-picker` for organized image upload. | Fastest to ship, lowest native maintenance, reliable 60fps on mid-range Android, minimal diff (`ponytail`). No physics swipe-to-delete gestures. | **Recommended (Proposed Call)** |
| **B — Full Fluid (`react-native-reanimated` + `gesture-handler` + `expo-haptics`)** | Same Soft Glass visual system plus UI-thread swipe-to-remove on cart lines, rolling counter digits, and draggable glass bottom sheets. | Richest tactile feel, but requires native dev-client rebuilds, larger bundle, and extra RTL gesture testing. | Alternative |

---

## 5. Visual System & Soft Glass Tokens (`apps/mobile/src/theme.tsx`)

### 5.1 Surface Layers & Borders
- **Light Mode:**
  - `background`: `#F2F4F7` with subtle ambient `blueLayer` (`#D9E9FC`) & `mintLayer` (`#D9F2E8`) backdrop.
  - `glassSurface`: `rgba(255, 255, 255, 0.72)` + `BlurView` (`intensity={28}` on cards, `36` on floating chrome).
  - `glassElevated`: `rgba(255, 255, 255, 0.88)` for sticky checkout bar, active search bar, and bottom sheets.
  - `border`: `rgba(15, 23, 42, 0.08)` hairline; `divider`: `rgba(15, 23, 42, 0.06)`.
- **Dark Mode:**
  - `background`: `#0A0E14`
  - `glassSurface`: `rgba(17, 24, 39, 0.64)`
  - `glassElevated`: `rgba(17, 24, 39, 0.84)`
  - `border`: `rgba(255, 255, 255, 0.08)`; `divider`: `rgba(255, 255, 255, 0.05)`.
- **Solid Fallback:** Automatically uses opaque `solid` surfaces when `Reduce Transparency` is enabled on iOS or Android API < 31.

### 5.2 Typography & Spacing
- **Font:** `Cairo_400Regular` and `Cairo_700Bold` (zero letter-spacing on Arabic, `tabular-nums` for all prices, counts, and order numbers).
- **Scale:** Caption `12–13`, Body `15–16`, Section Title `18–20`, Screen Title `22–24`, Price Hero `24–26`.
- **Spacing Grid:** Strict `4 / 8 / 12 / 16 / 20 / 24 / 32` scale.
- **Radii (Nested):** Outer cards `20`, floating bars `22–24`, inner controls/inputs `12–14`, chips/pills `999`.

### 5.3 Icon-First & Minimal Copy Policy (Strict)
- **Zero Emojis:** Never render Unicode emojis anywhere in the interface (tabs, badges, buttons, headers, upload sheets, or empty states).
- **Unified Icon Library:** Extend the existing `AppIcon` wrapper in `apps/mobile/src/icons.tsx` using individual imports from `lucide-react-native/icons/*` (e.g., `sliders-horizontal`, `camera`, `image-plus`, `layout-grid`, `history`, `badge-percent`, `boxes`, `bell`, `ellipsis`, `square`), keeping consistent `1.75–1.9` stroke width and automatic RTL mirroring on directional icons.
- **Minimal Copy ("أقل كلام"):** Replace verbose sentences with crisp 1–2 word labels, icon-only circular actions (with full `accessibilityLabel`), and clean numeric pills (`tabular-nums`).

### 5.4 Floating Capsule Glass Dock (`apps/mobile/src/screens.tsx` + `theme.tsx`)
- **Shape:** Ultra-rounded floating capsule (`borderRadius: 999` / `32`, `marginHorizontal: 14`, `marginBottom: 12`) with translucent `BlurView` (`intensity={40}`) and hairline border (`rgba(255,255,255,0.45)` in light / `rgba(255,255,255,0.12)` in dark).
- **Active Tab Bubble:** The active tab sits inside a soft elevated rounded pill (`borderRadius: 999`, subtle glass highlight + hairline border) with a crisp Lucide icon and single-word label (`الرئيسية`, `الأصناف`, `صوت`, `السلة`, `الطلبات`).

---

## 6. Screen-by-Screen Blueprint

### 6.1 Home, Search & Recommendations (`catalog-discovery.tsx`, `purchase.tsx`, `app-header.tsx`)
- **Icon-First 2-Row Glass Top Bar (Inspired by the supplied Liquid Glass reference):**
  - **Row 1:** Store/Account frosted pill (`store` icon + store name + `expand` chevron) on start; 3 circular glass icon buttons (`search`, `cart` with live count dot, `mic` voice search) on end.
  - **Row 2:** Compact Delivery Address pill (`map` + `مدينة نصر` + `expand`) on start; **Live Cart/Balance Pill** (accent-bordered glass capsule showing `3,060 ج` with `receipt`/`cash` icon) + circular `history` (quick reorder) icon button on end.
- **Horizontal Quick-Action Visual Tiles Strip:**
  - 5 soft-tinted rounded-square glass tiles (`borderRadius: 18`, soft pastel glass fill per tile, centered expressive Lucide icon + 1-word label): `الجملة`, `عروض`, `صوت`, `إعادة طلب`, `الموردون`.
- **Active Status / Bundle Glass Bar:**
  - Single sleek horizontal glass capsule with a live green dot + active wholesale tier/order summary + pill action (`إدارة` / `تتبع`) + circular arrow button.
- **Spotlight Wholesale Offer Carousel Card:**
  - Centered elevated glass hero card with visual focal icon/product photo, concise 1-line offer, single full-capsule primary CTA button, and minimal pagination dots underneath.
- **3-Column Visual Category Grid ("الأصناف") + Horizontal Recommendation Shelves:**
  - 3 equal columns per row (`gap: 8`), soft tinted glass tile with product image or expressive Lucide icon + short 1–2 word label.
  - Compact horizontal recommendation shelf (`width: 164`) with quiet reason badge (`إعادة طلب` / `الأكثر طلبًا`) and a direct `+` icon button.
  - Floating glass search bar + filter/sort `Bottom Sheet` (`sliders-horizontal` icon) on Catalog/Departments.

### 6.2 Voice Search (`voice-review.tsx`, `motion.tsx`)
- **Focused Header:** Single screen title (`البحث بالصوت`) + Back button + compact **Provider/Mode Pill** (`Deepgram • مصري`) that opens a small selector sheet instead of taking up 3 rows of buttons.
- **Hero Glass Recording Card:**
  - **Live Animated Waveform:** 15 vertical bars driven by animated values synced to recording state/metering (smooth breathing idle state → active reactive wave during recording; static bars under `Reduce Motion`).
  - **Glass Mic Core:** Concentric frosted ring + primary/error core button with smooth `MotionPulse` only while actively recording.
  - **Live Countdown Progress Bar** + single clear Stop / Cancel action.
- **Editable Transcript & Matched Lines:**
  - Immediately below the hero card: clean glass transcript box (always editable so typing works even if mic permission is denied) + matched product offer rows reusing the compact `CatalogTile` and inline counter.

### 6.3 Cart & Counters (`purchase.tsx`, `pack-field.tsx`, `commerce-ui.tsx`)
- **Compact Single-Row Glass Counter (`PackField` v2):**
  - Replaces the tall stepper + 3 stacked buttons (`حفظ` / `إعادة` / `حذف`) in `CartQuantity`.
  - Single horizontal glass pill (`height: 44`, `borderRadius: 14`):
    - **Start button:** `-` when `packs > minimum`, or **Trash icon (`🗑`)** when tapping removes the line (with subtle red tint).
    - **Center:** Tappable numeric value (`tabular-nums`) + unit label (`كرتونة`) with quick-edit support.
    - **End button:** `+` filled primary button (`scale 0.94` press feedback).
  - **Auto-commit with debounce (450ms)** + subtle inline spinner on the active line (eliminates the extra `Save` & `Reset` buttons, cutting cart line height by ~40%).
- **Cart Line Card:** Thumbnail (`60×60`) + Product title + Supplier & pack meta on top; Price + Compact Glass Counter on one aligned bottom row.
- **Secondary Comparison Accordion:** Supplier comparison (`مقارنة الموردين`) starts collapsed into a single glass summary strip so it never blocks checkout.
- **Sticky Floating Glass Checkout Bar:** Pinned above the floating tab bar showing **Delivery Address chip**, **Payable Total (EGP)**, and primary **Confirm Quote / Checkout** button. Expired quotes morph smoothly into a one-tap `تحديث الأسعار` state.

### 6.4 Suppliers & Comparison Cards (`comparison-cards.tsx`, `offer-sheet.tsx`)
- Inspired by the Cartona supplier list reference, adapted to Soft Glass:
  - Horizontal segment tabs (`الجملة` | `الشركات` | `الكل`) + `تصفية وترتيب` glass pill.
  - Structured **Supplier Glass Card**:
    - Header row: Supplier logo/monogram + Name + verified badge/rating + quick CTA pill (`عرض المنتجات` / `اختيار`).
    - 3 clean aligned metric rows: `الحد الأدنى للطلب` (EGP), `الحد الأدنى للأصناف`, `موعد التوصيل المتوقع`.
    - Footer row: Payment & terms chips (`كاش عند الاستلام`, `شامل الضريبة`) using quiet icons.

### 6.5 Orders & Tracking (`purchase.tsx`, `supplier.tsx`)
- Inspired by the Order Tracking & Order Detail references (with 100% localized Arabic/English labels):
  - **Orders List Row:** Compact glass card with package icon badge, isolated LTR order code (`#MRD-8421`), order date, **localized status pill** (`تم الطلب`, `قيد التجهيز`, `في الطريق`, `تم التسليم`), total EGP, and directional `عرض التفاصيل` arrow.
  - **Order Detail Screen:** Three clean grouped glass cards:
    1. **بيانات التوصيل / المتجر:** Address, zone, delivery window, and quick contact action.
    2. **الأصناف المطلوبة:** Compact item rows with thumbnail, pack count, unit price, and subtotal.
    3. **ملخص الدفع:** Subtotal, delivery fee, payment method (`كاش عند الاستلام`), and highlighted `DeliveredTotal`.

### 6.6 Organized Image Upload Flow (`image-upload.tsx` — New Shared Module)
- **Reusable Component (`MediaUploadSection` + `ImagePickerSheet`):**
  - **Where it plugs in:**
    - **Supplier Offers (`supplier-offers.tsx`)**: Upload/manage up to 5 product images (1 primary + gallery) with organized 3-column grid.
    - **Supplier Account / Buyer Verification (`supplier.tsx` / `registration.tsx`)**: Upload warehouse/commercial documents cleanly.
    - *(Optional future hook)* Buyer voice/list photo attachment.
  - **UX & Space Layout:**
    - **3-Column Media Grid (`gap: 8`):** First slot (or "+" glass dashed tile) triggers a **Glass Action Sheet** (`التقاط بالكاميرا` / `اختيار من المعرض`).
    - Each uploaded/queued photo tile shows: square cropped thumbnail (`borderRadius: 14`), **Primary (`رئيسية`) badge** on slot 0, top-end **Remove (`×`)** pill, and bottom **Upload Progress Bar** (or inline retry icon on network error).
    - Client-side resize/compress (`maxWidth: 1200`, JPEG quality `0.8`, max size validation) before upload so mobile data stays fast.
  - **Backend Contract Scope:** Requires a minimal upload endpoint (`POST /media/uploads` or signed URL + attaching to `product_images`) — can be built alongside the mobile UI or mocked cleanly in preview mode if backend storage is deferred.

### 6.7 Customer Profile, Addresses, Settings & Security (`business.tsx`, `sign-in-security.tsx`, `ui.tsx`)
- **Customer Profile Screen (`الحساب`):**
  - Elevated glass identity card: circular monogram/avatar badge, Store/Organization name + Owner name, verified `موثّق` green pill, isolated LTR phone/email row, and single icon button to edit business profile.
  - Compact grouped glass menu rows (icon-first, 1–2 word labels, trailing directional chevron): `الأماكن والعناوين`, `إعدادات التطبيق واللغة`, `الأمان والبصمة`, `الطلبات السابقة`, and a quiet red `تسجيل الخروج` row.
- **Addresses / Places Screen (`الأماكن والعناوين`):**
  - List of frosted address cards showing `map` icon badge, branch/address title, delivery zone pill, and an active `الافتراضي` badge on the default location.
  - One-tap default selection + compact edit/delete Lucide icon buttons + floating capsule `+ إضافة عنوان` button opening a clean glass form sheet.
- **Settings, Preferences & Security Screen (`الإعدادات والأمان`):**
  - **App & Language Card:** Segmented glass toggle for `العربية / English`, Theme preference (`فاتح / داكن / تلقائي`), and Voice default provider (`Deepgram / Groq`).
  - **Security & Biometrics Card:** Clean glass rows with native toggle switches for **الدخول بالبصمة (`biometric`)**, **ربط حساب Google (`link`)**, and **تغيير/تأكيد كلمة المرور (`password`)**.
  - **Danger Zone Card (Quiet):** Subtle red-tinted hairline row for `حذف الحساب` with confirmation guard (matching existing `SignInSecurity` contract).

---

## 7. Motion & Micro-Interaction Spec (`apps/mobile/src/motion.tsx`)

- **Core Curve:** `Easing.out(Easing.cubic)` across the app; durations `180ms` (micro-feedback), `220–260ms` (entrances/sheets).
- **Interactions:**
  1. `MotionPressable`: `scale: 0.97` + subtle opacity on press (`useNativeDriver: true`).
  2. `MotionCounter`: gentle vertical pop (`translateY: 6 → 0`, `opacity: 0.6 → 1`) when pack count increments/decrements.
  3. `MotionVoiceWave`: 15-bar live animated equalizer active only during `recording.phase === 'recording'`.
  4. `MotionCard`: subtle staggered entrance (30ms step, capped at 5 items so long lists stay instant).
  5. `MotionSheet`: glass bottom sheet slide-up + backdrop fade for Filters, Address Picker, Provider Switcher, and Image Picker.
- **Accessibility:** Every motion checks `useReducedMotion()`. When enabled, all states snap immediately with zero animation. Directional transitions mirror automatically between Arabic RTL and English LTR.

---

## 8. Phased Delivery Roadmap (High-Level)

1. **Phase 1 — Glass Foundation & Motion Primitives:** Upgrade `theme.tsx` (3 glass tiers, hairline borders, spacing/radii tokens) and `motion.tsx` (`MotionPressable`, `MotionCounter`, `MotionVoiceWave`, `MotionSheet`).
2. **Phase 2 — Home, 3-Column Categories, Search & Recommendations:** Redesign `app-header.tsx` (cart total pill) and `catalog-discovery.tsx` (floating glass search + filter sheet, 3-col category grid, horizontal recommendation shelves, compact product cards).
3. **Phase 3 — Compact Cart, Counters & Sticky Checkout:** Redesign `pack-field.tsx` (single-row glass stepper with trash/auto-save), `purchase.tsx` cart layout, sticky glass checkout bar, and supplier comparison cards.
4. **Phase 4 — Voice Search, Orders/Tracking & Account/Addresses/Security:** Upgrade `voice-review.tsx` (live wave + compact provider pill), `Orders` / `OrderDetail` cards, and `business.tsx` + `sign-in-security.tsx` (Customer Profile, Addresses, Settings, Biometrics & Security).
5. **Phase 5 — Organized Image Upload:** Add `expo-image-picker`, build `image-upload.tsx` (`MediaUploadSection` + `ImagePickerSheet`), and wire into Supplier Offers / Warehouse Documents (+ API upload contract).

---

## 9. Open Decisions for Approval

Before generating the detailed file-by-file implementation plan (`superpowers:writing-plans`), confirm:
1. **Approach:** Approve **Approach A (Soft Glass Native — recommended)** or switch to **Approach B (Reanimated + Gestures)**?
2. **Image Upload Scope:** Include both **mobile UI + backend upload endpoint (`product_images` / documents)** in this build, or **mobile UI first** with storage endpoint in Phase 5?
3. **Visual Direction:** Confirm the Soft Glass + 3-column category grid + compact cart counter layout shown in the interactive preview.
