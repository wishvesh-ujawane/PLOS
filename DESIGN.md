# DESIGN: PLOS v2

| | |
|---|---|
| **Document** | Design system and UX source of truth |
| **Product scope** | Defined in `PRD.md`. If they conflict, PRD wins on *what* is built; DESIGN wins on *how it looks and behaves* |
| **Replaces** | PLOS v1 visuals (generic dark theme with a blue primary and a red "finance" colour). The Life-Board's look is carried forward and formalised here |
| **Labels** | **MUST** = required · **SHOULD** = default unless there is a written reason · **[DD#]** = design decision needing owner approval |

---

## 1. Visual direction

**"A calm, alive workspace at night."** (Owner decision 9 Dec 2026, ADL #51; replaces "a calm paper notebook".)

PLOS uses a deep green-black workspace with mint accents, taken from the owner's mockups (Board, Planning, Settings, Memory, Notifications, Chat, About me). Pages lead with a large title; feature cards (One Thing, Day at a glance, the chat welcome) are deep green with a slowly moving radar. Motion makes the product feel live: things rise in, numbers count up, ticks pop, and finishing a task or goal throws confetti.

| Do | Don't |
|---|---|
| Deep green-black canvas, mint accent, one green "hero" card per page at most | Neon colours other than the mint accent, purple-blue gradients |
| Cards with 1 px hairlines; a soft lift and glow on hover | Heavy drop shadows on resting cards |
| Plain, specific language ("3 tasks overdue") | Hype copy ("Supercharge your life!"), emoji in system text |
| Numbers and words carry meaning; numbers count up to their value | Decorative illustrations, mascots, stock imagery |
| AI shown as a quiet "AI" label and a dashed border | Shimmering "magic" effects on AI content |
| Colour used for meaning (state, pillar marker) | Colour used for decoration, apart from the radar on hero cards |

The only imagery in the product is what the owner adds (vision board images, user-picked emoji on visions and projects) and the PLOS mark (a four-point star on a mint tile).

---

## 2. Design principles

1. **Answer "what now?" first.** Every screen leads with the decision or action, then the detail. Summary first, evidence on demand.
2. **One accent, one meaning.** Teal means "primary action / on track". Rust means "needs attention". Red means "destructive / error". No other colours carry state.
3. **Show the source.** Any number, score or AI suggestion can be expanded to show where it came from.
4. **Proposed is visibly different from confirmed.** Anything the AI created or proposed looks different until you accept it (§3.5).
5. **Calm, but alive.** Motion is short and purposeful (entrances, progress, feedback), plus slow ambient motion on hero cards; no badges without a count, no red unless something is truly wrong.
6. **Thumb-first, keyboard-complete.** Every daily action works one-handed on a phone and fully by keyboard on desktop.
7. **Same thing, same look.** A task row, pillar chip or money value looks identical everywhere. Don't style one-offs; extend the system instead.

---

## 3. Colour

### 3.1 Core tokens
All colours are used **only through tokens**. Light and dark themes are both required.

| Token | Light | Dark | Use |
|---|---|---|---|
| `bg` | `#F2F6F4` | `#101718` | Page canvas |
| `surface` | `#FFFFFF` | `#182223` | Cards, sheets, dialogs, inputs on the canvas |
| `surface-sunken` | `#E9EFEC` | `#131C1D` | Inputs inside cards, stat tiles, table header rows |
| `surface-nav` | `#F8FBFA` | `#121A1B` | Sidebar and mobile tab bar |
| `ink` | `#10201D` | `#EFF6F2` | Primary text, icons |
| `ink-muted` | `#4F625D` | `#9AAEA9` | Secondary text, hints, metadata, placeholders |
| `line` | `#D7E2DE` | `#2B3939` | Dividers, card borders (decorative) |
| `line-strong` | `#7A8C87` | `#6A7D79` | Borders of interactive controls (inputs, checkboxes, outline buttons) |
| `accent` | `#166B4C` | `#9EF1CB` | Primary buttons, links, focus ring, selected state, "on track", progress fills, eyebrows. Light value darkened from `#1B7A5A` in the 14.2 accessibility pass: small accent text on `accent-soft` hero cards (with the decorative accent glow behind) fell to 4.0:1; now ≥ 4.9:1 |
| `accent-soft` | `#DCF3E8` | `#173830` | Hero cards, selected backgrounds, success notices, active nav item |
| `accent-line` | `#A9D9C4` | `#366052` | Borders of hero cards and focus blocks; hover border of interactive cards |
| `on-accent` | `#FFFFFF` | `#0F2A21` | Text/icons on `accent` |
| `attention` | `#A34A20` | `#F0A77A` | Alerts, "at risk", overdue, over budget |
| `attention-soft` | `#FBEEE6` | `#3A2A20` | Alert card and notice backgrounds |
| `danger` | `#B3261E` | `#F28B82` | Errors, destructive actions, failed states |
| `danger-soft` | `#FCEAE8` | `#3B1F1D` | Error notice backgrounds |
| `overlay` | `#10201D` at 45% | `#000000` at 60% | Backdrop behind dialogs and sheets |

Notes:
- Dark values come from the owner's mockups (9 Dec 2026). Light values are derived to match, and every text pair meets WCAG AA on `bg`, `surface` and the soft backgrounds.
- `line` is decorative only. Any boundary a user must see to operate a control uses `line-strong` (≥3:1, WCAG 1.4.11).

### 3.2 Semantic usage rules
| Meaning | Token(s) | Always paired with |
|---|---|---|
| Primary action, selection, on track, done | `accent` / `accent-soft` | A label, check icon or word ("On track") |
| Needs attention, at risk, overdue, over budget | `attention` / `attention-soft` | A word or icon (e.g. "Overdue", "₹4,200 over") |
| Error, destructive, failed | `danger` / `danger-soft` | An error icon + message |
| Neutral / info | `ink`, `ink-muted`, `surface-sunken` | — |

- **MUST:** colour is never the only signal (WCAG 1.4.1). Pair it with text, an icon, a sign (+/−) or a pattern.
- **MUST:** there is no separate "success green" or "info blue". Success uses `accent`; info uses neutral ink.
- **MUST NOT:** money going down is not automatically "bad". Use `attention` only when a rule says so (budget exceeded, goal behind plan).

### 3.3 Pillar colours
Pillar colours are **markers**, never fills or body text.

| Pillar | Icon (lucide) | Light | Dark |
|---|---|---|---|
| Health | `heart-pulse` | `#3F7D4E` | `#7CC48F` |
| Finance | `wallet` | `#8C6D1F` | `#D6B35A` |
| Career | `briefcase` | `#33608F` | `#8FB3E0` |
| Business / Side income | `store` | `#6A4FA0` | `#B7A1E6` |
| Relationships / Family | `users` | `#A1405E` | `#E38DA6` |
| Learning | `book-open` | `#1D6E8A` | `#79C3DC` |
| Mind / Self | `leaf` | `#55636E` | `#A7B4BE` |
| Home | `house` | `#7A5534` | `#D1A47C` |

Rules:
- **Allowed uses:**
  - 8 px dot before a pillar name
  - 3 px left rule on a pillar card
  - Icon tint
  - Chart series for that pillar
- **Not allowed:** background fills over 10% tint, text colour, buttons.
- A pillar is always shown as **icon + name** (or icon + accessible name). The colour alone never identifies a pillar.
- If the owner renames a pillar, it keeps its colour and icon. The owner may change the icon (from the lucide set) but not the colour **[DD3]**.

### 3.4 Data visualisation colours
- **Single series:** `accent`.
- **Comparing actual vs plan:** actual = `accent` solid; plan/target = `ink-muted` dashed line.
- **Exceeding a limit:** the part above the limit turns `attention`.
- **Multiple pillars:** pillar colours (§3.3).
- **Multiple non-pillar series:** at most 3 series, using `accent`, `ink`, `ink-muted` with different line styles (solid, dashed, dotted).
- **No** gradients, 3D, area fills over 15% opacity, or pie charts with more than 4 slices.

### 3.5 AI and proposal styling
| State | Visual rule |
|---|---|
| **AI-created (Tier 1, undo available)** | Normal row + `AI` badge (§8.5). The badge opens a menu: "Why this?" / "Undo". After the undo window it becomes a plain row |
| **Proposed (Tier 2, needs approval)** | 1 px **dashed** `line-strong` border, `surface` background, `AI` badge, the reason line visible, actions Approve / Edit / Reject |
| **AI writing in progress** | Text placeholder lines (skeleton) labelled "Drafting…"; no shimmer or sparkle |
| **AI unavailable** | Neutral notice: "AI is paused. Showing rule-based suggestions." |
| **AI text** | Rendered by the `AiText` component as plain text: paragraphs, bullet and numbered lists, bold, and links to PLOS pages only. Never HTML (ARCHITECTURE §9.8) |

---

## 4. Typography

### 4.1 Typeface
- **System UI stack:** Segoe UI (Windows), Roboto (Android), SF Pro (Apple), then `system-ui`, then sans-serif.
  - Native, fast, no web-font loading, and it matches the Life-Board **[DD2]**.
- **Numbers:** tabular figures (`tnum`) wherever numbers are compared or aligned (money, KPIs, scores, tables, timers).
- **No** second display font, no italics for emphasis (use weight 600), no all-caps paragraphs.

### 4.2 Type scale
| Token | Size / line height | Weight | Use |
|---|---|---|---|
| `hero` | 44 / 48 | 600, −0.025em | Page titles (h1) on desktop; big numbers on hero cards |
| `page` | 34 / 40 | 600, −0.02em | Page titles (h1) below desktop; section titles such as "Life pillars"; stat tiles |
| `display` | 28 / 34 | 600 | Large values inside cards |
| `title` | 22 / 28 | 600 | One Thing text on mobile, sub-page titles |
| `heading` | 18 / 24 | 600 | Section titles (h2), dialog titles |
| `subheading` | 16 / 22 | 600 | Card titles (h3), One Thing text |
| `body` | 15 / 22 | 400 | Default text, table cells |
| `body-strong` | 15 / 22 | 600 | Inline emphasis, row titles |
| `small` | 13 / 18 | 400 | Hints, metadata, helper text, timestamps |
| `label` | 13 / 18 | 600 | Form field labels |
| `eyebrow` | 12 / 16 | 600, uppercase, +0.14em letter spacing, `accent` above titles | Small labels above a title or value (e.g. "DAILY PLANNER", "NET WORTH") |

Rules:
- **Mobile (<700 px):** form inputs render at **16 px** to stop the browser zooming in when a field is focused. Body text stays 15.
- Only weights 400 and 600.
- Maximum line length 72 characters for reading text (journal, AI explanations, reviews).
- Headings in sentence case ("Do now", not "Do Now").

### 4.3 Writing style (microcopy)
- **Tone:** direct, professional, no flattery, no exclamation marks. Talk to "you". Use verbs on buttons ("Import file", not "Submit").
- **Length:** a reason line is at most 15 words. An empty state is at most 2 sentences + 1 action.
- **Errors** say: what happened → whether data is safe → what to do. Example: "Couldn't import the file. Nothing was changed. Check that it's a Finance Clarity CSV and try again."
- **AI wording:** say "Suggested" or "Proposed", never "I think" or "Magic". The AI never praises the user.
- **Numbers:**
  - Money uses Indian grouping: `₹1,85,000`.
  - In compact contexts (charts, tiles): `₹1.85 L`, `₹1.2 Cr`.
  - Always show the `₹` sign; no decimals unless the value is under ₹100.
- **Signs:** differences show a sign and a word: "+₹3,200 under plan", "₹4,200 over".
- **Dates:**
  - `6 Dec`; with weekday `Sat, 6 Dec`; with year only when it isn't the current year.
  - Relative within 7 days: "Today", "Tomorrow", "In 3 days", "2 days ago".
- **Time:** 12-hour, `6:30 AM`. Time zone is never shown (always IST).
- **Percentages:** whole numbers ("92%").

---

## 5. Iconography
- One icon set: **lucide**, 1.75 px stroke, sizes **16** (inline, in rows) and **20** (navigation, buttons with icons only).
- An icon on its own (icon button) MUST have an accessible name and a tooltip on desktop.
- Icons support a label; they don't replace one, except for universally understood actions (close, more, back, search) in tight spaces.
- **Reserved icons** (each must mean the same thing everywhere):

| Icon | Meaning |
|---|---|
| `circle` / `circle-check` | Task not done / done |
| `alert-triangle` | Needs attention |
| `x-circle` | Error |
| `undo-2` | Undo |
| `clock` | Snooze / time |
| `info` | "Why this?" / source |
| `inbox` | Capture inbox |
| `check-check` | Approvals |
| `plus` | Create / capture |

- **Emoji** appear only where the owner picked them (vision cards, projects). Never in system text.

---

## 6. Spacing, layout and elevation

### 6.1 Spacing scale (4 px base)
| Token | px | Typical use |
|---|---|---|
| `space-1` | 4 | Icon-to-text gap in small items |
| `space-2` | 8 | Gap between items in a row, chip padding |
| `space-3` | 12 | Gap between stacked fields, list row vertical padding |
| `space-4` | 16 | Card padding (mobile), gap between cards |
| `space-5` | 24 | Card padding (desktop), gap between sections |
| `space-6` | 32 | Gap between major page regions |
| `space-7` | 48 | Page bottom padding, empty-state vertical padding |

**MUST:** use only these values. Spacing inside a component is always smaller than the spacing around it.

### 6.2 Size, radius, borders, elevation
| Token | Value | Use |
|---|---|---|
| `control-h` | 40 px desktop / 44 px mobile | Buttons, inputs, selects, segmented controls |
| `control-h-sm` | 32 px (desktop only) | Dense table actions, chips with actions |
| `row-h` | ≥48 px | List rows (tasks, transactions, people) |
| `radius-sm` | 8 px | Chips, badges, checkboxes |
| `radius-md` | 10 px | Buttons, inputs, menus, stat tiles, timeline blocks |
| `radius-lg` | 16 px | Cards, dialogs, sheets (top corners only on sheets) |
| `radius-full` | 999 px | Count badges, avatars, toggles |
| `border` | 1 px | All borders. Accent rules on cards are 3 px (pillar) or 5 px (alert / focus card) on the left edge |
| `elevation-0` | No shadow | Everything in the page flow |
| `elevation-1` | Soft shadow (y 4, blur 16, ink at 12% light / black at 45% dark) | Floating layers: menus, popovers, toasts, dialogs, sheets, the command palette |
| `shadow-lift` | y 10, blur 28, spread −12 | Interactive cards on hover (with a 2 px rise and an `accent-line` border) |

### 6.3 Layout grid and breakpoints
| Name | Width | Columns | Page side padding | Navigation |
|---|---|---|---|---|
| `mobile` | <700 px | 4 | 12 px | Bottom tab bar |
| `tablet` | 700–1023 px | 8 | 16 px | Collapsed sidebar (icons, 64 px) |
| `desktop` | 1024–1279 px | 12 | 24 px | Sidebar 240 px |
| `wide` | ≥1280 px | 12 | 24 px | Sidebar 240 px |

- **Content max width:** 1120 px (the Life-Board's width) for standard pages; 720 px for reading/writing pages (journal, review step, settings forms); full width (minus sidebar) for chat and data tables.
- **Card grids:** cards flow into as many columns as fit, each at least 300 px wide (pillar cards, businesses), or 240 px for visions.
- **Gutters:** 16 px (mobile, tablet), 24 px (desktop).

### 6.4 Layers (z-order, lowest to highest)
Page → sticky headers / bottom tab bar → capture button → popover/menu → sheet/dialog (+ overlay) → toast → command palette.

**MUST:** sticky elements never hide the focused element (WCAG 2.4.11). Scroll positions account for the sticky header height.

---

## 7. Navigation

### 7.1 Information architecture
Follows PRD §10. Groups and order are fixed:

| Group | Items |
|---|---|
| — | **Board** (home) |
| Pillars | 8 pillars (icon + the owner's name for each), ordered by 6 display groups: Financial (Finance) · Career & Business (Career, Business) · Health (Health) · Family & Relationships (Relationships, Home) · Learning & Growth (Learning) · Mind & Personal (Mind). Display only: data, scores and pages stay per pillar (owner decision, 22 Dec 2026) |
| Do | Tasks · Planning · Projects · Habits · Inbox |
| Life | Finance · Businesses · Health · Relations · Learning |
| Reflect | Journal · Reviews |
| AI | Chat · Approvals (count badge) |
| — | Settings (bottom of the sidebar) |

### 7.2 Desktop and tablet
- **Sidebar:**
  - 240 px (desktop); collapses to 64 px icons on tablet or when the user collapses it (the choice is remembered).
  - Groups have `eyebrow` labels.
  - Active item: `accent-soft` background + `accent` text + 3 px left rule.
  - On the Pillars group, each pillar uses its marker dot, also on the icon rail (at the icon's top right), where Finance, Health and Learning share their icon with a page. The group is compact, and its heading is a button that folds it (remembered); folded, only the pillar you are on stays. Links say "Health pillar" to screen readers and in tooltips, because Finance, Health and Learning are also pages. The More sheet shows the pillars in two columns; the command palette lists them after the pages, with their display group (22 Dec 2026).
  - The list of links scrolls when it is taller than the screen, also as the icon rail.
- **Top bar** (56 px, sticky):
  - Page title (h1) on the left.
  - On the right: search / command palette trigger ("Search or jump… Ctrl K"), Approvals icon with count, Capture button (secondary, `plus` "Capture").
  - The date appears on the Board only.
- **Breadcrumbs:** only on detail pages, one level ("Businesses / Interview Prep"). Never deeper.

### 7.3 Mobile
- **Bottom tab bar** (fixed, 56 px + safe-area inset): **Board · Today · Capture · Chat · More**.
  - Capture is the centre item: an `accent` circle, 48 px, `plus` icon. It opens the Capture sheet.
  - Active tab: `accent` icon + label; others `ink-muted`. Labels are always visible.
- **More** opens a sheet listing all other destinations, using the groups from §7.1.
- **Top app bar** (48 px): title, back arrow on detail pages, one context action at most (e.g. filter). Approvals count shows on the Board and in More.
- The bottom bar hides while the on-screen keyboard is open and on full-screen flows (import wizard, onboarding, review).

### 7.4 Command palette
- **Opens with:** Ctrl/⌘ K, or the top-bar search.
- **Sections:** Go to (all pages) · Create (task, capture, transaction import, check-in, contact log) · Search results. Search results start at 2 characters; while they load, or if they fail, a line says so and the other sections keep working.
- **Search results** are one group per kind, each under its heading (Tasks, Projects, Goals, Habits, Inbox, Library, Journal, People, Key dates, Businesses, Learning, Reviews, Vision board, Focus, Life events, Memories, Medicines, Check-ups, Transactions, Chats), in the order the server sends them. A group shows its first three; **Show all N** (then **Show fewer**) is the last row of a longer one. A row has the kind's icon, the title, one line of excerpt, a neutral status chip when the record is Done, Completed, Archived, Abandoned or Stopped, and the pillar dot. "Some results are missing." shows when a kind couldn't be searched.
- A goal opened from search is scrolled to and focused (archived goals are shown for it). An archived chat opens with "This chat is archived." and **Restore**. A transaction opens the Transactions tab on its month.
- Fully usable by keyboard (arrow keys, Enter, Esc).

### 7.4a Top bar and page header
- **Top bar (tablet and up):** 64 px, translucent with blur. Left: "Workspace › <section>"; right: the search field (opens the palette, shows Ctrl K) and the primary **Capture** button.
- **Sidebar:** the PLOS mark (mint tile with a four-point star that turns on hover), "PLOS" and "Personal Life OS"; group labels in spaced eyebrows; the active item is an `accent-soft` pill with `accent` text.
- **Mobile app bar:** 56 px with the PLOS mark (or a back arrow on detail pages), the title and a search button. The tab bar's active item is an `accent-soft` tile.
- **Page header** (`PageHeader`): an `accent` eyebrow (or a back link such as "All settings" on detail pages), the h1 in `page`/`hero`, one sentence of context, and the page's actions on the right. Settings detail pages use the header with the "All settings" back link, then their sections; a page may add a supporting column (guidance, related settings) on desktop.

### 7.5 Keyboard shortcuts (desktop)
Shortcuts are listed in the palette (type "?").

| Key | Action |
|---|---|
| `Ctrl/⌘ K` | Command palette |
| `C` | Capture |
| `N` | New item in the current page context |
| `G` then `B` / `T` / `P` / `F` / `C` | Go to Board / Tasks / Planning / Finance / Chat |
| `X` | Toggle selected task done |
| `Esc` | Close the topmost layer |

**MUST:** single-letter shortcuts are disabled while typing in a field and can be switched off in Settings (WCAG 2.1.4).

### 7.6 Tabs and sub-navigation
- **Page-level tabs** (Finance, Health, Settings sections): underline style, text + count where useful. On mobile they scroll horizontally, with the active tab scrolled into view. Each tab has its own URL.
- **Segmented control:** for switching *views of the same data* (Today / Week / Overdue; 7d / 30d). At most 4 segments.

---

## 8. Reusable components

Each component lists its parts (anatomy), variants, rules and states. Every component supports: default, hover (pointer devices only), focus-visible, active/pressed, disabled (where it applies), loading (where it applies), and both themes.

### 8.1 Button
| Variant | Look | Use |
|---|---|---|
| Primary | `accent` fill, `on-accent` text | The single main action in a view or dialog. **At most one per visible region** |
| Secondary | `surface` fill, `line-strong` border, `ink` text | Other actions |
| Ghost | No border, `ink` text, `surface-sunken` on hover | Low-emphasis actions in rows and toolbars |
| Destructive | `danger` fill, white text | Confirming deletion inside a confirmation dialog only |
| Destructive ghost | `danger` text, no fill | Delete options in menus |
| Icon | Ghost, square, `control-h`, icon 20 | Toolbars, row menus; requires an accessible name |

- **Text:** verb first, sentence case, max 3 words.
- **Loading:** spinner replaces the icon (or appears before the text), the text stays, the button is disabled, and its width doesn't change.
- **Disabled** buttons are rare. Prefer enabled buttons that show validation errors. When disabled, a hint below explains why.

### 8.2 Card
- **Anatomy:** optional eyebrow → title (h3) + optional header action (ghost or icon button) → body → optional footer (meta on the left, actions on the right).
- **Look:** `surface`, 1 px `line`, `radius-lg`, padding `space-4` (mobile) / `space-5` (desktop), no shadow.
- **Accent variants:**
  - **Alert card:** 5 px left rule `attention`; when the list is empty, the rule switches to `accent` and the title to "Nothing needs your attention".
  - **Focus card:** 5 px left rule `accent` (One Thing, 90-day Focus).
  - **Pillar card:** 3 px left rule in the pillar colour.
- An entire card is clickable only when it has a single destination. Then the title is the link and the whole card is the target. Cards never nest inside cards.

### 8.3 List row (base for task, transaction, person, memory, approval rows)
- **Anatomy:** leading control (checkbox / icon / avatar) → main text (`body-strong`) + secondary line (`small`, `ink-muted`) → trailing meta (date, amount, pillar chip) → trailing actions (icon button or "more" menu). An optional full-width part below the row belongs to it (the text read from a file, §8.34).
- **Height:** at least `row-h`. Separated by 1 px `line` top border (no zebra striping).
- **Behaviour:**
  - Tapping the main area opens details (a sheet on mobile, a side panel or dialog on desktop).
  - Tapping the leading control does its own action (e.g. complete). The two tap areas never overlap.
  - Long text wraps to 2 lines max, then is cut off with "…"; the full text is available in the details.

### 8.4 Task row (extends List row)
- **Leading:** round checkbox (24 px visual, 44 px tap area).
- **Secondary line, in order:** due label (in `attention` if overdue, with the word "Overdue"), pillar dot + pillar name, project/business name, estimate ("30 min").
- **Trailing:** priority shown only for P1/P2 as text chips; P3/P4 show nothing.
- **Completed:** checkbox fills `accent` with a check; title `ink-muted` + strikethrough. The row stays in place for 2 s (undo window) and then moves to Done.
- **AI badge** before the title when the task is AI-created (§3.5).

### 8.5 Badges and chips
| Type | Look | Rules |
|---|---|---|
| Count badge | `radius-full`, 18 px high, `attention` fill, `surface` text | Only shows a number > 0; no dot-only badges |
| Status chip | `radius-sm`, `small` text, soft background matching the meaning (`accent-soft` / `attention-soft` / `danger-soft` / `surface-sunken`) | Text always present: "On track", "At risk", "Overdue", "Paused" |
| Pillar chip | `surface-sunken` background, pillar dot + name | Used in rows and filters |
| `AI` badge | `radius-sm`, 1 px dashed `line-strong`, `eyebrow` text "AI" in `ink-muted` | Clickable: "Why this?" / "Undo" (during the undo window) |
| Filter chip | Outline; selected = `accent-soft` + `accent` text + check icon | Multi-select filters |

### 8.6 Action item (Do now / Today)
- **Anatomy:** checkbox → title → reason line (`small`, max 15 words, `info` icon opens "Why am I seeing this?") → meta: pillar chip, effort ("~20 min") → actions: Done (checkbox), Snooze (`clock`), Not relevant (in the overflow menu).
- **Do now** items show a 1-based rank number (`eyebrow`) before the title. Today items don't.
- **Snooze** opens a small menu: "Tomorrow", "Next week", "Pick a date". (No "Later today": a snooze hides the item for whole days.)
- Only a **task** has the tick. A goal, key date or alert has **Open** instead, because opening it completes nothing.
- **Why am I seeing this?** (F8): the `info` icon (and "Why this?" in the overflow menu) opens a Dialog with the title, the reason ("worded by AI from the facts below" when the AI wrote it) and one line per ranking factor (urgency, importance, pillar neglect, time fit, effort, your feedback). Each line starts with `arrow-up` in `accent` (raised it), `arrow-down` in `attention` (lowered it) or `minus` in `ink-muted` (no effect), with the meaning also given as screen-reader text. Footer: Close (secondary) and a primary button to the source ("Open tasks", "Open goals", "Open the person", "Open it").

### 8.7 One Thing
- A Focus card containing: `eyebrow` "ONE THING TODAY", the text in `subheading` (editable inline), a large checkbox, and a status line ("Set at 7:12 AM", or "Suggested: …" with Accept / Change when it's empty).
- When done: the card shows "Done at 5:40 PM" with an `accent` check, and the evening close-out prompt appears beneath.

### 8.8 Pillar card
- **Anatomy:** pillar icon + name (h3) → score "7/10" (`display`-sized number on desktop, `heading` on mobile) + change since last week ("+1 since last week" / "−2 since last week", with an arrow icon) → one headline signal (status chip or `small` text) → "Next: …" line → link "Open {pillar}".
- **No score yet:** shows "Not rated", with "Rate in weekly review" as the link.
- The cards form a grid; their order follows the pillar order in Settings.

### 8.9 Stat and money value
- **Stat:** `eyebrow` label → value (`heading` or `display`, tabular) → comparison line (`small`): signed difference + word + period ("₹4,200 over plan this month").
- **Money:**
  - Right-aligned in tables; `₹` always shown.
  - Negative values shown with a minus sign "−₹2,500" (never red-only, never in brackets).
  - Compact form (`₹1.85 L`) only where space is short; the full value appears in a tooltip/accessible name.

### 8.10 Progress
| Type | Look | Use |
|---|---|---|
| Linear bar | 8 px, `line` track, `accent` fill, `radius-full`; `attention` fill when behind plan | Goals, budgets, 90-day focus, imports |
| Target marker | 2 px `ink-muted` vertical tick on the bar | Expected progress ("where you should be") |
| Score scale | 10 segments, filled up to the score | Pillar scores (read-only) |
| Ring | 72 px, 8 px stroke: `line` track, `accent` fill (round cap), value ("3/5") in `subheading` tabular in the middle, caption below in `small` `ink-muted`. No fill = "nothing due" | **Board "Today's progress" only** (tasks, day plan, habits). Never for money or goals |

Every progress bar has a text value next to or below it ("62% · ₹62,000 of ₹1,00,000"). Every ring has an accessible name with the full value ("Tasks today: 3 of 5 done").

### 8.11 Charts
- **Types allowed:** line (trends), bar (monthly comparisons), stacked bar (only for actual vs plan by category), sparkline (inline, 120 × 28 px, no axes).
- In a line chart, a point with no neighbouring value (e.g. the only snapshot so far) is drawn as a 4 px dot in the series colour, so a one-point series is never invisible.
- Axis labels `small` `ink-muted`; at most 5 grid lines in `line`; no chart titles inside the chart (the card title is the chart title).
- Every chart has: a one-sentence text summary above it ("Spending was ₹12,000 over plan in November"), and a "Show as table" toggle.
- Tooltips on hover/tap show exact values; on touch, a tap pins the tooltip and a tap outside closes it.

### 8.12 Tables
- Used only on desktop/tablet and only for lists you compare (transactions, holdings, KPI history, import preview). On mobile, tables become List rows.
- **Header:** `surface-sunken`, `label` text, sticky while scrolling. Numbers right-aligned, text left-aligned.
- Sorting is shown by an arrow icon + `aria-sort`. Pagination of 50 rows with "Showing 1–50 of 312".

### 8.13 Notices and banners
| Type | Look | Use |
|---|---|---|
| Inline notice | `radius-md`, soft background (`attention-soft` / `accent-soft` / `danger-soft` / `surface-sunken`), icon + text + optional action | Inside a card or form ("Last import was 9 days ago. Import now") |
| Page banner | Full width below the top bar, same colours, can be dismissed unless it's a blocking state | Offline, AI paused, session issues, stale data |

At most one page banner at a time. Priority: Offline > Session > AI paused > Stale data.

### 8.14 Toast
- Bottom centre (mobile, above the tab bar) / bottom left (desktop). `surface`, `elevation-1`, max 1 line + an optional action.
- Lasts 6 s, longer while focused or hovered. Toasts with an action (e.g. **Undo**) last 10 s.
- **Used for:** confirming an action that happened in the background, and undo.
- **Not used for:** errors that need attention (use inline errors) or anything the user must read later.
- Announced to screen readers (polite live region).

### 8.15 Dialog and sheet
| Container | When |
|---|---|
| **Dialog** (desktop/tablet, centred, max 560 px) | Short focused tasks: create/edit an item, confirm a destructive action |
| **Bottom sheet** (mobile) | The same tasks on mobile; drag handle; can be dragged to full height; closes on swipe down, Esc or backdrop tap (unless there are unsaved changes) |
| **Side panel** (desktop, right, 420 px) | Extra content over a page that isn't a list and detail page (e.g. the re-plan review, a history). An item from a list opens in the detail pane instead (§8.30) |
| **Full-screen flow** | Multi-step: onboarding, import wizard, weekly review |

- **Dialog anatomy:** title (h2) → body → footer (secondary action on the left, primary on the right; on mobile they stack full width with the primary on top).
- **Unsaved changes:** closing asks "Discard changes?" with "Keep editing" (default focus) / "Discard".
- **Back, links, the palette and the shortcuts** (web, 2 Jan 2027) ask the same question while a dialog or sheet has unsaved changes. Back leaves the address as it is and asks again each time it is pressed; only Discard goes on, and a dialog with nothing typed doesn't ask. With several unsaved texts (a dialog over a pane), the top one is asked about first: Back then closes only that one, and the next Back asks about the one below; a link or the palette asks about each in turn before it goes.
- **While a save is pending** (V2 Phase 1, 22 Dec 2026): Save shows its spinner, every field and button in the dialog is disabled and it can't be dismissed, by Back or a link either. It always ends: after 30 s without an answer (2 minutes with a picture) the form can be used again, with a message and everything still in it. A result that arrives when another form is open never touches that form; a toast says how the save ended.
- **Destructive confirmation:** names the item ("Delete 'Plot loan prepayment'?"); the destructive button text repeats the verb ("Delete").
- **Deleting a Library item, an Inbox item or a memory** (C-07, web and phone) adds one sentence: "A chat reply that quoted it stays until you delete that chat." (`QUOTED_IN_CHAT` in `lib/chat`). A memory's dialog first says it could be learnt again from somewhere else, and that "Never remember this" stops that.

### 8.16 Menus and popovers
- An overflow menu (`more-horizontal` icon) holds secondary row actions. Destructive items come last, separated by a divider.
- Menus have a minimum item height of 40 px (44 px on mobile), and support arrow keys + type-ahead.

### 8.17 Skeleton
- Blocks in `surface-sunken`, matching the real layout's shapes (title line, 2 text lines, row heights).
- A sheen sweeps across the skeleton while it loads (1.4 s, looping).

### 8.18 Empty state
- Inside the card or region it belongs to (never a full-page illustration).
- **Anatomy:** `subheading` sentence saying what goes here → `small` explanation (≤1 sentence) → one primary or secondary button.
- Text comes from PRD §14.2.

### 8.19 Error state (region)
- **Anatomy:** `x-circle` icon in `danger` → message (what happened, whether data is safe, what to do) → "Try again" (secondary) → optional "Details" (error code only, for support).
- Other regions of the page keep working; one failed card never blanks the page.

### 8.20 Stepper (multi-step flows)
- **Top:** "Step 2 of 4 · Map categories" with a linear progress bar.
- **Footer:** Back (secondary) · Continue (primary). The last step's primary button uses the real action name ("Import 214 rows"). Where a step can't continue yet (only the import confirm, §9.5), the button is disabled with a `small` `ink-muted` hint under it, linked by `aria-describedby`.
- Leaving mid-flow asks for confirmation if data would be lost. Steps already done can be reopened from the step list on desktop.

### 8.21 Chat
- **Messages:**
  - User messages: aligned right, `accent-soft` background.
  - Assistant messages: aligned left, no background, full reading width (max 72 characters).
- **Action chips** below an assistant message: "Saved task: …" (accent-soft, link to item, Undo), "Needs approval: …" (dashed, link to Approvals).
- **Used memories** (FR-MEM-04): under a reply that was given memories, a quiet disclosure "Used 3 memories" (`small`, `ink-muted`, closed at first). It lists their texts; each opens in Memory. Nothing shows for a reply without them.
- **Composer:** multi-line input (grows up to 6 lines), Send (primary icon button), persona switcher on the left. Enter sends on desktop; Shift+Enter adds a new line. On mobile, Enter adds a new line.
- **Streaming:** text appears progressively, as if being written (it keeps an even pace even when the whole reply arrives at once; action chips follow it); a "Stop" button replaces Send while the reply is being written.
- **Speaking:** **Speak** (§8.32) puts what's heard into the message box. **Voice mode** (a toggle beside it, per open chat) sends after a short pause, reads each sentence of the reply aloud as it arrives, then listens again. Silence stops the listening; Speak starts it again and interrupts the reading. Voice never approves anything: approvals stay a tap.

### 8.22 Approval card
- Dashed border (§3.5). **Anatomy:** type eyebrow ("NEW GOAL", "MEMORY", "SPENDING TASK") → proposal text (editable via Edit) → "Why:" reason line → "From:" source link → expiry ("Expires in 5 days") → actions **Approve** (primary) · **Edit** (secondary) · **Reject** (ghost).
- **Bulk:** select several items → Approve selected / Reject selected (desktop and mobile).

### 8.23 Vision card
- Image area (16:10 on desktop; 104 px square on the left on mobile) or the user's emoji on a neutral `surface-sunken` background. Then title, target date, countdown ("In 76 days", in `attention` when ≤7 days or past).
- No gradients over images; title text never sits on top of an image.

### 8.24 Checklist (business stages, goal criteria, onboarding)
- Checkbox rows with the text and a done date. Progress "4 of 7" in the header.
- A completed checklist shows a notice with the next action ("All done. Move to Launch?", "Every criterion is met. Mark the goal done?").
- Optional per-row remove: a small ghost icon button (`trash`, label "Remove '…'") at the end of the row, used where items are the owner's own (goal criteria, F7).

### 8.25 Day navigator
- Earlier · date (opens a date picker) · Later, plus a "Today" button when you aren't on today. A 7-day strip of small squares (34 px, Life-Board style): filled `accent` = done, `attention-soft` with a rust border = missed, outline = no entry. Each square has an accessible label ("Tue 2 Dec: done"). Each square shows its date with the weekday above it, under the line "Your One Thing, last 7 days" and over a colour key: Done, Missed, Nothing yet (30 Dec 2026).

### 8.26 Time block (Planning)
- **Anatomy:** a block in the day timeline, as tall as its duration (minimum 32 px so the text fits; 15 minutes = 16 px on desktop, 20 px on mobile). It shows title, time range (`small`), type icon, and a link to its task, habit or project.
- **Look:**
  - `surface` with a 3 px left rule in a **neutral type colour**: `ink-muted` for routine types (meal, commute, sleep, break, admin), `accent` for focus types (deep work, learning, exercise). If the block is linked to a pillar task, it shows that pillar's dot.
  - Done blocks: `ink-muted` text + check icon.
  - Locked blocks: `lock` icon; they can't be dragged.
- **Overlaps:** overlapping blocks sit side by side in the same time column with an `attention` outline and the chip "Overlap".
- **Tasks inside a focus block:** a task block fully inside an unlinked deep work, learning, admin or flex block is listed inside it (indented rows with time and check), not flagged as an overlap.
- **Proposed (AI re-plan):** shown as before/after. The original is a faded outline, the proposed block uses the dashed proposal style (§3.5), and each change has a checkbox for accepting it on its own.
- **Moving without dragging:** every block's menu has "Move earlier 15 min / Move later 15 min / Change time…" (WCAG 2.5.7).
- **Current time:** a 2 px `accent` horizontal line with a dot, labelled "Now" for screen readers.
- **Day rail (Board, compact):** the same day as a short list instead of a scaled timeline, so the whole day fits in the side column. One row per block: start–end time (`small`, tabular), type icon, title (truncated), and the 3 px left rule in the type colour. Tasks inside a focus block are indented rows under it.
  - Past blocks: `ink-muted` text (never lowered opacity). Done: check icon + `ink-muted` line-through.
  - Current block: `accent-soft` background and an "Now" chip; the first later block gets a "Next" chip.
  - When the current time falls between blocks, a "Now · 10:40 AM" line (2 px `accent` with a dot) sits between the rows.
  - Scrolls inside its card (max 70% of the viewport height) and opens at the current time. Read-only; the card header links to Planning. Updates every minute.

### 8.28 Settings group and row
- **Group:** a card with a `heading` title and one line of context, then rows separated by hairlines.
- **Row:** an `accent-soft` icon tile, the title (`body`, 600) and a description (`small`, `ink-muted`). A navigation row's title is its link and covers the whole row, with a chevron that slides on hover; a control row has its switch or button on the right.

### 8.29 Hero card and radar
- `Card variant="hero"`: `accent-soft` background, `accent-line` border. At most one per page (One Thing, Day at a glance, the chat welcome).
- The radar (decorative, hidden from screen readers): rings and dashed axes in `accent`, two orbiting dots (18 s and 30 s), a pinging core and a breathing four-point star.

### 8.30 Two panes: list and detail (V2 Phase 1, 22 Dec 2026)
`SplitView` (`components/layout`): the list on the left, the open item on the right. **Use it** when people go through a list and work on one item at a time: Tasks, Inbox, Approvals, Relations, Library. `SplitPanes` is the same layout without the open-item rules, for Chat and Journal. Don't use it for pages that are read from top to bottom (Board, Finance, reviews).

- **From 700 px** the panes fill the space under the top bar and scroll on their own; the page itself doesn't scroll. The list is 40% of the width, 280–400 px (280 px in Chat and Journal), on `bg`, and holds the page's header, views and filters. A 1 px `line` divides them. The detail takes the rest, on `surface`, with its content at most 720 px wide and centred.
- **Detail header:** the item's name (`heading`, h2) and a "Close details" icon button. It stays in place while the detail scrolls.
- **Under 700 px** the page works as before: a task or a Library item opens in a bottom sheet, a person has their own page, inbox items and approvals have their actions in the list.
- **The open row** has `aria-current`, an `accent-soft` background and a 3 px `accent` rule on the left. It isn't marked on a phone.
- **Nothing open:** the empty state (§8.18) centred in the detail pane, without a button: "No task selected." / "Pick one to see and edit it here."
- **Loading:** a skeleton line for the name and the detail's own skeleton. An item that doesn't exist says so in the pane; the list keeps working.
- **The URL holds the open item** (`?item=<id>`). A link, a refresh, Back and Forward all work. Closing goes back to the list's own entry, so Back doesn't step through closed items.
- **Nothing typed is lost:**
  - The same mounted form is used in the pane and in the sheet, so turning the tablet or resizing the window keeps the text, the caret and the open item.
  - With unsaved changes, choosing another item, closing, Back, a link, the command palette and the shortcuts ask "Discard changes?" first (§8.15). Back asks each time it is pressed; only Discard leaves. A dialog with unsaved changes over the pane is asked about before the pane.
  - An action that finishes late (Mark done, Delete) never closes an item opened since.
- **A double click decides one item:** for half a second after the next item takes the place of a decided one, another click on the same spot does nothing. The keyboard and other clicks aren't held back. The Board's Approvals follow the same rule.
- **After an item is done with** (approved, sorted, deleted): in Approvals and Inbox the next one opens in its place. In Tasks, Relations and the Library the detail closes.
- **Keyboard and focus:** ↑ ↓ Home End move between rows, Enter opens, Esc closes. Focus goes to the item's name when it opens, back to its row when it closes, and to the next row (or the page's h1) when the item is gone.
- **Landmarks:** each pane is a named region ("Task list", then the item's name).

### 8.31 Note body
A saved note is shown by its format: JSON is laid out; anything else is read as Markdown (headings, lists, check lists, quotes, code, bold, italic, web links; tables keep their spacing; no images or HTML). Plain text keeps its line breaks. When the formatted view differs, **Show original** gives the text as written.

### 8.32 Speak a capture
Under every capture box, a ghost **Speak** button, only where the browser can turn speech into text. The first press explains that the browser may send the audio to its maker and asks before starting; the answer is remembered on the device. While listening it reads **Stop listening**, "Listening…" shows the words being heard, finished phrases join the box, and Save waits. Silence stops it. Nothing is saved until you press Save or Capture; what was heard can be edited first.

### 8.34 Attach files
`AttachFiles` (`features/attachments`): photos and PDFs of one item (B-02, PRD FR-ATT-01..04). Used in the capture popover and sheet, the capture boxes of the Board and the Inbox, the Inbox detail and the Library detail and form.
- **Adding:** **Add file** with a `paperclip`: an icon button beside Save or Capture in capture boxes, a ghost `sm` button in details and forms. It takes several files; a phone browser also offers the camera. Files can be dragged onto the box or form (a dashed `accent` outline while over it). In a capture box a pasted screenshot is added; pasted text stays text.
- **Calm:** without files there is only the button. The list appears with the first one. Without Storage settings there is no button.
- **List** (§8.3), in this order: the item's files, then the chosen ones that aren't on it yet.
  - A chosen file: type icon, name, size and state: "Preparing…", "Uploads when you save", "Uploading…" with a progress bar (§8.10), "Finishing…", "Attached", or "Not uploaded. <reason>" in `danger` with **Try again**. "Remove '<name>'" (`x`) until every byte is sent.
  - A saved picture: a 44 px preview that opens it large in a dialog (§8.15), with **Open full size** (new tab).
  - A saved PDF: its name is a link that opens in a new tab (`noopener noreferrer`) and says so, then the size.
  - A saved file: "Remove '<name>'" (`trash`) asks first, because it can't be undone, and a toast says it was removed.
- **Refused** files (type, size, a picture the browser can't read, HEIC, an 11th file) aren't listed; a danger notice above the list says why, with the file's name.
- **Leaving** while a chosen file isn't attached asks "Discard changes?" (§8.15): closing the popover, sheet, dialog or detail, choosing another item or list, Back, links and closing the tab. Discarding really drops it: the detail starts afresh, even if something else then keeps you on the page. A popover or dialog with a failed file stays open. The Board's and the Inbox's boxes stay on their page, so opening or closing an item beside the Inbox's box doesn't ask.
- **Capture boxes of the Board and the Inbox:** text typed and not saved asks the same before Back, a link, a shortcut or the palette leaves the page, and before the tab closes.
- **Capture popover and sheet:** closing with anything typed or chosen asks the same, and an open one stays as it is when the screen is turned past 700 px. Something typed while a capture is saving keeps the box open.
- **Keyboard and screen reader:** every action is a button or link. After removing, focus goes to the next file, else the one before, else **Add file**. A polite live region says when a file is added, starts, is half up, is attached, fails or is removed, not every percent.
- **In a list row**, an item with files shows a `paperclip` and "2 files".
- **Text in a file** (B-04, FR-ATT-05..07), under a saved file's row (`TextInFile`), aligned with its name from tablet up, in `small` `ink-muted`:
  - While a PDF is read: "Reading the text…", looking again a few times over about 40 s, then "The text isn't read yet. PLOS will try again later."
  - "Couldn't read this file.", "This PDF has no text to read.", "No text found in this picture." and "You removed this file's text." say why there's none. "Only the first 50 pages were read." when so.
  - A picture without text, unless its item has "Don't use with AI": a secondary `sm` **Read the text** with `scan-text`, and beside it "Sends this picture to the AI provider." (its description). While reading, the button shows a spinner; a failure is said in `danger` and the button stays.
  - With text: a disclosure **Text in this file** (a `chevron-right` that turns), closed until opened; after **Read the text** it opens by itself. Open: "Read by a machine, may contain mistakes" or "Corrected by you", the text in a sunken box that scrolls (focusable, named "Text in <name>"), and a ghost **Correct the text**, which edits it in place (a text area, **Cancel** and **Save**; version check, "Discard changes?"). Focus goes to the disclosure after reading and back to **Correct the text** after editing.

### 8.27 Push permission prompt
- Never shown when a page loads. It appears only after you turn on a push notification type (Settings → Notifications, or the onboarding step).
- **Before the browser's own permission dialog**, an inline notice explains: "Allow notifications on this device to get reminders. You can turn them off anytime." Then **Allow** (primary) and **Not now** (ghost).
- **If permission is denied:** an inline notice with "Notifications are blocked on this device. Reminders will go to your email." plus a "How to turn them on" link (browser-specific steps).
- **Device list** in Settings: device label, status chip ("Active" / "Blocked" / "Failing"), "Send test", "Remove".

### 8.33 Related items (FR-LNK-01..03)
`RelatedPanel` (`features/links`), on the detail of a note, task, project and person, and for a goal in a sheet from its row menu (**Related**; side panel from 700 px, bottom sheet on a phone). It is never a card: a `subheading` "Related" with a ghost **Link something** at the right, a hairline above it where it follows a detail's own fields.
- **Rows** (§8.3): the kind's search icon, the title (the kind is read to screen readers), a neutral status chip for Done, Completed or Archived, and an icon button "Remove link to '…'" (`unlink`). A row opens the item. Relations PLOS already knows have no remove button. A project doesn't repeat the tasks its **Open tasks** card lists.
- **Empty:** the one line "Nothing yet." beside the heading.
- **Loading and error** are the panel's own (skeleton; region error with **Try again**); the item above is never held back.
- At most 10 rows, then **Show all N** / **Show fewer**.
- **Removing** takes the row away at once and shows "Link removed" with **Undo**; the focus moves to the row that took its place, else to **Link something**.
- **Link something** opens a Dialog with a search field over the command palette's result rows (§7.4), limited to linkable kinds, without the item itself or what is already related. Arrow keys and Enter pick; Esc closes only this dialog; the focus returns to **Link something**.

---

## 9. Forms

### 9.1 Field anatomy
Label (`label`, above the field) → optional hint (`small`, `ink-muted`, below the label) → control → error message or helper text (below the control).

- **MUST:** every control has a visible label. Placeholders are examples only ("e.g. Finish login screen"), never the label.
- **Optional fields** are marked "(optional)" after the label. Required fields aren't marked (most fields are required).
- **Width** matches the expected content (amount fields ~200 px, date ~180 px; text full width up to 560 px).

### 9.2 Controls
| Control | Rules |
|---|---|
| Text / textarea | `surface-sunken` background inside cards or `surface` on the canvas; `line-strong` border; textarea grows with content up to 8 lines, then scrolls |
| Money | `₹` prefix inside the field; numeric keyboard on mobile; accepts digits and commas; formats to Indian grouping when you leave the field; no negative input unless the field allows it |
| Number with unit | Unit as a suffix inside the field ("kg", "hrs", "min") |
| Date | The platform's native date picker; shows the formatted date (§4.3) beside or inside the field |
| Select | Native select for ≤10 options; a searchable combobox for more (categories, people, projects) |
| Checkbox | 20 px square (24 px tap area minimum, 44 px on mobile); label clickable |
| Switch | Only for settings that take effect immediately (notifications, "Let AI learn from journal") |
| Radio / segmented | ≤5 mutually exclusive options visible at once; segmented for 2–4 short options. A question with one answer shows the question, starts with none chosen and shows its error below |
| Score (1–10) | 10 tappable segments or a slider with the value shown next to it and arrow-key support; label explains the scale ("1 = struggling, 10 = thriving") |
| Mood / energy (1–5) | 5 labelled buttons ("1 Low" … "5 High"); no emoji-only options |
| File drop | Dashed `line-strong` area + "Choose file" button; shows accepted types and size limit; on mobile only the button |

### 9.3 Validation and errors
- Validate when you leave a field (after the first edit) and when you submit. Don't validate while you're typing, except to clear an error once it's fixed.
- **Inline error:** `danger` text with an `x-circle` icon below the field; the field border changes to `danger`. The message says how to fix it ("Enter an amount above ₹0").
- **On submit with errors:** focus moves to an error summary at the top of the form ("2 fields need attention" with links to each field). For short forms (≤3 fields), focus moves to the first invalid field.
- **Server errors:** shown as an inline notice at the top of the form. The user's input is never cleared.
- **The same field changed on another device** (V2 Phase 1, 22 Dec 2026): saving an edit form stops, and a group "Choose which version to keep first." takes the focus at the top of the form, with an attention notice per field: the other version and **Keep mine** / **Use the other version**. Save works again once every field is chosen. When only other fields changed there, both changes are kept without asking.

### 9.4 Saving patterns
| Pattern | Where | Feedback |
|---|---|---|
| **Autosave** | Daily entry, journal, One Thing, pillar now/target/next, notes | Status text "Saved 7:42 PM" / "Saving…" / "Couldn't save. Retry" near the title; saves after you pause typing and when you leave the field |
| **Explicit save** | Dialogs and sheets (create/edit), settings forms with several fields | Primary button "Save" / "Create task"; closes with a toast if it was opened from a list |
| **Instant action** | Checkboxes, switches, snooze, approve/reject | Updates immediately with an undo toast where it can be undone |

### 9.5 Import wizard (special form)
**Steps:** Choose file → Preview → Map categories → Confirm.

- **Preview:**
  - A format chip ("Finance Clarity CSV · v2").
  - Summary stats (rows, new, duplicates, invalid, totals by class).
  - An "Auto-classified" list: one line per rule with its row count, e.g. "Card bill payments → Debt payment: 3".
  - A sample table.
  - **Invalid rows:** shown first as an error list (row number, column, reason). The step's primary action becomes "Choose another file"; nothing can be imported until the file is fixed.
- **Mapping:**
  - Each source category with its row count, a target category combobox and a class segmented control.
  - Unmapped items are listed first and marked with `attention`.
  - `Unknown` shows the chip "Deleted in Finance Clarity".
  - Rows already classified automatically show their class as read-only, with the rule name.
- **Confirm button:** disabled until everything is mapped, with a hint "Map 3 categories to continue" (this is the documented exception to §8.1).

---

## 10. Loading, empty and error states

### 10.1 Loading
| Situation | Pattern |
|---|---|
| Page navigation | 2 px `accent` top progress bar; the previous page stays until the new layout is ready |
| First load of a region | Skeleton (§8.17) matching the layout; show it only after 150 ms to avoid flicker; keep it for at least 300 ms once shown |
| Refreshing data already on screen | Keep the content; a small spinner next to the region title; no skeleton |
| Button action | Button loading state (§8.1) |
| AI generation | "Drafting…" skeleton lines inside the AI region; the rest of the page is usable; a "Stop" option for anything taking more than 3 s |
| Long job (import of more than 1,000 rows) | Stepper with a progress bar and row count; you can't navigate away until it's done (all-or-nothing) |

### 10.2 Empty
- Use the empty-state component (§8.18) with the PRD §14.2 text.
- **First-run Board:** a single Focus card "Let's set up your board" → Start setup. Other sections are hidden, not shown empty.
- **Filtered list with no results:** "No tasks match these filters." + "Clear filters". This is distinct from a truly empty list.

### 10.3 Error
| Scope | Pattern |
|---|---|
| Field | Inline error (§9.3) |
| Form submit | Inline notice at the top of the form; input kept |
| Region / card | Region error state (§8.19); other regions keep working |
| Page (cannot load at all) | Centred in the content area: message + Try again + "Go to Board" |
| Not found | "This {item} doesn't exist or was deleted." + link back to the list |
| Session expired | Opening a page: sign-in with a banner explaining why, then back to the same page. While working: the page stays with everything typed, and a banner offers **Sign in again** in a new tab |
| Offline | Page banner "You're offline. Changes can't be saved." Save actions disabled with that reason; read-only content stays visible. (Web and PWA. The Android app works offline: §17.2) |
| AI unavailable | Page banner (once per session; it can be dismissed); AI regions show rule-based content with the label "Rule-based" |

Error text never includes raw server messages, stack traces, money amounts, health values or file contents. The optional "Details" section shows only an error code and a time.

### 10.4 Success
- **Small actions:** the state changes in place (check fills, row moves) + an undo toast if the action can be undone.
- **Completed flows** (import, review, onboarding): a summary screen ("Imported 214 transactions. 12 duplicates skipped.") with the next logical action ("View budget"). No confetti or celebration animations.

---

## 11. Interactions and motion

### 11.1 Interaction rules
- **Instant updates:** ticking items, snoozing, approving or rejecting, and reordering update the screen immediately; if the server fails, the change is rolled back and the error is shown inline.
- **Undo over confirm:** reversible actions (complete, snooze, archive, reject a proposal, undo an AI-created item) happen immediately with an Undo toast. Use a confirmation dialog **only** for actions that can't be undone (delete permanently, delete account, discard an import).
- **Reorder:** drag handle on desktop **and** "Move up / Move down" in the row menu (WCAG 2.5.7). On mobile, long-press to drag + the same menu options.
- **Swipe** gestures on mobile rows are optional shortcuts (swipe right = done, swipe left = snooze), and the same actions are always available as buttons. Swiping never deletes.
- **Hover** only reveals extras (e.g. row actions on desktop). Nothing essential is hover-only; on touch, row actions show in the overflow menu.
- **Tooltips:** for icon-only buttons and truncated values only. They appear after 500 ms on hover or immediately on keyboard focus, close with Esc, and never contain interactive content.

### 11.2 Motion
Owner decision 9 Dec 2026 (ADL #51): **PLOS always animates**, whatever the system's reduced-motion setting, so loaders never freeze half-way.

| Token | Duration | Easing | Use |
|---|---|---|---|
| `motion-fast` | 120–200 ms | ease-out | Button press (scale 0.97), chip toggle, hover colour |
| `motion-base` | 200–300 ms | standard | Menus, popovers, toasts, hover lift, switch thumb (spring) |
| `motion-slow` | 280 ms | standard | Sheets, dialogs, side panels |
| `motion-enter` | 420 ms | ease-out | Page header, cards and list rows rise in (10 px, fade); grids and lists stagger by 50 ms per item |
| `motion-value` | 700–900 ms | ease-out | Progress fills grow, numbers count up to their value |

- **Feedback:** a tick pops (spring, 360 ms) with a ring that fades out and a small confetti burst where it was ticked; completing the One Thing or a goal throws a full-screen burst (1.6 s). Confetti is drawn on a temporary canvas and never blocks input.
- **Live (looping):** the top loader sweeps the full width while any request runs; spinners turn; "Now" dots ping; hero cards have a slowly orbiting radar, a breathing star and a drifting glow.
- **Not allowed:** parallax, animation that moves page layout, anything flashing more than 3 times a second.
- Automated accessibility checks wait for entrance animations to finish (`e2e/support/settle.ts`), so they measure the settled page.

### 11.3 Focus management
- When a dialog or sheet opens, focus moves to its first field (or its title if there are no fields). Focus stays inside it while open and returns to the control that opened it when it closes.
- When a row is completed or removed, focus moves to the next row (or the previous one if it was the last).
- On route change, focus moves to the page's h1.

---

## 12. Responsive behaviour

| Element | Mobile (<700) | Tablet (700–1023) | Desktop (≥1024) |
|---|---|---|---|
| Navigation | Bottom tab bar + More sheet | 64 px icon sidebar | 240 px sidebar |
| Page header | 48 px app bar, title cut off with "…" | 56 px top bar | 56 px top bar + palette trigger |
| Board | Single column in PRD order | 2 columns: main 3/5, side 2/5, 16 px apart; the One Thing card has no radar (V2 Phase 1, 22 Dec 2026) | 2 columns: main 2/3, side 1/3 |
| Pillar grid | 1 column (compact cards) or a 2-column mini grid | 2 columns | 4 columns (2 rows of 4) |
| Lists vs tables | List rows | Tables where defined | Tables where defined |
| Item details | Bottom sheet (full height for editing) or the item's own page | Beside the list (§8.30) (V2 Phase 1, 22 Dec 2026) | Beside the list (§8.30) |
| Create/edit | Full-height sheet | Dialog | Dialog |
| Charts | Full width, 200 px tall, fewer labels | 240 px tall | 280 px tall |
| Capture | Centre tab button → sheet | Top-bar button → popover | Top-bar button / `C` → popover |
| Chat | Full screen; session list in a sheet | 2 panes (sessions 280 px + conversation) (V2 Phase 1, 22 Dec 2026) | 2 panes (sessions 280 px + conversation) |
| Journal | One column, recent days at the end | One column at reading width, recent days at the end | 2 panes (recent days 280 px + the day) (V2 Phase 1, 22 Dec 2026) |
| Planning | Full-width timeline; unscheduled tasks in a sheet | Timeline + side list | Timeline (2/3) + side list (1/3) |

Rules:
- **MUST:** content reflows to a 320 px width without horizontal scrolling (WCAG 1.4.10), except data tables, which scroll inside their own container with a sticky first column.
- **MUST:** respect safe-area insets (notches, gesture bar) for fixed bars and sheets.
- **MUST:** no feature is desktop-only. Bulk actions on mobile use a "Select" mode.
- Touch targets are at least 44 × 44 px on mobile, and at least 24 × 24 px with spacing on desktop (WCAG 2.5.8).
- **Tablets are touch devices** (V2 Phase 1, 22 Dec 2026): when the main pointer is a finger (`pointer: coarse`), buttons, fields, chips, tabs, menu items, sidebar links and the day squares (§8.25) are 44 px at every width. The switch and the `AI` badge keep their size and get a 44 px tap area.

---

## 13. Accessibility (WCAG 2.2 AA)

| Area | Requirement |
|---|---|
| Contrast | Text ≥4.5:1 (≥3:1 for 18 px+ / 14 px+ bold); control borders, focus rings and chart lines ≥3:1. All token pairs in §3 are checked in both themes; any new pair must be checked before use |
| Colour | Never the only signal (§3.2) |
| Focus | Visible focus ring on every interactive element: 2 px `accent` outline, 2 px offset; never removed. Focused items are never hidden by sticky bars (2.4.11) |
| Keyboard | Every action can be done by keyboard; logical tab order; no keyboard traps; Esc closes layers; skip link "Skip to content" as the first focusable element |
| Structure | One h1 per page; headings in order; landmarks (`nav`, `main`, `aside`, `header`); lists marked up as lists; tables with header cells and captions |
| Names | Icon-only buttons, the AI badge, score segments, day squares and chart points have accessible names that include their value ("Health score 7 out of 10, up 1") |
| Live regions | Toasts and autosave status: polite. Errors after submit: focus the summary. AI drafting: polite "Drafting…" then "Draft ready" |
| Forms | Visible labels linked to controls; errors linked to their fields; hints linked; correct autocomplete types on auth fields; paste and password managers allowed (3.3.8) |
| Re-entering data | Don't ask for information the user already gave in the same flow (3.3.7). Onboarding reuses imported data |
| Dragging | A non-drag alternative for every drag action (2.5.7) |
| Target size | §12 |
| Motion | Always on (owner decision, §11.2); nothing flashes more than 3 times per second; no motion moves layout under the pointer |
| Zoom | Usable at 200% zoom and with text spacing increased (1.4.12) without loss of content |
| Charts | Text summary + "Show as table" (§8.11) |
| Time limits | Undo windows and approval expiry are informational and don't block; toasts with an action stay while focused |
| Language | Page language `en-IN`; money and dates use the Indian format (§4.3) |
| Testing | Automated accessibility checks (axe) on every page in CI; a manual keyboard + screen reader (NVDA on Windows, TalkBack on Android) pass for J1, J2, J4, J5 and J7 before release |

---

## 14. Page-level layout guidance

Order is top to bottom on mobile; desktop placement is noted in brackets.

### 14.1 Board (`/board`)
- **Mockup layout (9 Dec 2026, ADL #51):** header with the date as eyebrow, h1 "Today" and "Your focus, schedule and progress at a glance"; "Nothing needs your attention" is a chip in the header (alerts become a card only when there are some). Main column: One Thing hero card (radar) → Today's progress as three count-up tiles (Tasks, Day plan, Habits) with Overdue, One Thing and "All tasks" below → Capture card → Do now → Today. Side column: Your day (NOW row highlighted with a live dot), Approvals, Key dates. Then "LOOK BEYOND TODAY / Life pillars" (2 columns on mobile, 4 on desktop; icon tile, chevron, whole card clickable), then 90-day focus and Vision board side by side. The rest of this section describes content, which is unchanged.
**Desktop:** a main column (2/3) and a side column (1/3). Header: `display` date "Sat, 6 Dec" + `small` "Day 34 of 90".

| Order | Block | Component | Column |
|---|---|---|---|
| 1 | Alerts | Alert card (§8.2), max 5 items + "Show all (N)" | Main |
| 2 | One Thing | §8.7 | Main |
| 3 (on phones after Today, 22 Dec 2026) | Today's progress | Rings (§8.10) for tasks done / today's tasks, day-plan blocks done / planned and habits done / due (with longest streak), 3 in a row at every width; overdue count (`attention` when > 0, links to Tasks); One Thing done or not; "Habits, last 7 days" strip: 7 columns, each a 64 px `line` track filled `accent` by done ÷ due, "done/due" and the weekday (today in bold), with an accessible "Tue: 1 of 2 done". Shown only when a habit was due that week | Main |
| 4 | Do now (≤3) | Action items (§8.6) | Main |
| 5 | Today (≤5) | "Now / Next" time-block line (from Planning) + action items + "All tasks" link | Main |
| 6 | Your day | Day rail (§8.26): the whole day plan, current time marked | Side (top) |
| 7 | Approvals | Count + top 3 compact approval rows, decided in place, + "Review all" | Side |
| 8 | Key dates (14 days) | List rows with countdown | Side |
| 9 | 90-day Focus | Focus card with progress bar and why | Side |
| 10 | Pillars | Pillar card grid (§8.8) | Full width |
| 11 | Vision | Vision cards (§8.23) | Full width |

- **Capture box:** on desktop, an inline single-line input at the top of the main column; on mobile, the centre tab. Both take photos and PDFs (§8.34); a capture whose file failed stays open and says "Saved to the Inbox, but a file wasn't uploaded."
- Sections with no content are **hidden** on the Board (except One Thing, Today's progress, Your day and Pillars). The Board never shows empty-state cards for optional sections. Your day with no blocks shows "No plan for today yet" + "Plan your day".
- **On tablets (700–1023 px)** the side column sits beside the main column, as on desktop, in 3/5 and 2/5 (V2 Phase 1, 22 Dec 2026).
- **On phones (<700 px)** Do now comes directly after One Thing, and Today's progress after Today: One Thing → Do now → Today → Today's progress → the side column, starting with Your day. Reading and focus order follow it. Tablet and desktop keep the order in the table (22 Dec 2026).
- **Goals are never in Do now** (nor reminders about goals): they can appear under Today (30 Dec 2026).
- **Do now and Today items that aren't tasks** (a goal, a key date, a nudge) show their kind's icon and an "Open" button instead of the tick, because they can't be completed here. Snooze offers Tomorrow, Next week and Pick a date; "Not relevant" confirms with "Shown less for 14 days". Each Approvals row opens Approvals at that proposal (22 Dec 2026).
- **Approvals are decided in place** (FR-APR-03) (V2 Phase 1, 22 Dec 2026). A row is a compact proposal (§3.5): dashed border, `AI` badge and type eyebrow, the title (a link to it on Approvals), its reason, then **Approve** (secondary, `sm`) and **Reject** (ghost, `sm`). Money, health and people proposals show **Review** (opens it on Approvals) instead of Approve. Deciding works as on Approvals: the row goes at once, a reject waits 10 s behind Undo, and an error shows in the card. The focus moves to the next row, else the one before, else "Review all". After the last one the card stays for this visit and says "Nothing else is waiting for you."
- When the Board's `aiStatus` is `FALLBACK`, a neutral notice under the header says "AI is paused. Showing rule-based suggestions." (§3.5). Action items always show the stored reasons; AI wording replaces them when it arrives.

### 14.2 Pillar detail (`/pillars/[slug]`)
- **Header:** icon + name, score with change, "Rate" (opens the weekly review if it's due).
- **Body:**
  - Now / Target / Next (autosaving text fields)
  - Signals (status chips with sources)
  - Score history (sparkline + table toggle)
  - Goals
  - Habits (with streak squares)
  - Open tasks
  - Related memories (collapsed by default)
- **Making progress (30 Dec 2026):** one line under the header says how (goal → tasks and habits → update progress). Goals, Open tasks and Habits each have an "Add …" button whose form starts in this pillar. Signals and Score history each open with a line saying what they are.
- **Update progress (30 Dec 2026):** on each open goal here and on the Goals page. The dialog asks for the current value, or a percentage when the goal has no target. A goal measured by a habit, health metric, planner goal or KPI says so and links to that screen instead.
- **Desktop:** 2 columns: left = Now/Target/Next + goals + tasks; right = signals + score history + habits + memories.

### 14.3 Lists: Tasks, Projects, Goals, Habits, Inbox
- **Header:** title + primary "New …" button.
- **Below the header:** segmented view control (Tasks: Today / Week / Overdue / Inbox / All / Done) + filter chips (pillar, source) + sort.
- **Body:** grouped list rows. Groups: Tasks by due date bucket, Projects by stage (Focus now first), Goals by pillar, Inbox as New / Parked.
- **Details:** Tasks and Inbox open the item beside the list from 700 px (§8.30). On a phone a task opens in a sheet and an inbox item keeps its actions in the row. The views and filters scroll sideways on one line in the narrow list (V2 Phase 1, 22 Dec 2026).
- **Inbox item** (from 700 px): "Captured today" as the heading; To task (primary), To project idea, Park and Delete item, then Sort with AI, then the full text below a divider, so a long note never has to be scrolled through to act on it. An item already sorted, opened from a Related panel (§8.33), says so and shows its text, without actions.
- **Long notes** (over 500 characters): the capture boxes grow with the text. The row shows the start and opens the full text, in a sheet on a phone. They can be parked or deleted, not turned into one task or project.
- **Saved links** (B-03): an item whose text has an `http` or `https` address shows **Open link · example.com** above the text, a secondary button that opens the first address in a new tab (`noopener noreferrer`) and says so to screen readers. The site name is shown without "www." and wraps, never cut short. Punctuation and brackets around an address aren't part of it; other kinds of address stay plain text. On a phone such an item opens in a sheet, like a long note. PLOS never opens the address itself.
- **Files** (B-02, §8.34): the capture box above the list takes photos and PDFs, like the Board's; where the list is narrow its buttons go under the box. A row shows "2 files". The detail has the files and **Add file** between Sort with AI and the text. On a phone an item with files opens in a sheet; one without gets **Add a file** in its row menu. An item with files can't become a task or project: in the detail both buttons are disabled with "This item has files. Move it to the Library to keep them.", and the row doesn't offer them (as for a long note). **To Library** takes the files with it. While a file is uploading, the item's other actions wait; after a failed one they say "Try the file again or remove it first."
- **Enter in a capture box** follows chat's rule (§8.21): from 1024 px Enter saves and Shift+Enter breaks a line; narrower (a touch keyboard) Enter breaks the line and the **Capture** or **Save** button saves.
- **Sort with AI** (inbox item detail): lists suggested tasks, ideas, people, memories, notes and decisions, each labelled with its kind. Nothing is saved until accepted.
  - The button accepts only what needs no look first and says how many ("Accept 4") (FR-INB-06).
  - Money, health, people and private suggestions are listed below it under "Needs your review", with **Review in Approvals**. When every suggestion needs review there is no button, only that link.
  - With nothing to review, the link beside the button reads **Edit or reject in Approvals**.
  - If some can't be accepted, the others are still saved, a Notice says how many couldn't, and those stay listed.
  - A long note is read in parts: "Sorting part 2 of 5…" beside the button, and each part's suggestions appear as they arrive. If a part fails, what was found stays, a Notice says why (AI can't be reached, or its answer couldn't be used) and **Continue from part 3** tries again from there.
  - When a part's answer was full: "There may be more in this note. Decide these, then sort again."
- **Import notes** (inbox and Board): choose Markdown, text or JSON files, including Google Keep and ChatGPT exports; a dialog gives the count before they are added to Parked.
- **Projects:** "Focus now" is shown as a highlighted group at the top, with a notice if the count isn't exactly 1.
- **Goals:** a row's secondary line adds "2 of 5 criteria met" when the goal has criteria (F7). The row menu's **Criteria** opens a Dialog "Done when: <goal>" with the Checklist (§8.24, with remove), an "Add a criterion" field, and, once every criterion is met on an open goal, "Every criterion is met. Mark the goal done?" with **Mark goal done**. The New goal form has an optional "Done when" field (one per line).
- **Goal planner** (R2a, FR-GOL-04): the row menu of an open goal has **Plan this goal**. While it runs, a neutral Notice with a spinner says "Planning '<goal>'…"; then a success Notice says how many suggestions are waiting, with a **Review in Approvals** link (or "Nothing new to suggest"). When the AI is paused it adds "AI is paused, so this is a simple starter plan."
- **Approvals eyebrows** (R2a): items are labelled by what they create: "Goal: done when", "Goal task" (repeating), "Goal milestone", "New habit", "Routine change". The reason line carries the cadence or date ("Every Saturday, about 45 minutes. …", "By 20 Dec. …", "Mon, Wed, Fri at 7:30 AM. …").
- **Habit form** (FR-HAB-02): after Pillar, a "Days of the week" group (Mon–Sun checkboxes; none = every day) and an optional "Time of day" time field, then the "Work modes" group. A habit row's second line shows "Mon, Wed, Fri · Office · 7:30 AM" (or "Weekdays", "Weekends", "Every day").
- **Routine suggestions** (R2a, FR-PLN-11): Settings → Profile & routine has a **Suggestions** card between Work week and Routine: one line on what PLOS looks at and that nothing changes until each suggestion is approved, and a secondary **Suggest improvements** button (loading state while it runs). The result shows as a Notice with **Review in Approvals**.

### 14.2b About me (`/profile`)
- **Reading width (720 px).** Opened from Settings → About me and from each pillar page ("What PLOS knows").
- **Header:** title + "Refresh profile" (secondary) + "Add life event" (primary). When the AI is paused, a neutral notice says the facts are up to date and the summaries update when it's back. AI-written summaries are rendered with `AiText`.
- **Life events:** a short timeline (newest first) with kind icon, date and title; edit or delete from each row's menu.
- **Sections** as cards in PRD order: "From your data" (fact list), "Summary" (with "Updated by AI · 2 days ago" or "Edited by you", and "History"), "My notes" (autosave, labelled "Only you write this; PLOS treats it as true").
- **History:** side panel / sheet listing revisions (author, time, reason) with "Restore this version".
### 14.4 Journal (`/journal`)
- **Reading width (720 px).**
- **From 1024 px** the recent days are a 280 px list beside the day (§8.30), with the open day marked; below that they follow the day. The day is in the URL (`?item=YYYY-MM-DD`; none = the day the page was opened on, so midnight never changes the day being written) (V2 Phase 1, 22 Dec 2026).
- **Order:** day navigator (§8.25) → Daily entry card (One Thing + done, What I did, What pulled me off track, Mood, Energy; autosave) → Journal card (rich text, autosave) → recent days list.

### 14.4a Planning (`/planning`)
- **Mockup layout (9 Dec 2026, ADL #51):** eyebrow "DAILY PLANNER", h1 and "Plan your time around what matters", actions New block (primary), Re-plan with AI, More. A date bar card holds the day navigator and "DAY PRESET" segmented control. The timeline sits in a "Schedule" card with the day's time range; blocks are rounded cards, focus types in `accent-soft`, the current block outlined in `accent` with a "Now" tag, and the now-line glows. Side column: Day at a glance (hero card: blocks done as a count-up and one segment per block, the current block), Unscheduled today ("All set" when empty), Focus blocks. The proportional timeline, drag-to-move and overlap lanes stay (the mockup's plain list would lose them).
- **Header:** title + day navigator (§8.25) + work-mode segmented control (WFH / WFO / Sat / Sun) + "Re-plan with AI" (secondary) + "New block" (primary).
- **Desktop:** two columns:
  - Left (2/3): the day timeline (§8.26), from 6:00 AM to midnight, scrolled to the current time on open.
  - Right (1/3): an "Unscheduled today" task list. Tasks can be dragged into free slots or moved with "Schedule" in each row's menu.
- **Mobile:** the timeline is full width. The unscheduled tasks sit in a sheet opened by a "Tasks (N)" button; tapping a free slot offers "Add block / Schedule a task".
- **Re-plan review:** a full-height sheet (mobile) or side panel (desktop) showing the before/after comparison, a checkbox per change, and "Apply selected" (primary) / "Discard" (ghost). If the AI is unavailable, the panel offers "Fill free slots with Today tasks" (rule-based) instead.
- **Templates:** edited in Settings → Profile & routine, using the same timeline component for a single generic day per work mode.

### 14.4b Plan your day (`/today`)
- **Full screen** (no sidebar), reading width 720 px, shown on the first open of the home page each day until finished or skipped (FR-PLN-10). "Skip for today" (ghost) sits in the header.
- **Morning brief card** at the top: greeting and date, day type, the AI-written summary when there is one (2–3 sentences, plain text), first fixed commitment, and chips for overdue tasks, habits due and key dates; up to 3 nudge titles.
- **Steps** (progress "Step 2 of 4"): Day type (segmented WFH / WFO / Sat / Sun, the choice shown at once; optional "How long did you sleep last night?") → One Thing (suggestion + text field) → Today's tasks (checkbox rows with an estimate field; quick add with an optional minutes field, and a task added here starts unticked; a skeleton shows while the day loads and while tasks are placed; each row has Edit, which opens the task's details in a dialog, without the Related panel (§8.33): following a link would lose the plan) → Your day (the timeline in review mode, a checkbox per placed task, a "didn't fit" list; blocks can be dragged, edited or deleted, and the tasks are then placed again, keeping what was unticked).
- **Finish:** "Start my day" (primary) applies the ticked changes and opens the dashboard. Back is always available; nothing is saved until "Start my day", except a day-type change, the night's sleep, and edits to tasks or blocks.

### 14.5 Finance (`/finance`)
- **Tabs:** Overview · Transactions · Budgets · Investments & loans · Imports.
- **Overview:**
  - Data freshness line at the top ("CSV imported 2 days ago · Planner synced 12 days ago", plus Import). If the planner sync is older than 30 days, the line uses `attention` and links to Settings → Connections.
  - Stat row: net worth, liquid assets, this month's spending vs plan, emergency fund vs target.
  - Budget vs actual bar chart.
  - Goal funding list (progress bars with target markers).
  - Loans list.
- **Transactions:** read-only table (desktop) / list (mobile) with filters (month, category, class, payment method; business arrives with businesses, 11.2); class shown as a status chip; rows link to the import history. Newer / Older paging.
- **Budgets:** month picker; spending plan and income plan, one row per planned line: planned, actual, difference, progress bar (`attention` when over plan). Below, **Categories**: each category with its class, the plan line it counts toward and, for savings categories, the planner goal it funds (selects that save on change; a class change re-classifies its rows, shown in the toast). An "Add category" row at the end.
- **Investments & loans:** net-worth trend line (with liquid assets), holdings table (value, invested, return %, monthly SIP; planner assets listed under the holdings), loans list. Each loan opens a dialog to enter the EMI and rate once, then a prepayment what-if ("Ends Mar 2029, 14 months sooner, saving about ₹1,20,000 in interest"; nothing is saved).
- **Imports:** import history (source, time, new vs already imported, status chip) + "Import a file".
- **Import** (`/finance/import`) is a full-screen stepper (§9.5) outside the app shell. One file picker takes a Finance Clarity CSV or a Master Planner backup (`.json`); a planner backup has no mapping step and shows net worth, assets, liabilities and liquid assets in its preview ("Already up to date" when it equals the latest planner data).

### 14.6 Businesses
- **List:** cards (grid) with name, stage chip, north-star KPI vs target (sparkline), last 30 days' profit, last activity date. Second-income stat at the top.
- **Detail:**
  - Header: name, URL, status, stage stepper (7 stages, current one highlighted).
  - Two columns (desktop):
    - Left: AI next steps (3 action items with Accept → task), stage checklist, linked tasks.
    - Right: KPIs (chart per KPI + "Enter this week's numbers" form), profit and loss by month, linked projects.

### 14.7 Health (`/health`)
- **Top:** "Today's check-in" card (one-screen form, or a summary with Edit once done). It doesn't ask about sleep, which is asked in Plan your day (§14.4b); a sleep value alone doesn't count as checked in (30 Dec 2026).
- **Below:**
  - Trends: tabs per metric, 7d/30d segmented control, line chart + averages.
  - Medicines: list with today's doses as checkable rows.
  - Checkups: list with next-due dates.
  - Coach suggestions: action items.
- The wellness disclaimer is a permanent `small` line under the coach section: "General wellness guidance, not medical advice."

### 14.8 Relations (`/relations`)
- **Top:** Upcoming key dates (next 30 days).
- **Body:** People list (name, relationship, last contact, "2 open promises" when there are any, "Due to reach out" chip) with "Log contact" as an inline action.
- **Person detail:** Promised, key dates, notes, contact history.
- **Promised** (FR-REL-06): a section of Task rows (§8.4): the open promises, soonest first, with "Overdue" in words, then **Kept** (the last five, each "Kept 2 days ago"). **Add a promise** opens the New task dialog with the person chosen (not offered for an archived person). A ticked row stays for 2 s with Undo; if the keyboard was on it, focus moves to the section. A row opens the task. Empty: "Nothing promised yet. Add what you said you'd do."; all kept: "No open promises."
- **Log contact** asks "Did you keep a promise?" with a check box for each open one, none ticked; left out when there are none. If a tick can't be saved, the contact stays logged, the dialog says which, and offers **Try again** or **Close**.
- **Phone:** the same section on the person's screen, with **Add a promise** as a sheet (title and optional due date); a row opens Tasks. Ticking, adding and logging work offline, and waiting changes show at once. A tick that can't be saved while logging is said on the person's screen. An answer without promises (an older server) leaves the section out.
- **From 700 px** a person opens beside the list (§8.30): the row keeps the name, relationship, last contact, open promises and chip; Log contact, Edit, Archive and Delete person are in the detail. `/relations/<id>` stays a page of its own, for phones and links (V2 Phase 1, 22 Dec 2026).

### 14.9 Learning (`/learning`)
Segmented: Active / Certifications / Completed. Certification rows show exam date and voucher expiry, and the countdown turns `attention` per the PRD thresholds.

### 14.9a Library (`/library`)
Segmented: All / Notes / Decisions / Resources (wraps in the narrow list), then a search field and the items, newest change first: title, kind, date changed and the first line. A decision whose review date has come shows an `attention` "Review due" chip. "New item" opens the form dialog; the Decision type adds its four fields. From the Inbox, "To Library" opens the same dialog filled in with the item's text.
- **An item opens to be read** (§8.30; 2 Jan 2027): beside the list from 700 px, in a sheet on a phone. Under the title: kind, pillar, date changed and "Review due"; **Edit** and **Delete**; a notice when "Don't use with AI" is on; the link, which opens in a new tab; the text by its format (§8.31); for a decision its options, reasoning, expected outcome and review date.
- **Review it** (a decision, before Edit; 2 Jan 2027): primary while the review is due, otherwise quiet. A dialog titled "Review this decision" shows what was expected (and the reason, if it is short) on a sunken panel, then **What happened?** (required), **Would you decide the same again?** (three radio choices, Yes / No / Partly, none chosen at first) and an optional **Review again on** date. Saving closes it, shows "Review saved" and returns the focus to Review it. **Past reviews** below the fields lists them newest first: the date and "Same again: …" as a heading, then the text.
- **Edit** turns the same detail into the form, with **Cancel** and **Save**; focus goes to the title and, after saving or cancelling, back to Edit. Cancel with typed text asks "Discard changes?". A field changed on another device asks which to keep (§9.3).
- **Delete** asks first, then closes the detail and moves the focus to the next row.
- **Saved links** (B-03): a resource's row shows its site name ("example.com") after the kind. From the Inbox, an item that is only a link, or a title line and a link line (the phone's share), opens as a Resource with the link and the title filled in (for a link alone, the title is the site name). Text with a link inside stays a Note, word for word. A link over 2,000 characters doesn't fit the Link field, so that item stays a Note.
- The **Link** field belongs to a Resource. It also shows for another type while it has an error, on the web and the phone, so a link typed before changing the type can't stop the save unseen.
- An item that doesn't exist says "This item doesn't exist or was deleted." in the detail.
- **Files** (B-02, §8.34): a row shows "2 files". The detail ends with the item's files and **Add file**, also while editing; added files upload at once. The new-item form takes files too: after "Add to Library" the dialog stays only while they upload, and if one fails it says so, with **Try again** and **Close**.

### 14.10 Weekly review (`/reviews`)
- **Full-screen stepper:**
  1. Overview (week stats)
  2. Pillars one per screen (8 steps; a progress bar shows "Pillar 3 of 8")
  3. Next week's focus
  4. Proposed tasks (approval cards)
  5. Summary
- **Each pillar step:** AI draft (with sources) at the top in a dashed "Proposed" container, then the score control, Now/Target/Next fields (pre-filled from last week) and a Skip option.
- **History:** a list of past reviews, opening a read-only view.

### 14.11 Approvals (`/approvals`)
Filter chips by type (task, goal, memory, money, health, people) → approval cards (§8.22) sorted by expiry (soonest first) → bulk select bar when items are selected.
- **From 700 px** (§8.30; V2 Phase 1, 22 Dec 2026): the list has one row per proposal (title, type, expiry; a checkbox while selecting). The detail is headed "Proposal 2 of 5" and shows the approval card, then "What it sets": the date, priority, pillar, days, time, notes and so on that the proposal would save. After a decision the next proposal opens.
- **Notes and decisions** (FR-INB-06): the eyebrow reads "New note" or "New decision", and "What it sets" shows the text, other options, reasoning and expected outcome. Approving one on this page shows a success Notice, "Added to your Library: <title>.", with **Open it**.

### 14.12 Chat (`/chat`)
- **Mockup layout (9 Dec 2026, ADL #51):** a "Conversations" column (New chat, the list, Archived chats) separated by a hairline. No chat open: a hero card "Ask PLOS anything." with the radar and New chat. A chat: title with "Your assistant in PLOS" under it; your messages in `accent-soft` bubbles labelled "You"; replies start with the PLOS mark and "PLOS · <persona>"; an empty chat shows "What's on your mind?". The composer is a card with the message on top, the persona select and Send below, and "Double-check important details." under it.
Two panes from 700 px (sessions list 280 px + conversation, §8.30; V2 Phase 1, 22 Dec 2026). The conversation is at reading width, centred. The composer is fixed at the bottom. Personas are shown as a select in the composer, not as avatars or characters. On a phone a "Chats" button opens the sessions in a sheet. An unsent message stays with its chat while you look at another one or another page (until a reload), and one that couldn't be sent comes back there; a toast says so when that chat isn't open. The open chat is kept in the URL (`/chat?s=<id>`).

### 14.13 Settings (`/settings`)
- **Mockup layout (9 Dec 2026, ADL #51):** eyebrow "WORKSPACE PREFERENCES". Left column: Personal setup (About me, Profile & routine, Pillars, Memory), Workspace (Connections, Imports & mappings, System), as Settings groups (§8.28) (V2 Phase 1, 22 Dec 2026). Right column: Account (signed-in email, Sign out, Data & account) and Preferences (Notifications, Single-key shortcuts). Sub-pages use the settings detail template (§7.4a); Memory has a supporting column ("You're in control", related About me).
- Sections listed on the left (desktop) / as a list that opens sub-pages (mobile): Profile & routine (incl. day templates) · Pillars · Notifications (incl. push devices, §8.27) · Connections · Memory · System · Imports & mappings · Data · Account.
- Forms at reading width (720 px).
- **Connections:**
  - List of personal access tokens: name, scopes as chips, allowed origin, last used, Revoke (destructive ghost).
  - "Create token": a dialog (name, scope, allowed origin). The token is shown **once**, with Copy and a notice that it won't be shown again.
  - Planner sync status: last sync time + result chip.
- **System** (`/settings/system`) (V2 Phase 1, 22 Dec 2026): one page with page-level tabs (§7.6), each with its own URL: **System health** (the default) · **Success metrics** (`?tab=metrics`) · **AI usage** (`?tab=usage`) · **AI model** (`?tab=model`). The addresses of the four pages it replaced (`/settings/diagnostics`, `/metrics`, `/ai-usage`, `/ai`) open their tab.
- **AI usage:** read-only table of usage by feature and month (no budget controls).
- **System health** (F10): one Card "Checks" with a row per check (label, what was last seen, and a Status chip: OK = success, Needs attention = attention, Off = neutral). Rows that need attention or are off add a one-line fix hint and, where the fix is in the app, a link to it. Off means "not set up yet", never an error. Below it: job failures in the last 7 days and this month's AI usage with a link to AI usage.
- **Success metrics** (PRD §16, IMPLEMENTATION-PLAN 14.8): a line with the current week of 8 and the date range (or "final results" once the 8 weeks are over), then one Card per area (Adoption, Reflection, AI value, Coverage, Finance, Business, Health, Relationships, Planning, Measured outside the app). Each row: the metric, its target, the current figure in words, a "By week" strip for weekly metrics, and a Status chip (On target = success, Below target = attention, Not enough data and Outside the app = neutral). A row below target links to the page where it can be fixed, where there is one.
- **Memory:** a searchable list with filter chips; each row shows its source link and actions Details / Still true / Pin / Edit / Delete / "Never remember this". "Add a memory" (primary) in the header, and a "Let AI learn from journal" switch (off by default) above the list.
  - A memory that was used says so under its row ("Used 4 times · last used today"), and one with a past has "Earlier versions" (newest first, each with its date and Delete).
  - **Details** (`?item=<id>`; a side panel from 700 px, a sheet on a phone): the text and chips, source, use, last check, for an expiring one the day it will be forgotten, the last five chats that used it, earlier versions, and **Still true** for a memory in use. It has its own loading, error and "doesn't exist" states.
- **Data & account, Restore:** the typed confirmation says before starting: "Everything in PLOS now is replaced by this file, so what you've deleted since it was made comes back. Photos and PDFs added since are removed after a day, and deleted ones can't be recovered. This can't be undone."
- **Danger zone** (Account): separated by a divider at the end; uses Destructive ghost buttons that open typed-confirmation dialogs.

### 14.14 Onboarding (`/onboarding`) and Auth
- **Onboarding:** a full-screen stepper without the app navigation. One task per step. Each import step can be skipped ("Do this later"). It ends on the Board.
- **Auth:** a centred card (max 400 px) on `bg`, product name as text (no illustration), email + password fields, primary Sign in, "Forgot password?" link. The reason banner appears above the card when the user was redirected.

---

## 15. Design decisions requiring approval

| ID | Decision | Recommendation |
|---|---|---|
| DD1 | Theme default | **Dark** (owner decision 9 Dec 2026, ADL #51). The owner's LIGHT preference switches to the light theme; SYSTEM and DARK show dark |
| DD2 | Typeface | System UI stack (no web font) for speed and continuity with the Life-Board |
| DD3 | Pillar colours fixed by the system (owner can't change them) | Fixed, so accessibility and distinct hues are guaranteed |
| DD4 | Mobile swipe gestures on rows | Include, as shortcuts only (right = done, left = snooze) |
| DD5 | Capture as the centre tab on mobile | Yes; it's the most frequent action after checking the Board |

---

## 16. Governance
- New UI needs are solved with existing tokens and components first. A new component or token needs: a rule for when to use it, both themes, all states, and accessibility notes. Add it to this file in the same change.
- **Not allowed:** colours, sizes, spacing, radii, shadows or durations written directly into a component instead of using a token.
- Each release is checked against §13 (accessibility) and §10 (states) for every new or changed screen.
- The Android app (§17) follows the same rules. A token or component is never added for one client only: it's defined here once and built on both.

---

## 17. Android app (R3, PRD §7.22)

The Android app uses this design system unchanged: the same tokens, components, text, states and page layouts (the Mobile column of §12 and the mobile notes in §14; from 700 dp, the tablet layouts in §17.1). This section lists only what differs on a native screen.

### 17.1 Same system, native parts
| Topic | Rule |
|---|---|
| Tokens | Generated from the web app's token file, never retyped. Dark by default (DD1); light when the owner's theme is LIGHT |
| Typeface | Roboto, the Android system font (§4.1). Tabular figures where numbers are compared |
| Components | Native versions of §8 with the same names, variants and states. Dialogs, sheets and menus use the platform's modal behaviour, so focus stays inside them and returns to the opener |
| Navigation | §7.3 as written: bottom tabs **Board · Today · Capture · Chat · More**; More lists the §7.1 groups |
| Android Back | Closes the top layer first (menu, sheet, dialog), then goes back one screen. From the Board it leaves the app |
| Typed text | Closing a sheet with something typed in it (Back, swipe, backdrop) asks "Discard changes?" (§8.15), in edit and add sheets alike |
| Search | The app bar's search button opens a full-screen search with the palette's "Go to", "Create" and results (§7.4). Keyboard shortcuts (§7.5) don't apply |
| Tooltips | Long-press on an icon-only button shows its name |
| Refresh | Pull down on any screen except Chat; offline it says so |
| Keyboard | Sheets and screens make room for it: the focused field and the main button stay visible |
| Large screens | From 700 dp (V2 Phase 1, 22 Dec 2026): Tasks and Approvals show the list and the open item side by side, and the Board has two columns. Other pages stay at most 720 dp wide, and sheets 560 dp, centred. The bottom tabs stay. Turning the tablet or resizing the window keeps typed text and the open item |
| Touch targets | At least 48 × 48 dp |
| Motion | §11.2 |
| Charts | §8.11, including the text summary and "Show as table" |

### 17.2 Saved data and sync
The app always shows what it has. It never blocks a screen because the phone is offline.

| Situation | Pattern |
|---|---|
| Saved data on screen, refreshing | Content stays; a small spinner next to the region title (§10.1) |
| Offline | Page banner: "You're offline. Showing what was saved {time}." Changes that work offline stay enabled |
| Online-only action while offline | Disabled, with "Needs a connection" as its hint. Never hidden |
| A screen never opened online | Empty state: "Connect once to load {items}." |
| Changes waiting to be sent | A chip in the app bar: sync icon + count ("3 waiting"). It opens **Sync** |
| A row with a waiting change | A small `ink-muted` clock icon after the title; accessible name "Waiting to sync" |
| A change the server refused | Page banner: "{n} changes need your attention." + **Review**, which opens **Sync issues** |
| Everything sent | The chip disappears. No toast |
| A waiting change whose item was deleted elsewhere | The change is dropped; toast: "Not sent: "{label}" was deleted elsewhere." |

- **Sync** (Settings → This phone → Sync): last synced time, number of changes waiting, **Sync now** (primary), and a link to Sync issues.
- **Sync issues:** a list. Each row says what the change was ("Journal for 6 Dec", "Task: Renew passport") and why it wasn't accepted ("This changed on another device", "This item was deleted", or the field error). Actions: **Keep mine**, **Keep the server's** (ghost), **Discard** (destructive ghost, with a confirmation dialog because it can't be undone). An edit that clashes only in some fields is saved except for those; the row asks about them alone. Empty state: "Nothing needs your attention."
- **Page banner priority on Android:** Offline > Session > Sync issues > AI paused > Update available > Stale data. "Update required" (§17.5) is a full screen, not a banner.
- **Signing out with changes waiting:** a confirmation dialog: "{n} changes haven't been sent yet. Signing out will discard them." **Stay signed in** (primary) and **Sign out anyway** (destructive ghost).

### 17.3 Journal
- The journal document is shown as written on the web: headings, lists, bold, quotes.
- The phone edits paragraphs, headings, bullet and numbered lists, and bold.
- A block the phone can't edit (anything else the web editor produced) is shown read-only with a hairline on its left, and is saved back untouched. Formatting made on the web is never lost by opening the entry on the phone.

### 17.4 Notification permission
§8.27, with Android's wording:
- Asked only after a notification type is turned on. First the inline notice ("Allow notifications on this phone to get reminders. You can turn them off anytime."), then Android's own dialog.
- Denied: "Notifications are blocked on this phone. Reminders will go to your email." + **Open Android settings**.
- The device list shows the phone as "Android app · {model}" with the same status chip, "Send test" and "Remove".

### 17.5 Updates
| Where | Pattern |
|---|---|
| Board | Inline notice (`accent-soft`) above the first section: "Version {name} is available." **Update** (primary, small) and **Later** (ghost). Later hides it until a newer version exists |
| Settings → This phone → About | Rows: "Version {name} (build {code})"; "Check for updates" (button, with a spinner while checking); the result ("You're up to date", "Version {name} is available" + **Update**, or "Couldn't check for updates"); "What's new" as plain text |
| Downloading | The button becomes a progress bar (§8.10) with the percentage and **Cancel**. A failed download shows an inline error and **Try again** |
| Ready to install | Android's own "Update this app?" dialog follows. The first time, an inline notice explains the one-off Android setting: "Allow PLOS to install updates." + **Open Android settings** |
| Checksum mismatch | Inline error: "The download didn't match the published file, so it was removed. Try again." |
| Can't install in the app | "Open download page" (ghost) opens the release in the browser |
| Update required | Full screen, no tab bar: "Update PLOS to keep syncing." One sentence: "Your saved data is still here, and your changes will be sent after the update." **Update** (primary) and **View saved data** (ghost) |

No celebration after an update. The next launch shows nothing special.

### 17.6 App lock
- Settings → This phone → App lock: a switch, off by default. Turning it on asks for the fingerprint or face once.
- Locked: the PLOS mark, "Unlock PLOS", and **Unlock** (primary). No data is visible behind it, and the app switcher shows the lock screen.
- It locks when the app opens and after 5 minutes in the background.
- If the phone has no fingerprint or face set up, the switch is disabled with "Set up a screen lock in Android settings first".
- Turning it off asks for the fingerprint, face or PIN once. If the phone's screen lock was removed while app lock is on, the lock screen says so and offers **Sign out**, so the owner is never locked out.

### 17.7 Share into PLOS
- Sharing text or a link to PLOS opens the Capture sheet (§14.3) filled in, with **Capture** (primary). It works offline.
- Sharing a `.csv` file opens the import wizard at its preview step (§9.5). Offline: "Importing needs a connection. Share the file again when you're online."
- Sharing pictures (JPEG, PNG, WebP) or PDFs, one or several, opens Capture with the files listed under an optional text, without the keyboard: a small preview for a picture, a document icon for a PDF, then the name, the size and **Remove**. With no text, the first file's name is the item's text. In a share that also holds a CSV, the pictures and PDFs are captured and the CSV is named as left out ("CSV files are imported on their own. Share it by itself.").
- **Add file** (secondary, every Capture sheet) picks pictures and PDFs with Android's picker, several at once. Offline it is switched off with "Needs a connection".
- **Refused before upload**, with the reason, as a notice in the sheet (a toast when nothing in the share can be kept): another type, HEIC included ("Use a JPEG, PNG or WebP picture, or a PDF."), a picture over 5 MB, a PDF over 10 MB, an empty or unreadable file, more than 10 files.
- **Offline with files:** "Files need a connection. Nothing is saved yet: keep this open until you're online, or remove the files to capture only the text." **Capture** is switched off; the text and files stay.
- **Saving:** the item first, then the files one after another, with a progress bar and "Uploading file 2 of 3" (announced politely) and **Close**. Each row says "Waiting", "Uploading…", "Saved" or "Not uploaded", the last with the reason and **Try again**. "Saved" means the server answered that it has the file. When all are saved the sheet closes with "Captured to Inbox". Closing earlier asks first.
- **One share at a time:** a share that arrives while a sheet is open waits ("Another share is waiting. It opens after this one."), so nothing typed is replaced. The sheet stays when you leave the app and come back.
- **A share is taken once:** if Android has closed the app and it is opened again, from Recents or by itself, the old share doesn't come back. What was shared but not yet captured is shared again by hand; a new share of the same file is taken as any other.
- **In the Inbox:** a row says "2 files" and opens the item, with its files (name and size); tapping one opens it in the browser or viewer. Offline the names show, "Opening a file needs a connection." An item with files can't be turned into a task or project ("An item with files can't be turned into a task or project."), and deleting it says its files go too.

### 17.8 Home-screen widget
- One size (4 × 2 cells). `surface` background, `radius-lg`.
- Line 1: eyebrow "ONE THING" and its title (2 lines at most), or "Plan your day" when none is set.
- Line 2: "{start}–{end} · {block}", then "Then {time} · {block}", then "Updated {day}, {time}", in `ink-muted`. It never says "now": Android redraws it only when the app or its background task runs.
- Tapping anywhere opens the Board. No buttons in the first version.
- It shows what was last synced; no money amounts, health values or names (FR-NOT-03 applies to anything visible outside the app).
- **Titles hidden** ("Open PLOS to see your plan") while app lock is on, unless the owner turns on "Show titles on the home-screen widget" (Settings → This phone; owner decision 22 Dec 2026).
- When the session ends, also remotely, it shows only "Open PLOS to sign in".

### 17.9 Settings on the phone
Settings (§14.13) gains one group, **This phone**: Sync (§17.2), App lock (§17.6), About (§17.5). "Single-key shortcuts" isn't shown.

### 17.10 Accessibility on Android
- Every control has a TalkBack name, role and state; values are part of the name ("Health score 7 out of 10, up 1").
- Text follows Android's font size setting up to 200% without clipping; rows grow taller rather than cutting text off.
- Swipe actions on rows (§11.1) always have a button or menu equivalent.
- Toasts, sync status changes and "Draft ready" are announced politely.
- Checked by hand with TalkBack for J1, J2, J4, J5 and J7 before a release (§13).

### 17.11 Capture and long notes
- **Capture:** a text area that grows with the text, then scrolls inside. Enter starts a new line; **Capture** saves. Up to 100,000 characters, offline too. Over the limit it says so, with how much is over, and keeps all of it: a paste is never cut.
- **A long note** (over 500 characters): its row ends with "…" and opens a sheet headed "Captured {day}" with the whole text, drawn as it is scrolled, and **Park** (or **Move back to New**) and **Delete item** under it with "A long note can't be turned into one task or project." In the row's menu **To task** and **To project idea** are switched off with that reason; **To Library** works (§17.13) and is also in the sheet. An item already turned into something else (opened from Related) offers only **Delete item**.
- **Offline:** a note opened before shows in full. One that wasn't shows its start and "The rest needs a connection." A note captured on this phone and not yet sent always shows in full.
- **Delete:** the confirmation says "This deletes the whole note." ("… and its files." when it has any, §17.7), then "This can't be undone." and the chat sentence of §8.15.
- **Sync, Sync issues and notices** name a waiting change by at most the first 80 characters of the note.

### 17.12 Search
- **Opened from** the search button in the Board's app bar, and **Search**, the first row of More. A full screen with a back arrow; the field has the focus and the keyboard is up. **X** clears the text.
- **Order:** before two characters, **Recent searches**, then **Go to** (every page) and **Create** (Capture). While typing, **Go to** and **Create** show only what matches, followed by the results.
- **Results:** asked for 250 ms after typing stops, at two characters or more. One card per kind, under the web's headings and in its order. A row has the kind's icon, the title, the matching text, a mark when it is finished or archived, the pillar's dot and, when the app has no screen for it, an "opens the website" icon. A kind the app doesn't know has a neutral icon and still opens.
- **Opening:** an Inbox result opens that item (a short one in a sheet with its actions); a journal result opens that day; a Library result opens that item (§17.13). A task or goal result opens its page.
- **States:** searching (skeleton), "No matches.", "Some results are missing." above the results, and a failure with **Try again**. Offline: "Search needs a connection." with the recent searches, and **Go to** and **Create** still work. TalkBack hears the number of results.
### 17.13 Library
- **Reached from** More → Library (under Reflect, as on the web), a search result and any `/library?item=<id>` link. It has a back arrow.
- **List** (§14.9a): the sentence under the title, **New item**, the tabs All / Notes / Decisions / Resources (scrolling sideways when the text is large), the search field, then rows with the title; kind, site name (resources), number of files and date changed; and the first line of the text. "Review due" chip and the waiting clock at the right. **Load more** as on other lists (offline: switched off, "Needs a connection").
- **Search:** online the server searches; offline what is saved on the phone is searched and a notice says so, and that a long item not opened yet is searched by its start.
- **Reading** (§8.30): a sheet on a phone, beside the list from 700 dp. Kind, pillar, date changed, "Review due"; a notice when "Don't use with AI" is on; the link, which opens in the browser; the text by its format (§8.31, code in Android's monospace font, **Show original**; a long formatted note shows its first 100 lines and list items, then **Show more** adds 200 at a time); a decision's fields, review date and past reviews (a decision is reviewed on the web); **Files** (§17.7); **Related** (§8.33, read only: linking is on the web; a row opens in the app). **Edit** and **Delete** are under it.
- **Only the start on the phone** (a long item never opened): the start, then "The rest needs a connection." **Edit** is switched off with "Editing needs the whole text, which needs a connection."; Delete still works.
- **Editing** turns the same view into the form, with **Save** and **Cancel**. Unsaved text is asked about ("Discard changes?") on Cancel, Close, Back and choosing another item. A field also changed elsewhere asks which to keep (§9.3). Saving, adding and deleting work offline.
- **Delete** asks first; files go with the item.
- **New item** and **To Library** are a sheet with the web's fields (Type, title, link for a resource, text, the decision's fields, Pillar, Don't use with AI).
- **To Library** is in an Inbox item's menu, its sheet and a long note's sheet. It needs a connection and an item already sent ("Needs a connection" / "Waiting to sync"). The sheet reads the whole item first, then fills in the form as on the web (§14.9a); the item's files go with it.
- **Not on the phone:** adding files to a Library item, and linking or unlinking.
