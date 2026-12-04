# UI Context

The visual language of the existing app. Apply it to new and changed UI unless a feature spec says
otherwise. Global tokens live in `src/styles.scss`, the shell in `src/app/app.scss`, and component
styles beside each component. Before building something new, copy the closest existing pattern.

## Theme

A single dark theme inspired by an antique leather-bound journal: near-black olive surfaces,
parchment text, and bronze accents. The mood is calm, quiet, and bookish. There is no light mode
and no UI framework.

### Colour tokens

| Token | Value | Use |
| --- | --- | --- |
| `--ink` | `#0b0d0b` | Deepest background |
| `--ink-soft` | `#121410` | Soft background |
| `--surface` | `#1b1d18` | Panels and cards |
| `--surface-raised` | `#242620` | Raised elements |
| `--surface-hover` | `#2b2d26` | Hover background |
| `--parchment` | `#d8c9aa` | Primary text |
| `--parchment-muted` | `#948a74` | Secondary text |
| `--parchment-subtle` | `#8a826f` | Hints, placeholders, inactive navigation |
| `--bronze` | `#b8965d` | Accent, primary buttons, eyebrow labels, icons |
| `--bronze-bright` | `#d2b171` | Headings, active states, links, focus ring |
| `--bronze-dim` | `#675437` | Decorative rules, checked toggle track |
| `--line` | bronze at 32% | Standard borders |
| `--line-soft` | bronze at 16% | Dividers and quiet borders |
| `--danger` | `#b77b68` | Destructive actions |
| `--shadow` | `0 24px 80px` black at 55% | Shell shadow |

- Use a token where one fits. Existing component styles also contain one-off hex and `rgb()`
  values; do not add more when a token will do, and do not refactor old ones as incidental work.
- Text on a bronze background is dark (`#171710` or `#171914`).
- Surfaces use subtle layered gradients, usually a faint bronze tint over a dark translucent fill,
  with a 1px border. Avoid flat bright fills.

## Typography

| Token | Stack | Use |
| --- | --- | --- |
| `--font-display` | Iowan Old Style, Palatino, Georgia, serif | Wordmark, headings, quotations, chat bubbles, writing fields, navigation |
| `--font-body` | Inter, system sans-serif | Body default, controls, labels, metadata |

No web fonts are loaded, so each stack falls back to what the device provides.

| Role | Style |
| --- | --- |
| Page title | Display, `clamp(1.7rem, 7vw, 2.35rem)`, weight 500, `--bronze-bright` |
| Section or card title | Display, about `1.1rem`, weight 500 |
| Eyebrow label | `--text-xs`, weight 700, uppercase, `0.16em` tracking, `--bronze` |
| Intro line | Display, italic, `0.96rem`, `--parchment-muted` |
| Quotation and reading text | Display, about `1rem`, line height 1.5 |
| Buttons | `0.76rem`; primary buttons use weight 700 |
| Metadata and hints | `--text-xs` (`0.75rem`) |
| Supporting guidance | `--text-sm` (`0.8125rem`) |

- Do not set text smaller than `--text-xs`.
- Use weights 500 and 700 for emphasis.
- Uppercase with letter spacing is reserved for the wordmark, eyebrows, panel headings, and short
  labels.
- Italics in the Journal's citations mean verbatim retrieved text. Do not style generated text to
  look like a quotation from the corpus.

## Border Radius

| Element | Radius |
| --- | --- |
| Avatars, icon buttons, number and icon badges | `50%` |
| Filter chips and toggle switches | `999px` |
| Buttons | `0.35rem` |
| Inputs and textareas | about `0.4rem` |
| Cards and search fields | `0.55rem` |
| Larger composed cards (composer, writing card, scheduling card) | `0.65rem` to `0.75rem` |
| Chat bubbles | `0.75rem`, with a `0.5rem` corner on the speaker's side |
| App shell on large screens | `0.2rem 0.5rem 0.5rem 0.2rem` (book binding on the left) |

There are no radius tokens. Match the row above that fits the element.

## Layout

- The app is a single book-shaped column: top bar, scrolling page area, bottom navigation. Its
  maximum width is `46rem`.
- At `760px` wide and `600px` tall or more, the shell is inset and framed. Below that it fills the
  viewport.
- Pages scroll inside the shell. The document itself must not scroll horizontally at 320px.
- Standard page padding is `0.5rem 1.55rem 2rem`, with tighter side padding at `max-width: 420px`.
- Page headers are centred with a maximum width of `32rem`: eyebrow, title, italic intro.
- The common phone breakpoint is `420px`. Also check short viewports (`max-height: 600px`),
  landscape phones, and the on-screen keyboard.
- Use the `--safe-area-*` tokens on anything touching a screen edge, and `dvh` for full height.

## Components

- **Shared components** (`src/app/shared/`): `app-icon`, `app-chat-composer`, `app-chat-message`,
  `app-journal-guide`, `app-scheduling-card`.
- **Icons:** use `app-icon`. Add new ones to it as 24×24 stroked SVG paths using `currentColor`
  with a `1.7` stroke. Do not add an icon library.
- **Primary button:** bronze or bright-bronze fill, dark text, weight 700.
- **Secondary button:** transparent, muted text, 1px quiet border.
- **Destructive button:** `--danger` text and a faint matching border.
- **Disabled:** `cursor: not-allowed` and visibly dimmed.
- **Cards:** quiet border, subtle gradient, optional thin bronze rule on the left.
- **Panels:** menu slides from the left, settings from the right, over a dimmed backdrop.

## States

- Every data-driven view needs its relevant empty, loading, error, and disabled states.
- Loading in the Journal uses the typing indicator; submitting buttons change their label.
- Errors appear next to the action, in plain language, with `role="alert"`.
- Actions with external effects state what will happen before the user confirms.

## Motion

- Hover and focus transitions are `180ms ease`.
- Panels slide in over `280ms`, pages enter over `360ms` (`.page-enter`), both with
  `cubic-bezier(0.22, 1, 0.36, 1)`.
- Respect `prefers-reduced-motion` and the in-app Reduce motion setting. Scripted scrolling must
  check the preference too.

## Accessibility

- Interactive targets are at least `--tap-target` (`2.75rem`).
- Keep the global `:focus-visible` ring. If a field removes its outline, provide a visible
  replacement on `:focus` or `:focus-within`.
- Label every control; use `.sr-only` for visually hidden labels.
- Panels act as dialogs: move focus in, trap it, close on Escape, and restore focus.
- Decorative images have empty `alt`; icons are hidden from assistive technology.

## Voice

Copy is short, calm, and reflective, in sentence case. The product speaks plainly about privacy,
consent, and its limits.
