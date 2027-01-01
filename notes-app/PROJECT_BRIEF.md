# Project brief: personal notebook · flowing pages

**Status:** replacement for v1 and the v1.1 page-canvas plan. App only. Start at step 1 below. Follow the standing rules in AGENTS.md. Work on one requested step, commit it, give the manual checks, then stop.

## 1. Goal and decisions

A private notebook for learning, school, research and ideas. One owner, one account, laptop, phone and tablet. Keep the installable web app. Use the existing free-tier stack. Do not build handwriting recognition, an AI organizer, shared workspaces, a store or a template marketplace.

| Area | Owner decision |
| --- | --- |
| Typing | Tap anywhere to focus. Type in reading order on ruled lines. No movable text boxes. |
| Pictures | Movable and resizable. Wrap by default; allow a deliberate free overlay. |
| Code | Detect fenced input and confident code pastes. Allow manual conversion and correction. No insert-code button. |
| Formatting | Selection popover, keyboard and Markdown shortcuts, and a hidden menu. No permanent toolbar. |
| Appearance | Use the reference for arrangement only. A Light / Dark toggle controls the whole interface, including login. Keep the note paper warm in both modes. |
| Covers | Choose a cover during creation. The gallery follows the selected mode. Use original monochrome designs. |
| Pages | Reflow in both directions up to an explicit page break. Stack on laptop. Flip one page at a time on phone/tablet. |
| Order | Rebuild the editor first. Finish functional work including ink. Redesign the surrounding UI last. |
| Pen | Write anywhere on the page with a stylus, independently of the typing cursor. |

**Assumptions and approval:** the supplied brief describes the current app, not a verified checkout. Step 1 checks it. All unconfirmed implementation choices, dimensions, defaults and test fixtures below are proposed assumptions, not claims about the repo or new owner decisions. Confirm schema changes with the owner before coding them, as AGENTS.md requires. Resolve incompatible findings before proceeding.

**Current baseline to preserve:** steps 1–9 of the old plan are reported complete. The old step 10 is under hand testing on branch page-canvas. It stores fixed sheets with positioned text, image and code blocks. Preserve all content and the working picture interaction. Do not finish the old text-box model or build ink on it. The old RLS checks reportedly pass; rerun them, do not assume coverage of new paths.

## 2. Stack and repository

React, Vite, TypeScript, plain CSS, existing Tiptap/ProseMirror extensions, self-hosted @fontsource fonts, Supabase Postgres/Auth/private Storage, vite-plugin-pwa. Reuse installed versions and the existing package manager. No paid pagination service, cloud editor, inference API or new backend. Keep dependencies small. Test the installed editor on real mobile browsers before committing to pagination.

Keep the current paths. Create only files needed for the requested step. Do not move working files merely to match this map.

```text
notes-app/
├── AGENTS.md, PROJECT_BRIEF.md, README.md
├── .gitignore, .env.example, index.html, package.json, vite.config.ts
├── public/icons/                  PWA icons: 192, 512, maskable
├── src/
│   ├── main.tsx, App.tsx          entry, auth gate and navigation
│   ├── lib/                       supabase.ts, position.ts, editor helpers as needed
│   ├── api/                       notebooks.ts, topics.ts, notes.ts, images.ts, page API
│   ├── pages/                     login, bookshelf, notebook/topic, editor
│   ├── components/                paper, topic cards, search, sheets, menus
│   ├── styles/                    tokens, paper and responsive layout
│   └── types/                     row types and versioned document types
└── supabase/migrations/           numbered lowercase SQL files
```

Keep Supabase access in the API layer. Co-locate tests with the logic they exercise. Keep the existing dev, build, lint and typecheck scripts. Use the project's existing tests. No new CI or separate ML repo here. Secrets stay in ignored .env files. The example lists variable names only: VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY. Never expose a service-role key to the browser.

## 3. Screens and navigation

```text
Login → Bookshelf → Notebook → Topic → Subtopic → Note
                   ↘ root-level note       ↗
Bookshelf → New notebook sheet → Notebook
Bookshelf → Search overlay → Note → Back to results
Bookshelf → Settings → Sign out → Login
Notebook / topic / note → contextual menu → return to same location
```

- **Login:** Keep the existing form arrangement. The reference is for layout only, not a dark background. Keep email, password and Sign in in that order. Place a compact, labelled Light / Dark toggle outside the form. No sign-up. Show a concise error and retain the email after failure. Route signed-in users past login. Keep private data out of the logged-out view.
- **Bookshelf:** use the selected theme. Keep the reference arrangement: two cover tiles per row on a phone; add columns as space permits. First tile: dashed grey outline, plus, “New notebook”. Show the title once, last edit time and a small menu trigger under each cover. Search and settings are icons with accessible names. No bottom tabs. An empty shelf needs only the creation tile. If an edit time is unknown, omit it rather than displaying an invented date.
- **Create notebook:** bottom sheet on phone, centered dialog on laptop. Name, cover gallery, selected checkmark, Create and Cancel. Start with an empty name and a neutral default cover. Disable creation for whitespace-only names. Keep name and selection on errors. Open the new notebook on success. Escape or Cancel makes no row. One paper size; no size selector or paper shop. Lined is the default.
- **Notebook and topic:** show book-style child topic cards, then manually ordered notes for the current level only. Use a breadcrumb and back action. Keep root notes valid with no topic. Expose create, rename, move and delete through existing context menus where applicable. The notebook menu includes cover change and default font. Topic moves must reject cycles and cross-notebook parents. Confirm destructive actions with the affected contents visible. Never silently cascade a populated topic.
- **Ordering:** insert at the top, between any two notes or last. Keep ordering independent of timestamps. Use the midpoint between neighbors, with edge positions outside the range. Rebalance only the affected sibling list when precision runs out. Keep a stable tie-breaker. Note moves update topic and position together.
- **Search:** open over the shelf or notebook using the search icon. Search the owner's titles and plain text, not serialized JSON. Show the notebook/topic path for each match. Close returns focus to the icon. Opening a result and going back restores query and scroll. Empty state: “No matches” only after a query.
- **Settings:** account email here only, sign out, existing app preferences and the same Light / Dark toggle as on login. No email in headers. Book-specific settings belong to the book. Preserve the current per-user browser font preference; scope it by notebook too. Do not promise cross-device font sync.
- **Note:** open straight onto paper. Back arrow in the upper safe area, not behind a gear. Return to the originating list or results, with a notebook fallback for a direct link. The note menu holds move, position, delete, paper type, page operations, photo input, formatting, undo and redo. Explicitly save before leaving. A failed save keeps the draft and offers retry. Do not silently discard a failed edit.

## 4. Writing model

### One logical document per note

Keep Tiptap. Use one logical rich-text stream, with a first-page title, ordinary paragraphs, headings, subtitles, lists, checklist items, code regions and explicit breaks. Use JSON, not HTML, as the editable text format. A paragraph or code region is a semantic editor node, never a draggable box. Keep a stable logical position for the selection across layout changes.

The title is an editable heading on the first sheet, not a floating object. Save it to notes.title. Clearing it produces an empty title with a display-only “Untitled” fallback. Do not duplicate the title in the body. Long titles wrap without hiding the body.

Tap a word to place the caret there. Tap a gap to use the nearest valid insertion point on that sheet. Tap below the last line to continue at the end. A blank sheet starts at its first line. Do not insert empty lines, whitespace or coordinates merely to reach the tap. In typing mode a tap never draws.

### Flow and page identity

Assumption: retain the actual existing page units and margins. If the checkout has no fixed size, use 800 × 1100 logical units. Keep the same logical sheet geometry on all devices. Scale the view, not the saved coordinates. Do not change page size when a keyboard opens.

- Store a logical flow as ordered sections. A manual break starts a new section on a new sheet. Automatic page boundaries are layout results, not saved newline characters. Store stable section and sheet IDs. Keep sheet order separate from note order.
- Measure using the loaded local fonts and the real content width. Place complete lines on available rules. Reserve whole line multiples for larger headings and images. Keep a heading with its first body line where possible. Split long paragraphs, lists and code at line boundaries without duplicating text, list markers or indentation. Wrap exceptionally long tokens visually without changing their stored value.
- Recompute from the first changed line through the end of the affected section. Adding text pushes overflow forward. Deleting pulls it back. Never pull content across a manual break. Reuse sheet IDs by section and ordinal. Add sheets as needed; retire only empty automatic tail sheets with no attached content or paper override. Preserve intentional empty sheets.
- A section always starts on a fresh sheet. A pinned section has exactly one fixed sheet. Text added beyond its capacity goes into a separate continuation section, not another sheet inside the pin. “New page” inserts a manual break at the caret. Removing a break joins adjacent flows. “Delete page” previews the exact affected text and images, asks for confirmation and removes that range only. Never delete an inked or pinned sheet as a side effect of reflow. Keep one editable first sheet.
- Keep one logical selection and undo history. Prefer one editor view with derived page boundaries. Do not create independent text editors per paragraph or persist multiple copies of the same paragraph. Avoid resetting the editor on every key. Defer structural repagination during IME composition, then restore the caret by logical position. Do not split a grapheme or lose selection on paste, backspace or undo.
- Build a local proof before committing to a rendering technique. Start with a single editable surface and non-persisted layout decorations for sheet boundaries. Measure the same content in an offscreen layout at the same width. Map visible line ends to logical document positions. Verify that the measured ranges match the rendered ones. If the single-surface approach fails, reassess before adding a second editing surface. Test long paragraphs, cross-page selection, phone keyboards and font loading. If the approach clips, duplicates or loses content, stop. Do not ship an untested page renderer or replace the editor with screenshots. A temporary continuous view is acceptable for the proof only.

### Images: two modes, one original

Keep camera, picker, paste and desktop drop. Preserve the original bytes. Place the image at the caret or nearest valid drop point. Use the existing drag and corner resize gestures, with touch handles visible only on selection. Preserve aspect ratio, keep the image inside the content area and store a note_images ID, not a URL. Fetch short-lived signed URLs only for display.

**Wrap (default).** Attach to a logical text position, not a sheet number. Dragging changes that anchor and the horizontal placement. Snap to the nearest rule. Let text run down the wider side if it has room for at least 18 average characters. Otherwise reserve full lines above and below the image. If it will not fit vertically, move it to the next sheet. Never split an image. Avoid overlapping wrap regions. For a crowded line, place the next image below the first. Measure and render with the same exclusion area.

**Float (explicit).** Keep the picture fixed at page coordinates, above text, with no wrap. It can obscure writing. Offer “Wrap text” and “Float over text” in the selected image menu. In typing mode, taps on the image select it; the keyboard or a tap outside it can still reach adjacent text. Switching back to Wrap anchors it at the nearest text position. Do not upload a second copy.

**Trade-off:** a picture cannot stay at the same physical spot, follow a paragraph that moves to another page and never cover text. Wrap follows the writing. Float preserves placement. For a floating picture, apply the same fixed-sheet rule as ink below. Explain this before switching. Never silently convert a floated photo to a wrapped one.

### Code without an insert action

- **Typed:** recognize three backticks at the start of an otherwise empty line, optionally followed by a supported language name, then Enter. Start a code region. A closing fence on its own line exits to prose. Keep inline backticks in ordinary prose. Do not classify arbitrary keystrokes as code.
- **Pasted:** preserve rich text and image paste paths. For plain text, recognize complete fenced sections first. Keep any surrounding prose. Otherwise require several lines and at least two independent strong signals, such as a function definition plus indented statements, or a SQL clause plus its matching query structure. A single line, a URL, an equation, a numbered list and prose about Python stay plain. Do not trim indentation or rewrite source. Paste inside existing code inserts literal text.
- **Language:** honor an explicit supported label, otherwise guess locally from a small supported set such as Python, SQL, JavaScript, TypeScript and shell. Reuse the installed highlighter. On low confidence use unhighlighted monospace. Never send notes to a classifier or execute pasted code.
- **Correction:** on code selection, show Copy, Language and Convert to text. Selection of ordinary text offers “Format as code”. Allow plain text and manual language choice. Keep a manual choice when editing or reopening. Auto-conversion is one undoable edit. Preserve line breaks, tabs, spaces and copied source. Reopen a long code region across sheets and copy the complete region once.
- **Appearance:** use a local monospace face, dark ink, neutral grey emphasis and the same parchment. No permanent code controls. Avoid colour-only distinctions.

### Formatting, history and saving

| Access | Use | Trade-off |
| --- | --- | --- |
| Selection popover | Bold, italic, underline and More. Place clear of the selection and phone keyboard. Dismiss on collapse or outside tap. | Fast for a selection. It must not fight native copy/paste. Use the menu if space is tight. |
| Keyboard | Ctrl or Cmd with B, I, U, Z and Shift+Z. Respect platform undo/redo and the active editor. | Fast on laptop, not discoverable on a phone. |
| Markdown shortcuts | Heading, subtitle, bullet and checklist prefixes at the start of a line. Undo restores literal input. | Useful for frequent typing. Never apply inside code or mid-sentence. |
| Hidden menu | All formats, selection font, paragraph style at the caret, undo and redo. Preserve selection during menu actions. | Extra tap, but reachable without selecting words or remembering shortcuts. |

Retain existing rich marks, headings, subtitles, bullets, checklist states and font choices. No slash palette or persistent row. Group each paste, image move, resize, mode switch, manual break and pen stroke as one undoable operation. Reflow is not an extra history entry. Undo and redo work across sheet boundaries in the open note. They do not promise history after a reload.

Debounce saves after edits. Flush before changing notes, leaving or signing out. Keep the newest draft if an older save finishes late. Show a saving/error message only when needed. Keep the editor open on failure. A stale device must not overwrite a newer revision. Preserve the local draft and require a choice before replacing it. Do not promise offline editing or background sync.

### Future stylus layer, planned now

Keep a transparent drawing surface aligned to each sheet. Store strokes by stable page ID in doc.ink. Each stroke needs a stable ID, ordered logical x/y points, optional pressure and a width. Use Pointer Events and pointer capture. Transform from screen coordinates back into sheet units. Use constant width when pressure is unavailable. Prefer native drawing primitives; consider perfect-freehand only if smoothing is needed.

- In typing mode, touch places the caret or flips a page. In pen mode, draw anywhere inside the paper, including margins, without creating text. Use a quiet mode toggle in the note menu. Offer finger drawing deliberately, not by default. Reserve edge gestures or page controls for navigation. Ignore extra touches while a pen is down. Do not promise perfect palm rejection or hardware-specific features.
- Draw over text and pictures. Keep the ink layer out of pointer handling while typing. Undo a stroke as one action. Preserve it through resize, reload and page turns. Do not turn strokes into searchable text.
- **Fixed-sheet rule (my suggestion):** when the first ink stroke or floating image is committed, pin that sheet. Split the flow at its current start and end, keeping the sheet ID and its exact content. Earlier changes may add or remove preceding sheets, but cannot send text onto the pinned sheet. Changes on the pinned sheet may overflow to a continuation immediately after it; never move the ink or overlay. Do not pull text back from the next independent section. Preserve the original manual breaks. An empty pinned sheet stays visible. If a floating image is dropped on a sheet, pin the target. Refuse to join across a live pin. A manual page deletion that contains ink must identify the affected strokes in the confirmation. Removing the last pin keeps the boundaries until the owner joins them deliberately. Undo the initial pin with its creating action.
- **Limit:** a physical annotation is not a semantic link. Editing the annotated words can still move them under the ink. Warn before editing the text of an inked sheet. Do not promise that a handwritten arrow will track a specific word. Test this on actual Apple Pencil and Samsung S Pen devices if available; touch simulation alone cannot verify pressure or rejection.

## 5. Layout, visual design and distraction budget

### Paper on every device

- **Laptop:** center stacked portrait sheets in one vertical scroll. Use a subtle seam between sheets, not white gaps, cards or a desktop sidebar. Follow the caret through overflow. Keep page width bounded so lines are readable.
- **Phone and tablet:** one sheet at a time, including tablet landscape. Swipe left for next, right for previous. Start a turn only after clear horizontal intent. Do not steal selection, vertical scrolling, drag handles, native back gestures or active pen input. Keep accessible next/previous actions in the page menu. Do not wrap from last to first. A swipe alone never creates a page.
- **Small screen:** fit the paper width. If the text is too small, allow magnification and panning within the current sheet rather than repaginating it. Keep controls at least 44 CSS pixels even when the sheet scales. When the keyboard opens, scroll the caret into view. Preserve selection, current sheet and zoom through rotation. Do not resize ink coordinates.
- **Assumption:** choose the layout by available width and input, not device name alone. Start with stacked pages at 1024 CSS pixels or wider with a precise primary pointer. Keep a touch-first tablet in flip mode. Check narrow laptop windows and mixed-input devices. Revisit thresholds after hand testing.
- **Motion:** use a short slide on touch, about 160 ms. Disable movement when reduced motion is requested. A page curl is optional later polish. No two-page spread in this build.

### Light and dark modes

The toggle changes the interface immediately without changing layout, navigation, form values or the current selection. Apply one choice across login, bookshelf, notebook, topics, search, settings, dialogs, menus and the cover chooser. Do not force a theme change on sign-in or sign-out. Keep the note page parchment in both modes. Theme the menus opened over it; keep the back arrow and menu trigger readable against paper. Do not add a theme control to the writing surface.

**Proposed default:** start in Light on first use. Save the explicit choice locally on the device so it is available before login and after reopening the PWA. Apply it before first paint to avoid flashing the other theme. If storage is unavailable, keep the choice for the current session. No account sync or schema change. Give the toggle an accessible name and current state. Make it keyboard and touch operable.

### Visual tokens

| Role | Light | Dark |
| --- | --- | --- |
| Login, shelf and navigation | #ffffff | #151515 |
| Secondary surfaces | #f3f3f3 | #262626 |
| Main, secondary text | #171717, #575757 | #ffffff, #bcbcbc |
| Borders, focus | #d5d5d5, #141414 | #505050, #ffffff |
| Primary action, label | #171717, #ffffff | #ffffff, #171717 |

Paper tokens are shared. Use one --paper variable. Reuse the exact current aged tone. Fallback only: #e8d4ae. Use #26221d for ink, black at 15% for rules and 24% for the left margin.

Apply paper to the entire note route, including root backdrop, safe areas, overscroll and spaces between pages. No white or dark flash during loading, flipping or keyboard resize. Keep browser theme colour consistent where supported. Return to the selected theme outside the note. Use a subtle CSS-only grain from low-opacity neutral gradients, no image downloads. Remove grain if it reduces contrast or slows scrolling. No warm accents outside the paper.

Use an existing local sans for chrome, a readable local serif for body and the installed mono for code. Prefer a simple serif over a cursive default. Preserve the book-wide font choice. Assumption for an 800-unit sheet: body 36 units, baseline interval 52 units, left margin 64 units, title 54 units. Scale these ratios to the actual geometry. Align the baseline, not the top of the line box, to the rule. Check descenders, accents and bold text on each font. A heading can span two rules. Reserve enough rows for the title. Never clip tall glyphs.

Keep lined, grid, dotted and blank choices per sheet. Use CSS repeating gradients, a left margin on lined paper, grid intersections or dots at the same interval, and no marks on blank. Preserve the same underlying text spacing across paper styles. New sheets inherit the preceding style; a deliberate override stays with its sheet.

### Distraction budget

**While writing:** the paper, content, caret and a compact back arrow. A quiet menu trigger in the opposite corner. Page count appears briefly after a flip or in the page menu. A failure or unsaved state is visible until resolved. On selection only: a small popover or picture handles. In pen mode only: a visible way to exit pen mode.

**Hidden:** formatting row, block controls, page thumbnails, persistent page count, navigation tabs, account details, sidebars, decorative labels, empty text prompts, floating add buttons, permanent copy buttons and success toasts. No heading saying “Edit note”. A blank sheet is enough.

Use readable contrast and visible keyboard focus. Keep screen-reader names for icon actions. Preserve native selection and keyboard navigation. Do not make an essential action depend on a swipe, hover or long press.

### Original cover system

**Assumption:** the owner did not select a cover art family. Start with eight monochrome options. Keep the same cover shape and artwork in the chooser and on the shelf. Switching modes changes the surrounding interface, not the chosen cover.

| Group | Two original options |
| --- | --- |
| Minimal | White with a slim charcoal spine; pale grey with a single inset frame |
| Classic | Grey cloth texture with a white label; double-line border with a narrow binding |
| Geometric | Offset grey rectangles; diagonal bands in three greys |
| Academic | Fine graph paper motif; monochrome orbital curves |

Use local CSS gradients, shapes and typography. No copied artwork, branding or external assets. Label each choice for screen readers. Use a contrasting checkmark and outline in both modes. Keep the notebook title below the art rather than repeating it. Give existing notebooks the first neutral cover until changed. Keep a stable cover key so renaming does not change the art. No cover upload.

## 6. Data contract and security

### Existing schema to retain

Treat the checkout migrations as authoritative for exact names and constraints. Do not re-create these tables.

| Table | Retain |
| --- | --- |
| notebooks | id, user_id, title, created_at |
| topics | id, user_id, notebook_id, nullable parent_id, title, position, created_at |
| notes | id, user_id, notebook_id, nullable topic_id, title, body_raw, body_text, source, position, created_at, updated_at |
| note_images | id, user_id, note_id, storage_path, kind, created_at |
| note_pages | id, user_id, note_id, position, paper, doc jsonb, created_at, updated_at |

Keep UUID identifiers, timestamps and existing ownership defaults. Keep source values typed/handwritten and image kinds original/processed. Keep body_raw untouched. Keep page paper values lined/grid/dotted/blank. Keep composite ownership foreign keys, including the page-to-note cascade and the page order index. Preserve the private bucket and current object path convention. Do not add pgvector, AI columns, external analytics or a separate body_doc.

### Proposed additive changes

Each schema change needs approval, a numbered lowercase SQL file under supabase/migrations and a local test. Do not edit an applied migration. No dashboard-only changes.

1. **Flow storage:** add nullable notes.flow_doc (jsonb) and notes.edit_revision (bigint, default zero). Null flow_doc means legacy reader. A non-null versioned document is the sole source for editable body content. Keep notes.title as the title source. Use one transaction for the title, flow, plain text, revision and page records. No duplicate editable body in note_pages.
2. **Recovery:** keep an owner-only archive of the exact pre-conversion note fields and page rows, keyed by user and note with a composite FK. Include original IDs, positions, paper, timestamps, doc and image references. Do not duplicate image bytes. Keep this snapshot immutable until verification and explicit retirement approval. Prevent deleting objects referenced by a retained snapshot. A confirmed whole-note deletion removes its archive too.
3. **Image cleanup:** reuse existing cleanup if it survives retries and cascades. Otherwise add an owner-scoped pending-removal record with object ID, path and status, independent of note deletion. Never keep a second live image reference merely to enable retries. Track in-progress uploads until attached or removed.
4. **Covers:** add notebooks.cover_key with a neutral default and allowed keys. Use an existing last-edit timestamp if reliable. Otherwise add notebooks.updated_at and update it on successful changes to the notebook, topics, notes and their content. Backfill from known timestamps, not the migration time. Never reorder notes by this field.


### Versioned document contract

- **notes.flow_doc:** version, ordered sections, stable IDs and Tiptap JSON per section. Record boundary type (manual, preserved legacy, or pinned) and stable sheet references. A section contains prose, code and anchored wrapping images. Keep the canonical title outside the body. Store manual language choices with the code. Preserve rich marks, whitespace and list state.
- **note_pages.doc:** version, owning section ID, sheet ordinal within that section, page-local floating images and ink. Keep explicit paper choices even on empty sheets. An empty automatic tail sheet without a manual boundary, pin or override may be retired. Never persist browser rectangles, pixels or signed URLs. Derive line ranges locally. Do not write to the database just because a screen rotates or a font finishes loading. Only allocate or retire persisted sheet rows during an explicit content save. Do not delete rows merely because a different browser shows fewer sheets.
- **Image ownership:** each placement has its own stable ID and one note_images reference. Wrapping images carry an anchor in the stream, dimensions and alignment. Floating images carry logical x/y, dimensions and stacking order. Store a placement only once. Check that all references belong to the same owner and note, including IDs inside JSON. Deny cross-note references even for the same account.
- **notes.body_text:** rebuild on every successful save from the ordered text of the full logical body. Separate paragraphs, list items and sections with newlines. Keep code indentation and line breaks. Exclude the title, signed URLs, coordinates, image IDs, markup and ink. Do not insert newlines at automatic page edges. Search notes.title and notes.body_text separately. Use the same extraction for conversion, edits and tests.
- **Revision guard:** require the expected revision for every content save, including edits on the old reader during transition. Lock the owned note, verify revision, validate document and references, update all affected rows and increment once. Reject stale or invalid writes as a unit. Do not let an old cached client write legacy pages into a converted note. Block outdated editor versions before enabling conversion. Do not use a privileged client key to bypass RLS.

**Cross-device constraint:** page-local objects require a stable physical sheet. Use the same font assets, explicit line metrics and logical units on each device. A local font preference must not move an annotation to another sheet. Persist the layout font used for pinned sheets with their content. If a device cannot reproduce a pinned layout, preserve the pinned content and show a read-only warning rather than silently remapping objects or saving a different layout. Store the logical line ranges and baseline positions for pinned sheets as layout metadata, not duplicate text. Compare them on open. Test mismatched fonts before enabling ink.

### Access and storage rules

- Enable RLS on all app tables, including recovery and cleanup records. Restrict reads and deletes to the authenticated owner. Check ownership on insert and on both sides of updates. Derive owner from auth.uid(), never from a trusted client string. Keep composite ownership FKs. Validate the parent notebook and topic as well as the user. Prevent updates that change ownership.
- Keep the bucket private. Scope listing, upload, reads, updates and removals to the user's allowed paths and bucket. Do not expose a public URL. Use signed URLs with a short lifetime for display; renew on expiry. Exclude private responses and signed links from PWA caches. Do not log note text, credentials, paths or tokens.
- Use an authenticated, security-invoker transaction for coordinated database writes. Check the privileges of every new function. A two-user local test must show neither user can read, mutate or attach the other's rows or objects, even by guessing IDs. Test anonymous access too.
- Storage and database actions are not one transaction. Record a pending upload before writing a new object. On success, attach it and finalize its row. On failure, retry or remove the unreferenced object. Never overwrite the old file with a new one.
- On removal, detach the placement in the save transaction. Keep the original while undo, another placement or the recovery snapshot still references it. Once no references remain, queue the exact path in the same transaction as detachment or parent deletion. Defer irreversible deletion until undo is no longer available. Recheck ownership and references before removing through the Storage API, never by deleting from storage.objects. Only then remove unused metadata and clear the pending record. Treat an already absent object as success. Prevent a new attachment to an object already being purged.
- A failed cleanup stays retryable on the next authenticated session. Do not purge an unconfirmed upload that another active session may still be completing. Use a per-upload identifier and recheck its status under a lock before retrying. For note, topic or notebook deletion, capture all affected object paths **before** cascades. Confirm scope and close undo for the deleted content. Test retry after refresh. Never clean up by broad bucket prefix or by age alone.

## 7. Migration without losing notes

**Risk:** positioned text has no unique reading order. Two overlapping boxes may be unrelated. An automated conversion can retain every character yet change the meaning. A reversible review is mandatory. Do not guess when the source is ambiguous.

1. **Inventory first.** Inspect real migrations, row types, editor serialization and existing save logic. Check plain-text-only notes, empty pages, titles, text marks, code, pictures, image rows without placements, paper overrides, any ink and unknown JSON keys. Use synthetic copies for tests. Do not export personal notes into Git.
2. **Protect the original.** Before touching live data, verify a private backup of affected rows and original files can be restored in isolation. Keep the legacy reader available. Add the nullable fields and recovery path without rewriting notes. Stop competing writes during each conversion. Take the exact snapshot before changing a note.
3. **Dry run per note.** Read pages by position with stable ID tie-breaks. Within a page, prefer an explicit reading order if the existing format defines one. Otherwise use top-to-bottom, then left-to-right, then stable ID. Treat overlaps, multiple columns, clipped or hidden text and uncertain titles as review cases. Show the old layout beside proposed reading order in a local preview. Do not auto-commit ambiguous cases.
4. **Map the content.** Keep the first title once. If title and header differ, preserve both pending review. Preserve all rich text, line breaks, checklist states, code language and literal source. Convert plain-text-only notes from body_text, not body_raw. If the page text differs materially from body_text, stop and compare both. For each original sheet, keep its ID, paper and intentional emptiness. Begin it at a preserved break. Allow overflow onto new continuation sheets. Never silently join legacy pages.
5. **Map images and ink.** Keep each existing placement with its exact ID, logical coordinates, size and stacking order. Initially use Float for legacy photos to preserve placement. Do not silently wrap old photos. Preview any new text overlap; require confirmation or leave the note on the legacy path. Preserve all ink arrays without resampling. For a legacy photo list without coordinates, offer a wrapped placement after the text. Missing objects, unplaced files or unknown structures require review. Never purge during conversion.
6. **Verify.** Compare source and target text per original node with only documented separators added. Compare titles, marks, code whitespace, image references and dimensions, paper choices, stroke values and counts. Check body_raw, source, topic, order and ownership remain unchanged. Check old and new search hits. Reopen on both devices. A summary must distinguish passed, needs review and skipped notes. No partial conversion.
7. **Commit once.** On explicit approval, lock the note and compare its revision and source snapshot. Save the archive and new representation atomically. Reject a changed source. Repeat runs skip converted notes. Keep failed or unapproved notes on the old reader. Do not bulk-convert on login. Test rollback on a disposable copy before converting a single real note.
8. **Recovery.** If no later edits exist, restore the verified legacy snapshot and prior page IDs in one transaction, with a new revision to invalidate stale clients. If the note has changed, preserve the newer version first and require a manual reconciliation. Never overwrite newer edits. Keep recovery data and the legacy reader until the owner separately approves retirement.


## 8. Build order and hand checks

**Decide now:** the flow format, reading order, hard breaks, stable sheet IDs, image modes, ink boundaries, safe saves and recovery. These affect stored data. Test pagination before a schema change. Keep the current editor usable until the replacement can read and save everything it needs.

**Do now for usability:** back arrow, paper backdrop and removal of the toolbar once replacements work. **Defer:** cover art, login and shelf redesign, grain and animation polish. These do not decide where words or pictures belong. Ink follows the working flow engine, not the old canvas.

One numbered step per request. End each step with a working app. Use the existing page-canvas branch only if it is the intended clean working branch. Never discard uncommitted work. Keep incomplete editor work behind a local development switch with synthetic fixtures. No production writes from a prototype. No change to the default reader until the cutover checks pass.

**Every step:** run relevant existing checks, including build, lint, typecheck and tests where available. Report failures and fixes. On laptop and phone, open an existing test note, search a known word and return to the same list. Expect no lost text, new errors or broken navigation. Use a disposable account for writes and deletions. Report untested devices. Give the owner the exact test route, expected result and any limits. Commit only the completed step's changes. Stop.

### 1. Audit the current branch and record the baseline

Read the repo, migrations, serialization, save and cleanup logic, tests and PWA configuration. Compare real shapes to sections 2 and 6. Record discrepancies and the existing test commands in a short README section. Identify the exact old title, code, image and ink shapes. Note what needs owner approval. No implementation, dependency, schema or live-data changes. Do not print secrets or real note contents.

**How I check it:** on laptop, open a disposable note containing title, formatted text, code and an image. Record its order and appearance. On phone, open the same note and swipe through it. Expect the existing canvas on both devices and a README that describes what actually exists. If a finding invalidates this plan, stop for a decision.

### 2. Prove editable pagination with local fixtures

Use a development-only editor with a three-sheet synthetic document. Validate the caret, layout and logical source independently of Supabase. Test a long paragraph spanning sheets, a list, a hard break, a deliberately blank sheet and a long code sample. Use the real fonts. Compare extracted text before and after every layout pass.

**How I check it:** laptop: insert three paragraphs on sheet two, then undo. Text advances and returns without crossing the break. Phone: type at the last line, paste a long paragraph, use predictive input and rotate. No lost letters or hidden caret. If the proof fails, do not request a migration.

### 3. Establish the safe persistence path

After schema approval, add flow storage, revision guards and recovery records. Keep old readers and writes working for legacy notes. Rehearse backup and restore on disposable data. Add owner isolation and stale-write tests. Do not convert existing notes. Keep the new path restricted to test fixtures.

**How I check it:** laptop: edit and reopen an old test note. Phone: open that note, then save a change from the laptop and try saving the older phone copy. Expect a conflict, not an overwrite. Verify no original note acquired a flow document. Review the two-user and anonymous test results. If the checkout lacks a safe local database, stop before touching the live project.

### 4. Connect text, title, pages and search

Build the new editor against a disposable flow note only. Save sections, title, paper and plain text together. Implement manual breaks, safe page deletion and page navigation. Add the back arrow and full-paper backdrop. Keep the old reader for every unconverted note.

**How I check it:** laptop: rename a note, add a break, type enough to overflow, delete a paragraph, reopen and search for a word across the former boundary. Phone: tap below the last line, type, flip, try all four papers and go back. Expect the same words, title, break and paper after reload, with no white background.

### 5. Replace the formatting row

Connect the selection popover, shortcuts, hidden menu and unified history. Preserve the existing marks before removing the old row from the flow editor. Check keyboard and touch selection.

**How I check it:** laptop: apply bold and a heading by keyboard, create a checklist, undo and redo. Phone: select text, italicize it, choose a font, then tap away. Expect formatting after reopening and no permanent toolbar on either device.

### 6. Detect and correct code

Implement fenced typing, conservative paste detection, local highlighting, manual conversion, language choice and copy. Keep ordinary text unchanged. Test whitespace and cross-sheet copying.

**How I check it:** laptop: type a fenced Python function, paste indented SQL and copy it into a text editor. Phone: paste a paragraph mentioning SQL, then a multiline function. Only the function should format automatically. Change its language, convert to text and undo. Expect no lost indentation or altered prose.

### 7. Make image operations recoverable

Check the current cleanup system. If necessary, request approval for the pending-operation migration. Implement upload staging, reference checks, retry and deletion ordering. Keep legacy images readable. Test failed upload, interrupted removal and parent cascades on disposable objects.

**How I check it:** laptop: interrupt a test upload, reconnect and retry. Phone: attach a camera photo, remove it, undo, then remove it again and close the note. Expect the original to survive undo. After cleanup, verify only the unreferenced test file is gone. A failed removal must remain retryable.

### 8. Add wrapped images

Implement logical anchors, sizing, movement and exclusion areas. Keep original image bytes and private rendering. Move to the next sheet when required. Keep old notes on their existing path.

**How I check it:** laptop: drop a narrow image into a paragraph, drag it to the opposite side and enlarge it. Text wraps, then moves below a wide picture. Phone: add from the picker, resize and type above it. Expect the photo to follow its paragraph, never cover writing and reopen in the correct place.

### 9. Add floating images and fixed sheets

Implement explicit Float, pinned boundaries, switch back to Wrap and page-safe undo. Test multiple photos, a pin on the middle sheet and switching devices. Do not ship ink yet.

**How I check it:** laptop: float a picture over text on sheet two, then add a page of text before it. Phone: reopen and compare its location on the original sheet. It stays put, even if the sheet number changes. Switch to Wrap and verify the covered words are readable. Undo restores the overlay.

### 10. Preview conversion and rehearse recovery

Build the read-only converter and owner review. Compare source and target on disposable copies. Test overlaps, conflicting titles, empty pages, plain-text notes, lost files, legacy ink and unsupported nodes. Exercise rollback in isolation. Never write to live notes during this step.

**How I check it:** laptop: compare a normal sample and a two-column sample. The latter needs review. Phone: inspect the preview for title, code, photo placement and blank pages. Compare search and body text. Reject conversion and reopen the old version. Expect no change to original data.

### 11. Switch new notes and convert one approved sample

Gate cutover on all previous checks. Create new notes in the flow format. Keep legacy notes readable. Convert only the explicitly approved sample after backup, revision and preview checks. Keep the archive. Do not batch-convert or delete legacy data.

**How I check it:** laptop: create a new note and reopen the approved sample. Phone: edit the sample and search for a unique phrase. Reopen an unapproved older note. Expect the new editor only for new and converted notes. Repeat conversion on the sample: no duplicate pages. Verify that stale clients cannot overwrite it.

### 12. Add pen input

Implement the page-local stroke layer and typing/pen switch. Preserve page identity, pressure where available and history. Prevent accidental finger strokes. Keep freehand independent of the typing cursor.

**How I check it:** laptop: draw a test mark in pen mode with a pointer, undo and redo, then type above that page. Phone: explicitly enable finger drawing, mark the margin, rotate, flip and reopen. The mark stays on the same sheet. In typing mode, taps do not draw. On a compatible tablet, test actual pen pressure and incidental palm contact separately.

### 13. Run the functional regression pass

Exercise auth, notebooks, topics, search, ordering, flow, legacy notes, images, ink, PWA updates and storage cleanup. Test a failed save and an outdated client. Resolve blockers before styling. Confirm the existing app shell can load without a network connection, without caching private note responses.

**How I check it:** laptop: create a nested topic, insert a note first and another between two notes, then move it. Phone: install the PWA, sign in, find the moved note, change it and reopen it on the laptop. Disconnect while editing a disposable note. A failed save is visible; reconnect and retry. Sign out and verify the back button does not expose notes.

### 14. Add the cover chooser

After schema approval, persist cover keys and last-edit time. Build the original gallery, selection state and notebook menu action. Keep existing notebooks usable with the neutral cover. Do not redesign unrelated screens in this step.

**How I check it:** laptop: cancel creation, then create a notebook with a geometric cover. Rename it. Phone: confirm the same cover, choose a different one and add a note. On laptop, refresh. Expect the chosen design and updated time. Cancel must create nothing.

### 15. Redesign navigation and add the Light / Dark toggle

Preserve the reference arrangement in both modes. Add the shared toggle on login and in Settings. Apply the selected theme to the cover grid, topic cards, menus, search overlay and settings. Keep paper unchanged. Keep order, routes and auth intact. Do not add bottom tabs or duplicate actions.

**How I check it:** laptop: on login, enter an email and switch to Dark. The layout and email stay put. Sign in, check the shelf and search, then select Light in Settings. Sign out and reload. Login stays light. Phone: switch to Dark, reopen the PWA, check two covers per row and open a search result. The paper stays parchment. Go back and check that results and the chosen mode are intact. Repeat in Light. Neither mode changes cover designs or exposes the account email in headers.

### 16. Finish paper and interaction polish

Apply final texture, font metrics, rule alignment, motion and safe-area treatment. Keep the established page geometry. Verify saved notes still lay out correctly, especially pins. Repeat the regression checks on the production build and installed PWA.

**How I check it:** laptop: scroll a long note from title to last line. Phone: type with the keyboard open, swipe, rotate, enable reduced motion and reopen. Expect full-screen parchment, legible aligned lines, no white edge, no fixed formatting row and no moving ink. A back arrow returns to the right list. Compare the same note on both devices.

## 9. Release gates and later work

Release only after the owner can create, organize, search and reopen notes on both devices, including a camera original and a converted sample. Verify zero missing content, cross-user reads or stale overwrites. Record any untested hardware. Keep the legacy path for notes not yet approved. No irreversible cleanup of the old format without a separate decision.

Later, consider a page curl and a two-page spread on suitable wide or foldable screens. Neither is needed to finish this plan. Handwriting recognition can read authorized photo originals and per-page strokes later. Machine output belongs in body_raw; reviewed text must flow through the same editor save path. The organizer can use title, body_text, topic hierarchy and manual order. It must not change the user's order or move notes without approval. No model or service is part of this build.

### Implementation references

Check these against installed versions during the audit. They support the underlying APIs, not a guarantee of automatic pagination or hardware compatibility.

- [Tiptap: document persistence](https://tiptap.dev/docs/editor/core-concepts/persistence)
- [Supabase: row-level security](https://supabase.com/docs/guides/database/postgres/row-level-security)
- [Supabase: deleting Storage objects](https://supabase.com/docs/guides/storage/management/delete-objects)
- [MDN: pointer events and pressure](https://developer.mozilla.org/en-US/docs/Web/API/Pointer_events)

