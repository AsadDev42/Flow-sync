# Light mode readability

The workspace canvas and sidebar now use separate pale lavender-gray Material surface steps. Cards and menus stay white. Text, selections, links, and controls use their existing semantic roles: a pale accent surface is not a text color. A stronger control outline is intentionally separate from quieter card and divider borders.

- Direct messages and Channels use readable indigo on active labels and links, legible unread counts and send actions, stronger composer focus, and darker pinned labels.
- Project and invitation states and reminder labels remain recognizable without relying on pale type.
- Dark remains the sample workspace default. Use the top-bar **Color theme** menu to choose **Light**, **Dark**, or **Use workspace default**. A personal choice is stored on this browser, not in a workspace-wide setting. Admins still control the workspace default in Settings.
- The Material button shapes, typography scale, and Task Board controls were kept.

## Rendered regression check

Build the public sample, then run:

```sh
VITE_PAGES_DEMO=true VITE_BACKEND_MODE=local npm run build -- --base /Flow-sync/ --outDir /tmp/flow-light/Flow-sync
python scripts/smoke_light_readability.py --root /tmp/flow-light
```

The script requires Python Playwright and a browser. Supply `--executable` for a custom browser installation or `--browser` for another engine. It checks 13 rendered color pairs at each width, reloads after choosing a personal theme, and checks that restoring the workspace default returns the sample to dark. Optional `--baseline-root` compares a built pre-change fixture and checks the same 13 sampled dark foreground/background pairs for changes.

At 390 px in Chromium 158:

| Sample | Before | After |
| --- | ---: | ---: |
| Direct-message Chat tab label | 1.28:1 | 6.30:1 |
| Direct-message Send label | 1.28:1 | 6.30:1 |
| Direct-message body link | 1.17:1 | 5.27:1 |
| Pinned-message label | 1.95:1 | 5.93:1 |
| New project field outline | 1.65:1 | 4.63:1 |
| Channel/DM composer outline | 1.28:1 | 5.15:1 |

The checks use [WCAG 2.2 minimum text contrast](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html) and [non-text contrast](https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html) thresholds for sampled flat colors and composite translucent fills. This is not an app-wide accessibility certification.
