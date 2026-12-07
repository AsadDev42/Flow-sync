# Interaction motion

Motion is optional feedback. Use one of these five shared treatments only when
it explains an interaction. Don't animate route changes or move layout when
users are reading, typing, or making repeated changes.

| Treatment | Why | Current use |
| --- | --- | --- |
| Navigation | Confirm the hovered target; selection and keyboard focus stay immediate | Workspace rail and submenu |
| Inline reveal | Indicate where additional choices appeared | Workspace switcher, 4px and 120ms |
| Anchored layer | Distinguish a transient surface without moving it away from its control | Shared menus and popovers, 120ms |
| Modal layer | Bring attention to the modal and backdrop without zoom | Dialogs and confirmation prompts, 180ms |
| Drawer | Indicate which edge owns the panel without sweeping the screen | Shared sheets, 12px and 180ms |

Use the existing spacing and motion design tokens. Shared layers exit with a
120ms fade, and all animated properties are opacity or translation except
pointer-only navigation background feedback. There is no viewport-sized
translation or animated blur. Loading is text-first, with no spinning motion
needed to convey the status. For opt-out, the optional CSS runs only under
`prefers-reduced-motion: no-preference`; geometry, focus, and selected states
do not wait for an animation.

References: [W3C: Animation from Interactions](https://www.w3.org/WAI/WCAG22/Understanding/animation-from-interactions)
and [Atlassian Design: Applying motion](https://atlassian.design/foundations/motion/applying-motion).
