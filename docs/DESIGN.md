# Tooki design rules

A gateway is a row of doors with someone watching them. The look is flat, warm and a bit cheeky: arches, one
bird, big black letters. If a screen could belong to any other dashboard, it isn't finished.

## Words
| Say | Means |
|---|---|
| door | route. Its state is Open, Shut, Tripped or Testing |
| knock | request |
| Lookout | the overview page |
| let in / turned away | 2xx / 401, 403, 429 |
| latches | Key, Pace, Memory, Crowd, Fuse (auth, rate limit, cache, shield, breaker) |

Use them in headings and labels. Errors, settings and docs use the plain technical word as well, with the status
code, so nobody has to guess.

## The bird (`components/Bird.tsx`)
- White lock-shaped head, **keyhole beak**, pink cheeks, five feathers banded red, yellow, white.
- `crest` goes from 0 to 1. Up means more was turned away, or a door is tripped. Always say the same in text.
- It stands on a colour, never on white: use `Doorway` on cards. Eyes close while a password is typed.
- Don't add wings, arms, outlines or shading.

Brand files are in `docs/brand/` (`icon`, `mark`, `logo`, `logo-dark`, `wordmark`) and the icons in `frontend/public/`.
The wordmark is lowercase, with the letters as outlines.

## Colour (`frontend/src/index.css`)
| Token | Light | Dark | Use |
|---|---|---|---|
| `bg` | #fde3da | #1b0710 | page |
| `surface` | #fffaf7 | #2b0f1a | cards |
| `ink` | #3b0f1e | #3f1525 | top bar, big number panel, code |
| `sun` | #ffd034 | #ffd034 | active nav, the big number, primary button in dark |
| `primary` | aubergine | yellow | main button |
| `border-strong` | #a4707a | #96606e | input outlines, 3:1 or more |

Door tints: #ffa694, #ffd034, #8edac9, #cdbcff, by position in the list so neighbours differ. Text on them is always ink.
Text is 4.5:1 or more everywhere. Status is never colour alone: it has a word or a code beside it.

Chart series keep their colour whatever is filtered: let in, too fast, bad key, failed, other (`--chart-1` to `5`).
They were checked for colour-blind separation in both themes; check again if you change one. Every chart has a table view.

## Type
- **Dela Gothic One** (`font-display`): page titles, big numbers, the wordmark. Never body text, never below 18px.
- **Hanken Grotesk**: everything else.
- **Spline Sans Mono** (`font-mono`): paths, keys, codes, addresses.

All three are bundled. The app loads nothing from other sites.

## Shape
- Arches for doors (`.door`, `.arch`), pills for buttons and navigation, large round corners on cards.
- Flat. No gradients, blur or glow. A shadow only on things that float (menus, dialogs, the phone nav).
- Motion is short and means something (a crest going up). It is off when the system asks for reduced motion.

## Behaviour
- Every page has a loading, empty and error state. Empty says what to do next.
- Keys and backend secrets are shown once, in `SecretDialog`, and kept in component state only.
- Touch targets are 40px or more, focus is visible, every input has a label.
- No sideways scrolling at 360px. Top navigation on desktop, bottom pill on phones.
- Pages load on demand. A 401 sends people to `/login` only under `/app`.
- Extend `components/ui` rather than adding another component set.
