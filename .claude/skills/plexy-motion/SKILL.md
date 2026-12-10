---
name: plexy-motion
description: Motion rules for the Plexy Fit app (public/index.html). Use before adding or changing any animation, transition, screen switch, sheet, pill/indicator or count-up, and run check-motion.js after. Covers tokens, which pattern fits which interaction, known bugs to avoid, and how to verify frame by frame.
---

# Plexy Fit motion

Goal: every interaction feels quick, calm and continuous. Nothing ever disappears,
goes dark or flickers. Motion explains where you went; it never decorates.

## Tokens (CSS custom properties in `:root`)

| Token | Value | Use |
|---|---|---|
| `--ease-out` | `cubic-bezier(.2,.8,.2,1)` | things arriving: content fade-up, cards, timers |
| `--ease-ios` | `cubic-bezier(.32,.72,0,1)` | sheets, pagers, sliding pills (the iOS sheet curve) |
| `--ease-in` | `cubic-bezier(.4,0,1,1)` | things leaving: sheet dismiss |
| `--ease-spring` | `cubic-bezier(.34,1.56,.64,1)` | small, playful only: tab icon, day highlight. Never on big surfaces |
| `--d-fast` / `--d-med` / `--d-slow` | `.18s` / `.28s` / `.4s` | leave / arrive / travel across the screen |

Use the tokens, not new literal curves or durations.

## Which pattern for which interaction

| Interaction | Pattern |
|---|---|
| Bottom tabs, Progress sub-tabs | `swap()` view transition: old page fades out (`--d-fast`), new fades in from 6px below (`--d-med`). UA `plus-lighter` crossfade, so no dark dip |
| Next/previous week, swipe between days | Pager: `navDir('fwd'|'back')` then `swap()`. Old and new pages slide side by side, full width, `--d-slow` `--ease-ios`. No opacity, so nothing overlaps or ghosts |
| Pick a day in the same week | `navDir('day')`: soft fade (`vt-soft`) + the day highlight glides (`placePill`, spring) |
| Active tab / segment indicator | `placePill(pill, el, from)`: FLIP from the old position, transform + width only |
| Sheets | open `sheetup` `--d-slow` `--ease-ios`; close slides all the way down `--d-med` `--ease-in`; swipe down past 110px closes |
| Lists that change on a filter | animate only when the filter changes (`libEnter()`), never on every keystroke |
| Numbers | count up only on first load and the workout summary, not on every tab switch |
| Images | fade in on load (`img.ld`), never pop |

## Hard rules (each one is a bug we shipped and fixed)

1. **Fixed chrome keeps its own view-transition layer.** `nav`, `header.top`, `#rest`, `#toast` have `view-transition-name`, no animation and no old snapshot. Without it the page snapshot paints over the bottom bar and the tabs vanish mid-switch.
2. **Never animate a visible control from `opacity:0`.** The tab icon "pop" from 0 made the tapped tab disappear. Scale it instead.
3. **No dark frames.** Don't hide the old page and fade the new one up from 0 over black; crossfade or slide side by side.
4. **No ghosting on pagers.** Sliding two semi-transparent pages over each other doubles the text. Slide opaque pages full width.
5. **Re-renders don't replay animations.** A redraw from sync or typing must not restart an entrance animation (`render.key`, `swap.on`).
6. **Transform and opacity only** for anything that moves. No animating height, top or left.
7. **Reduced motion wins.** `@media (prefers-reduced-motion: reduce)` turns animation off; `swap()` and `placePill()` skip motion when `reduceMotion.matches`.
8. **A skipped transition is fine.** Catch `vt.ready` / `vt.updateCallbackDone` so a fast second tap doesn't throw.

## Verify every motion change

```
NODE_PATH=$(npm root -g) node .claude/skills/plexy-motion/check-motion.js /tmp/motion-frames
# in Claude cloud sessions Playwright lives in /opt/node-tools/node_modules
```

It taps every tab and pages a week, saves frames at 30/90/180/320 ms, and fails if
the bottom bar or tab icon is ever invisible or fixed chrome lost its layer. Then
look at the frames: no dark frame, no doubled text, nothing jumping. The repo's
Playwright tests (`slide.js`, `motion.js` in past sessions) check direction and pills.

## Sources

- Material motion system, shared axis for peer navigation and the fade alternative when a fade-through flashes: https://material.io/design/motion/the-motion-system.html
- Spring curve `cubic-bezier(0.34, 1.56, 0.64, 1)` from https://github.com/neonwatty/css-animation-skill (used only on small elements here)
- View Transitions API: `::view-transition-*` pseudo-elements, per-element `view-transition-name`
