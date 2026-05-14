# UI Design System

## Theme: borvörös ("wine red") + warm grays

Defined in `tailwind.config.ts` via shadcn-style CSS variables. Light theme is primary; dark theme is also supported (toggle in user menu).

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

### Dark theme
Mirrors the above with adjusted lightness; primary stays in the same hue family. Defined under `.dark { ... }` in the same file.

## Status colors (OrderItem statuses)

| Status | Color | Tailwind classes |
|---|---|---|
| `new` | warm amber | `bg-warning/15 text-warning-foreground border-warning/30` |
| `in_progress` | blue | `bg-info/15 text-info-foreground border-info/30` |
| `ready` | green | `bg-success/15 text-success-foreground border-success/30` |
| `served` | muted | `bg-muted text-muted-foreground` |
| `cancelled` | gray, strikethrough | `bg-muted text-muted-foreground line-through` |

Use the `<StatusBadge status={...} />` component from `components/shared/`. **Do not hand-code these classes** in each feature.

## Typography

- Font: **Inter** (variable). Loaded via `@fontsource-variable/inter`.
- Headings: regular weight, larger size — keep readable, not heavy.
- Numbers (prices, amounts): `tabular-nums` for column alignment.

## Layout principles

- **Touch targets ≥ 44×44px everywhere.** Waiter screens are tablet-first.
- **Three-column kanban** on the bartender screen: "Új" / "Folyamatban" / "Kész". Cards grouped by table within each column.
- Generous whitespace. Minimalist. **Content over chrome.** Avoid card-within-card-within-card nesting.
- Page max-width: `max-w-screen-2xl mx-auto` for desktop; full-width on mobile.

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