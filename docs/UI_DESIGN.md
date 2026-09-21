# UI Design System

## Theme: warm linen + borvörös ("wine red") accent

Defined in `src/index.css` via shadcn-style CSS variables. Light and dark token
sets both exist; the **mode (light / dark / system) and accent are chosen per
device** in Beállítások → Megjelenés, or with the sun/moon toggle in the
sidebar. Logic: `src/lib/theme.ts` + `src/features/theme/`; the pre-paint init
lives in `index.html`. See `docs/DECISIONS.md` (2026-09-21).

- `.dark` on `<html>` switches the token set; `data-accent` on `<html>`
  overrides `--primary` / `--ring`. `[data-accent]` also works on any element
  (the picker swatches use it to preview an accent in place).
- Accents: `wine` (default, `348 60% 35%`), `olive`, `night`, `amber` — each with
  a lighter variant under `.dark`.
- Layering: `--background` is a warm linen off-white, `--card` pure white,
  `--sidebar` a slightly deeper warm tone. Dark mode mirrors this with warm
  near-blacks.
- `--chart-1..5` are derived from `--primary` with `color-mix`, so charts follow
  the accent.

### Token rule (non-negotiable)

**Never use raw Tailwind palette colors** (`green-500`, `amber-50`, `text-white`,
hex values) in feature code. Use tokens: `primary`, `success`, `warning`,
`info`, `destructive`, `muted`, `card`, `sidebar-*`. Raw colors do not change
with the theme and become unreadable in dark mode. `dark:` utilities are
rarely needed — the tokens already switch.

### Light theme variables (HSL, excerpt)
```css
--background:         36 25% 97.5%;   /* warm linen */
--foreground:         20 14% 12%;     /* warm near-black */
--card:               0 0% 100%;
--primary:            348 60% 35%;    /* deep wine red (default accent) */
--muted:              32 14% 94%;
--muted-foreground:   25 6% 40%;
--border:             28 14% 87%;
--sidebar:            33 22% 94%;
--success:            142 55% 35%;    /* status: ready / free */
--warning:            35 90% 50%;     /* status: in progress / reserved */
--info:               215 70% 45%;
--destructive:        0 75% 45%;      /* occupied, low stock */
```

## Status colors (OrderItem statuses)

| Status | Color | Tailwind classes |
|---|---|---|
| `new` | outline | default outline badge |
| `in_progress` | amber tint | `bg-warning/15 text-warning-foreground border-warning/50` |
| `ready` | green tint, pulsing (solid green is reserved for the "Kihozva" button) | `bg-success/15 text-success border-success/50 animate-pulse` |
| `served` | muted | `bg-muted text-muted-foreground` |
| `cancelled` | gray, strikethrough | `bg-muted text-muted-foreground line-through` |

Use the `<StatusBadge />` component from `src/components/shared/StatusBadge.tsx` — `kind="orderItem"`, `kind="table"` or `kind="bill"`. Table status colors live in `src/components/shared/status-colors.ts` (a plain module, so React Fast Refresh keeps working) and are imported by both the badge and the floor-plan `TableShape`. **Do not hand-code these classes** in each feature.

## Icons & brand

- Icons: **Hugeicons** (`@hugeicons/react` + `@hugeicons/core-free-icons`), stroke width `1.8`, 20px in navigation. Every sidebar nav item has an icon (`NavItem.icon`).
- Brand mark: `src/components/shared/BrandMark.tsx` — a wine glass on an accent tile; `public/favicon.svg` is the same drawing in wine.
- Page titles: `src/components/shared/PageHeader.tsx` (title + one-line description + actions).

## Typography

- Font: **Figtree** (variable). Loaded via `@fontsource-variable/figtree` (imported in `src/index.css`).
- Headings: regular weight, larger size — keep readable, not heavy.
- Numbers (prices, amounts): `tabular-nums` for column alignment.

## Layout principles

- **Touch targets ≥ 44×44px everywhere.** Waiter screens are tablet-first.
- **Three-column kanban** on the bartender screen: "Új" / "Folyamatban" / "Kész". Cards grouped by table within each column.
- Generous whitespace. Minimalist. **Content over chrome.** Avoid card-within-card-within-card nesting.
- Page max-width: `max-w-screen-2xl mx-auto` for desktop; full-width on mobile.
- **The sidebar is an off-canvas drawer below `md`** (`SidebarLayout`), opened from a top bar with a hamburger. Above `md` it is the permanent 240px rail. Implemented with state + transforms, not shadcn `sheet`.

## shadcn/ui usage

Style preset: Maia — chosen for hospitality warmth and tablet touch-friendliness. Override spacing locally on bartender kanban for density

Use shadcn primitives as the base. Compose them, don't reinvent. Customize via `className` and theme tokens, not by forking the primitive unless absolutely needed.

Adding new shadcn components: `npx shadcn@latest add <name>`. Commit the generated files to `src/components/ui/`.

## Voice

UI copy is **Hungarian, friendly, direct**. Examples:
- "Új rendelés" not "Új rendelés rögzítése"
- "Kész" not "Elkészült" (shorter is better on cramped UI)
- "Számla" not "Számlázás"
- Error messages explain the problem and the next step: "Nincs elég Fehér rum. Kérj feltöltést az admintól."