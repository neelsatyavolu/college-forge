# Forge design system: "Highlight"

The one source for how Forge looks and moves, on web and iPhone. Web values live in `public/styles.css`, iPhone values in
`ios/Forge/DesignSystem`. This file says how to use them.

## The idea

A student applying to college has a page full of things and one of them matters now. Forge is that page after someone went
over it with a highlighter: white paper, graphite text, and one stroke of color on the thing to look at. If everything is
highlighted, nothing is.

- **First thing seen on any screen:** what to do next, or what is due next.
- **Motif: the highlighter stroke.** A solid block of marker color behind dark text. It always means "this one, now".
- **Season line.** The student's own deadlines and decision dates on one line from today to the last one, with each
  college's logo standing on its date. It is the picture on Today, and it is always drawn from real dates.
- **Signature movement.** The stroke draws across the next thing from left to right. Finish a task and it draws again on
  the one after it.

## Color

White paper, neutral graphite. Ink is the primary action. The marker is the only accent.

| Token | Light | Dark | Use |
|---|---|---|---|
| `canvas` | `#FFFFFF` | `#121214` | the page |
| `plane` | `#F5F5F6` | `#1B1B1F` | cards, sidebar, wells, fields on the page |
| `raised` | `#EAEAED` | `#29292E` | hover, selected, chips, progress tracks |
| `float` | `#FFFFFF` | `#232327` | menus, dialogs, toasts |
| `ink` | `#17171A` | `#F4F4F6` | titles, values, links, primary button |
| `body` | `#3E3E45` | `#CFCFD5` | prose |
| `mute` | `#62626B` | `#A0A0AA` | secondary text |
| `faint` | `#A5A5AE` | `#5E5E68` | disabled only |
| `line` | `#E3E3E7` | `#2C2C32` | hairlines |
| `line-strong` | `#C9C9D0` | `#494952` | checkbox outlines, link underlines |
| `mark` | `#FFE44D` | `#F5D93A` | the highlighter |
| `on-mark` | `#17171A` | `#17171A` | text on the highlighter, in both themes |
| `good` `warn` `bad` | `#1B7A4B` `#8F5A00` `#C0322B` | `#62C794` `#E3B04B` `#F2887F` | state, beside words |

**What may use the marker.** Nothing else does:

1. The next thing to do or the next date, once per view.
2. Today, on a calendar or a line of dates.
3. Something new the student has not opened, such as a decision count.
4. "You" among other people or schools: your point on a scattergram.
5. Selected text and search matches.
6. Good news, once: the outcome words when an admission opens.
7. Outside the app, one phrase in the landing page headline and link preview, and the tile behind the app icon.

The marker is a fill behind ink. It is never a text color, a border, a button or a progress bar. Students can change its
color in Settings (yellow, blue, purple, teal, rose, amber); every choice is light enough for ink on top.

Status is a small dot in `good`, `warn`, `bad` or `mute` with a word beside it, never a filled pill. College logos and
photos bring the rest of the color.

## Separation

Space, then a change of plane, then a hairline. Lists sit directly on the page with hairlines between rows. A card is a
`plane` with no border, and nothing inside it is another card: fields inside a card turn `canvas`. Shadows only on `float`.
No gradients, glass, glows or side bars.

## Type

**Hanken Grotesk** for everything, at 400, 500 and 600. Its figures are already tabular. **Geist Mono** only for text
someone copies letter by letter: share links, tokens, recovery codes, commands, forwarding addresses.

Sentence case. No uppercase labels, no wide letterspacing, no small line above a heading.

| Role | Web | iPhone |
|---|---|---|
| Today's greeting | 32 / 600 / -0.025em | 28 |
| Page title | 26 / 600 / -0.02em | 26 |
| Section | 18 / 600 / -0.01em | 19 |
| Row title | 14.5 / 500 | 16 |
| Body | 14 / 400 | 15 |
| Essay draft | 17 / 400, 1.7 line height | 17 |
| Caption | 12.5 / 400, 12 at the smallest | 13 |

## Shape and space

4px grid. 24px between groups inside a section, 40px between sections. Controls 8px radius, wells 12, cards 14, dialogs and
sheets 20. Dots, avatars, toggles and filter pills are round. School logos are 6. Web controls are 34px high, 44 on touch.
iPhone targets are 44pt with a 20pt gutter.

**Web layout.** From 1100px a 232px sidebar lists every page in its group. From 740 to 1099 a top bar shows the main pages
and a More menu. Below 740 the same pages move to a bar at the bottom, near the thumb.

## Motion

Things move from where they were to where they are. One spring (420ms, about 1.5% past) for anything that travels or changes
size; color takes a 150ms ease; leaving takes 160ms.

- One highlight glides between nav items, tabs and segments. It is `raised`, not marker.
- Menus grow from their button. Dialogs rise. On a phone they are sheets.
- Disclosures unfold and what is below them slides.
- Lists cascade once, 28ms apart, 12 rows at most. Re-sorted rows slide to their new places.
- Skeletons keep the shape of what replaces them. The only loop is the marker sweeping while the copilot or research works.
- Under Reduce Motion everything appears in its final place. Content is visible by default.

## Pictures

College logos and campus photos. A college without a photo gets a plain plane with its logo or initials.

## Voice

Short and plain. Buttons are verbs. Errors say what happened and what to try. Empty states are one line and at most one
button. A fact we don't have is left out.
