# Flow-sync design tokens

Source files for the Material Design 3 design system. These JSON files are the
**single source of truth** for colour, typography, spacing, shape, elevation
and motion in Flow-sync.

## Design tokens

### How it works

- Edit tokens **only** in `tokens/*.json` (Style Dictionary / DTCG format:
  `$value` + `$type`):
  - `color.json` — M3 colour roles for the light (white) theme, seeded from the
    indigo/violet brand seed (`primary` #4F46E5). Semantic roles only
    (`primary`, `surface`, `onSurface`, `outlineVariant`, …), never raw palette
    values in components.
  - `typography.json` — M3 type scale (display / headline / title / body /
    label), Inter + system font stack.
  - `spacing.json` — 4-pt scale only: 0, 4, 8, 12, 16, 20, 24, 32, 40, 48, 64.
  - `shape.json` — M3 corner radii (none 0 → extraLarge 28, full 9999);
    `medium` (12px) is the default for buttons and cards.
  - `elevation.json` — M3 elevation levels 0–5 (restrained shadows, light theme).
  - `motion.json` — durations 120/180/240/300ms and easing curves (incl.
    spring-ish cubic-beziers; real springs live in framer-motion code).
- `style-dictionary.config.mjs` (repo root) builds the tokens to:
  - `src/styles/tokens.css` — CSS custom properties under `:root`
    (`--fs-color-primary`, `--fs-space-4`, `--fs-radius-medium`,
    `--fs-type-body-large-size`, `--fs-elevation-level1`, …)
  - `src/styles/tokens.ts` — a typed `tokens` export consumed by
    `tailwind.config.ts` and available to app code.
- `src/index.css` maps the M3 tokens onto the shadcn/ui CSS variables
  (`--background`, `--primary`, `--sidebar-*`, `--radius`, …) that components
  already consume. Light theme is the default; a derived `.dark` block is kept
  so nothing breaks.

### Rebuild

After editing any token JSON, rebuild and commit the generated outputs
(`src/styles/tokens.css` and `src/styles/tokens.ts`) together with the source
change:

```bash
npm run tokens
# or, without the npm script:
npx style-dictionary build --config style-dictionary.config.mjs
```

Never edit the generated files by hand — they are overwritten on every build.

### The rule

**Components consume tokens only.** No hardcoded colours, spacing, radii or
shadows in component or feature code: use the Tailwind theme values backed by
these tokens (e.g. `bg-primary`, `p-fs-16`, `rounded-fs-md`,
`shadow-elevation-1`, `text-body-lg`) or the `--fs-*` CSS variables. If a value
you need doesn't exist, add it to the token JSON first — in the M3 scale —
then rebuild.
