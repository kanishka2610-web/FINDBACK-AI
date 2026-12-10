# FindBack AI — Master Design System

Generated with **UI UX Pro Max** methodology (`ui-ux-pro-max-cli` synthesis for *Trustworthy Community AI SaaS*).

## 1. Brand Personality & Direction
- **Application Name:** FindBack AI
- **Tagline:** *"Lost something? Let's bring it back."*
- **Personality:** Trustworthy, intelligent, helpful, modern
- **Primary Mode:** Light Theme (crisp slate-white surfaces, high trust)
- **Secondary Mode:** Dark Theme (desaturated slate-navy surfaces with verified ≥4.5:1 text contrast)
- **Iconography:** Lucide React (`lucide-react`) SVG vector icons strictly — zero structural emojis.

---

## 2. Three-Layer Token Architecture

### 2.1 Color Tokens (Light Primary + Dark Support)

| Token | Light Mode | Dark Mode | Semantic Role |
|-------|------------|-----------|---------------|
| `--bg-canvas` | `#F8FAFC` | `#090D16` | Page background |
| `--bg-surface` | `#FFFFFF` | `#111827` | Cards, panels, modals |
| `--bg-muted` | `#F1F5F9` | `#1E293B` | Subtle containers, skeletons, hover fills |
| `--text-primary` | `#0F172A` | `#F8FAFC` | Headings & primary body (contrast > 12:1) |
| `--text-secondary` | `#475569` | `#CBD5E1` | Subtitles, metadata (contrast > 5.5:1) |
| `--text-muted` | `#64748B` | `#94A3B8` | Captions, placeholders |
| `--border-default` | `#E2E8F0` | `#273244` | Hairline card borders & dividers |
| `--color-primary` | `#2563EB` | `#3B82F6` | Primary trust actions, active nav, focus rings |
| `--color-primary-hover` | `#1D4ED8` | `#60A5FA` | Hover state for primary buttons |
| `--color-ai` | `#6D28D9` | `#8B5CF6` | AI matching badges, Gemini insights, agent steps |
| `--color-accent` | `#0891B2` | `#22D3EE` | Secondary interactive highlights & map pins |
| `--color-success` | `#059669` | `#10B981` | Verified ownership, recovered items |
| `--color-warning` | `#D97706` | `#F59E0B` | Pending review, medium confidence match |
| `--color-danger` | `#DC2626` | `#EF4444` | Lost alerts, disputes, destructive actions |

---

## 3. Typography System

- **Display / Headings:** `'Space Grotesk', system-ui, sans-serif` (`600`, `700` weight, tight tracking `-0.02em`, `text-wrap: balance`)
- **Body / UI:** `'DM Sans', system-ui, sans-serif` (`400`, `500`, `700` weight, minimum `16px` base body, `1.5`–`1.65` line-height)
- **Tabular / IDs / Scores:** `'JetBrains Mono', monospace` with `tabular-nums` for match scores (`92%`), coordinates, and report IDs.

```css
@import url('https://fonts.googleapis.com/css2?family=DM+Sans:ital,opsz,wght@0,9..40,400..700;1,9..40,400..700&family=JetBrains+Mono:wght@400;500;600&family=Space+Grotesk:wght@500;600;700&display=swap');
```

---

## 4. Layout, Spacing & Elevation

- **Spacing Scale:** 4px / 8px base rhythm (`gap-2`, `gap-4`, `gap-6`, `p-6`, `py-16`).
- **Max Container Width:** `max-w-7xl` (`1280px`) with adaptive gutters (`px-4 sm:px-6 lg:px-8`).
- **Border Radius:** `12px` (`rounded-xl`) for cards, `10px` (`rounded-lg`) for inputs/buttons, `9999px` (`rounded-full`) for status pills.
- **Elevation:** Crisp 1px borders (`--border-default`) paired with soft layered shadows (`0 1px 3px rgba(15,23,42,0.06), 0 8px 24px rgba(15,23,42,0.04)`) in light mode; border emphasis in dark mode.
- **Z-Index Scale:** `0` base, `10` sticky filters, `20` sidebar/navbar, `40` dropdowns/drawers, `50` modals & toasts.

---

## 5. Accessibility & Interaction Standards (UI UX Pro Max §1–§9)

1. **WCAG AA Contrast:** All text and status badges maintain ≥4.5:1 contrast; color is never the sole indicator (status pills combine icon + label).
2. **Visible Focus Rings:** Every interactive control uses `focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2`.
3. **Touch Targets:** Primary buttons and icon controls meet ≥44×44px tap area on mobile (`min-h-11`).
4. **Motion Discipline:** `150ms`–`250ms` `cubic-bezier(0.16, 1, 0.3, 1)` transitions on transform/opacity only, disabled cleanly via `@media (prefers-reduced-motion: reduce)`.
5. **Form Feedback:** Visible `<label>` per input, `aria-describedby` helper/error text, inline blur validation, and accessible `aria-live="polite"` toast feedback.
6. **Honest Metrics:** Never render fabricated statistics as real platform counts; display real computed counts or clearly label demo preview data.
