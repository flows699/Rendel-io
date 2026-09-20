# UI Design System

## Theme: borvörös ("wine red") + warm grays

Defined in `src/index.css` via shadcn-style CSS variables. **Light theme only** — there is no dark-mode toggle (`color-scheme: light` is set explicitly). Some components still carry `dark:` utility classes; they are inert and kept only so a future dark theme is a config change, not a rewrite.

### Light theme variables (HSL)
```css
--background:         0 0% 100%;
--foreground:         20 14% 12%;     /* warm near-black */
--primary:            348 60% 35%;    /* deep wine red */
--primary-foreground: 0 0% 98%;
--muted:              30 8% 95%;      /* warm gray bg */
--muted-foreground:   25 6% 40%;
--accent:             30 8% 92%;
--border:             25 10% 88%;
--input:              25 10% 88%;
--ring:               348 60% 35%;
--destructive:        0 75% 45%;
--success:            142 55% 35%;    /* status: ready */
--warning:            35 90% 50%;     /* status: new */
--info:               215 70% 45%;    /* status: in_progress */
```

## Status colors (OrderItem statuses)

| Status | Color | Tailwind classes |
|---|---|---|
| `new` | warm amber | `bg-warning/15 text-warning-foreground border-warning/30` |
| `in_progress` | blue | `bg-info/15 text-info-foreground border-info/30` |
| `ready` | green | `bg-success/15 text-success-foreground border-success/30` |
| `served` | muted | `bg-muted text-muted-foreground` |
| `cancelled` | gray, strikethrough | `bg-muted text-muted-foreground line-through` |

Use the `<StatusBadge />` component from `src/components/shared/StatusBadge.tsx` — `kind="orderItem"`, `kind="table"` or `kind="bill"`. Table status colors live in `src/components/shared/status-colors.ts` (a plain module, so React Fast Refresh keeps working) and are imported by both the badge and the floor-plan `TableShape`. **Do not hand-code these classes** in each feature.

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