# Notes

A personal notebook app built with React, TypeScript, Vite, and Supabase.
Sign in to manage notebooks, nested topics, and notes. Choose a position when saving a note, reorder notes with Up and Down, or search all note titles and bodies.

## Run locally

Run `npm ci`. If setting up a new checkout, copy `.env.example` to `.env` and
set the project URL and browser publishable key. Keep privileged keys out of
Vite variables. Run `npm run dev` and open the printed URL.

## Owner account

In the notes-app Supabase dashboard, disable **Allow new users to sign up**
under Authentication settings. Under Authentication → Users → Add user,
create your own email/password account and mark the email confirmed.
Sign in, refresh to check the session persists, then sign out.

## Database

The numbered SQL migration in `supabase/migrations/` creates notebooks,
topics, notes, and note_images. Each table restricts authenticated requests
to the owner's rows. The private note-images bucket uses the user's UUID as
the first folder in each object path.

## Checks

Run `npm test`, `npm run typecheck`, `npm run lint`, and `npm run build`.

## Flow editor audit · 2027-01-01

Baseline: `page-canvas` at `deeb734`. The four migrations match the five tables in §6 of the replacement brief, including the owner/note composite FK with cascade and the `(note_id, position)` page index. The installed editor uses Tiptap 3.35.3 and highlight.js 11.13.0. There is no flow document, revision guard, recovery archive, durable image-operation queue, cover key or notebook edit timestamp.

**What is actually saved.** Each `note_pages` row has its own UUID, numeric position, paper (`lined|grid|dotted|blank`) and unversioned JSON `{blocks: [], ink: []}`. Every block has `id, type, x, y, w, h` in 800 × 1100 sheet units. The block array gives paint order, with a temporarily raised selection. Pages sort by position then ID.

| Block | Stored payload and editor behavior |
| --- | --- |
| Text and title | `type: 'text', content: <Tiptap doc>, title?: boolean`. Each block owns an editor and history. A seeded title has `title: true` and a level-1 heading. Marks, textStyle font family, list nodes and task-item checked state live in the nested JSON. Tapping empty paper creates another box. |
| Code | `type: 'code', code: string`. Copy uses the literal source. The insert menu creates the box. Highlighting guesses JavaScript, Python or SQL at display time. There is no stored language on this block. |
| Image | `type: 'image', imageId: <note_images.id>`. The block ID identifies the placement. Pointer capture moves and resizes an independent frame. The preview fits inside it. There is no wrap anchor, pin or aspect-ratio constraint on the frame. |
| Ink | The writer initializes `ink: []` (TypeScript `never[]`). There is no stroke writer or validated stroke format. Preserve and review any populated array or unfamiliar JSON during a future conversion. |

**Reading and saving.** Opening a note with no pages writes a first sheet keyed by the note ID, seeded from title, `body_text` and image rows. Opening a paged note can repair its summary. Use disposable fixtures even for viewing. After 450 ms the editor writes dirty pages separately, rereads all pages, then updates the note. Close waits for this flush. Failures can leave a partial database update and a retryable in-memory draft. A stale device can overwrite another device's work.

The first flagged title supplies the trimmed note title, with a stored fallback of `Untitled note`. The search projection **includes** that title. It joins nonempty block and page text with newlines, reading blocks by y then x, with array order for ties. It omits images and ink. Before conversion, compare both title sources and both body representations. Review overlaps, columns, tied coordinates and clipped boxes. Preserve rich nodes, literal code, empty sheets, IDs, paper and image stacking. The projection alone cannot reconstruct them.

**Photos and access.** Upload sends the original JPEG, PNG or WebP (up to 10 MiB) to private `note-images/<user>/<note>/<random>.<ext>`, then inserts metadata and saves the placement. A failed metadata insert triggers a lookup before attempted cleanup. Signed previews last one hour and renew before expiry. Removal deletes objects, then metadata, before detaching a block or deleting its page or parent. An interruption can leave an orphan or broken reference. Shared placements, undo and archives have no reference protection. Table RLS enforces owner rows. Storage policies check bucket and owner folder. Neither the page FK nor the RLS script validates image IDs embedded in JSON against the owning note.

**Layout and PWA.** Desktop stacks sheets. At widths up to 1024 CSS pixels the canvas scroll-snaps horizontally. The current parchment is `#e8dabf`, with a 5% lined margin and 38 rule intervals per sheet. Local Lora, Assistant and JetBrains Mono are available. The font preference is browser-local per owner and notebook. Formatting appears for selected text blocks. Close is in Note settings. Search returns to the note's folder and loses the results view. The update-prompt PWA precaches the shell, icons and fonts with no runtime caching rules for notes, Auth or signed previews. An older installed client can still issue legacy writes.

**Checks run.** `npm test` passed both suites (seven cases covering text extraction, coordinates, ordering and position arithmetic). `npm run typecheck`, `npm run lint` and `npm run build` passed. Vite warned about the 920 kB main chunk. The PWA generated 17 precache entries. On the disposable PostgreSQL fixture, `psql -X -v ON_ERROR_STOP=1 -f supabase/verify_rls.sql` passed two-user reads, cross-user writes, parent ownership and anonymous table access, then rolled back. Supply an explicit local fixture connection when repeating it. Storage operations, stale writes, recovery and real mobile input remain outside that coverage.

**Before step 2.** Use a local synthetic three-sheet proof with the existing sheet size and fonts. Test the proposed typing metrics, caret, IME and manual breaks on laptop and phone before choosing a renderer. Schema, conversion order for ambiguous layouts, legacy photo pins and recovery need owner review before persistence or conversion.

## Step 2 · editable pagination evidence

Run the dev server on `flow-proof` and open `/flow-proof`. Reload to reset the synthetic fixture. The physical laptop and iPhone Safari both paused on the original proof. The exact trigger on those devices is still unconfirmed.

The old mirror was fixed to the body with its own width and a different set of CSS classes. The editor was scaled inside the paper. Giving the editor 0.35 px letter spacing reproduced a 33-versus-34-line mismatch in all three Linux engines, even with both fonts loaded. Changing wrapping only on the mirror left a visible gap inside “records”. A 671.375 px editor width alone did not reproduce the original pause.

The mirror now shares the editor's paper, transform, classes and computed fractional width. Layout waits for the actual local font faces. Each pass compares the undecorated editor with the mirror before adding gaps, then checks the paginated view again. The editor resolves its own DOM positions. Every glyph keeps the original two-logical-pixel vertical tolerance. A failure pauses editing and reports the stage, first mismatch, dimensions, font checks and browser. A rejected seam is removed.

| Check | Chromium 158 | Firefox 161 | WebKitGTK 2.54.2 |
|---|---|---|---|
| Initial three sheets and whole word at the seam | Pass | Pass | Pass |
| Delayed local fonts, fractional width and editor-specific tracking | Pass | Pass | Pass |
| Blocked Lora request pauses before the first measurement, with zero loaded Lora faces | Pass | Pass | Pass |
| Logical selection, text and line positions through reflow | Pass | Pass | Pass |
| Large insertion, one undo, exact redo and return to three sheets | Pass | Pass | Pass |
| Deliberate mirror wrap mismatch reports positions 108 versus 102 on line 5 and leaves zero seams | Pass | Pass | Pass |
| Native cross-sheet copy, caret after paste, IME commit, measured serif and mono baselines | Pass | Untested | Untested |

In the blocked-font test, WebKitGTK returned true from `document.fonts.check` for Lora even though its load promise rejected. The proof reports both results.

The browser regression ran at frame widths of 1100, 390 and 393.5 CSS px. On a fresh proof, run `await (await import('/scripts/check-flow-proof.mjs')).checkFlowProof()` in the browser console to repeat it. The final assertion deliberately triggers the diagnostic banner. Reload before hand testing.

- **Laptop.** Reload the fixture, check that the first seam falls between words, and type a marker on the blank third sheet. On sheet two insert three paragraphs, copy across a seam, then undo. Expect whole words, text advancing and returning on the rules, and the marker staying beyond the manual break.
- **iPhone Safari.** Open the dev server's LAN address at `/flow-proof`. Reload, type at the last line, accept a prediction, paste a long paragraph and rotate with the keyboard open. Expect the whole word on one sheet, every inserted letter once, a visible caret and no pause. If it pauses, copy the diagnostic including the stage and browser.
- **Owner confirmation.** The updated proof passed on the owner’s laptop and iPhone Safari.

## Step 3 · Persistence

### Direct writes before the migration

| Table | Original app writes | Step 3 route |
| --- | --- | --- |
| `notes` | `saveNote` inserts title, body text, notebook, topic and position. Its update overload is unused. `saveSummary` updates title and body text. `fileNote` updates topic and position. `setNotePosition` updates position. `deleteNote` deletes the note. | Creation, filing, position and deletion keep their direct calls. The editor saves title and body text through the guarded RPC. The unused unguarded update overload is removed. |
| `note_pages` | `createPage` inserts the first or an added page. `updatePage` writes paper and JSON. `deletePage` removes one page. Parent note deletion cascades. | First-page creation, insertion, editing and removal save the full page set through the RPC. Parent deletion still cascades. |
| `note_images` | `uploadPhoto` inserts note ID, object path and kind after upload. `imageDeletionActions` deletes metadata after Storage removal. Parent deletion cascades metadata. The app makes no direct updates. | The same calls serve legacy notes. Archive retention applies to archived IDs only. |
| `topics` | `saveTopic` inserts a topic or updates its title, parent and position. `deleteTopic` removes a topic after the app deletes its affected notes and child topics. | The existing calls and ownership checks apply. |

### Local verification and migration review

Run `scripts/check-flow-storage.sh` with PostgreSQL tools, Python 3, Node, curl and PostgREST installed. Set `FLOW_TEST_POSTGREST` to the binary path if it is outside `PATH`. The script creates and removes a fresh cluster with a private Unix socket and serves the test Data API on loopback. It runs the existing RLS checks on both sides of the migration, covers every explicit save rejection, exercises a two-session race and restores fixture rows and a separate image file. It uses `plpgsql_check` when installed. The private Storage policies run against fixture object rows. The standalone test server serves the Data API only.

The reviewed migration is `supabase/migrations/20270102103039_flow_storage.sql`. The verified SQL incorporates four corrections from the local review. The recursive scan names its result column explicitly, rich-node validation groups JSON attribute operands before removing keys, and page insert and update are separate statements so an out-of-scope sheet ID is rejected with a full rollback. Archived image rows can be validated through the archive when the retention policy hides them from row-locking reads. The test verifies all four corrections.

The exposed RPCs on the tested Data API are `read_note_content` and `save_note_content`. The latter sets and resets `notes.content_write` internally after checking ownership, revision and content. Neither accepts arbitrary settings and neither sets `notes.flow_fixtures`. The HTTP test checks that no configuration setter is exposed and that supplied headers or parameters cannot enable either setting. Check the exposed schemas and functions again before a hosted rollout.

Keep flow, archive capture and restore restricted to isolated fixtures. Deploy the guarded legacy client with the schema because cached builds issue direct writes that the guard rejects. Image removal still follows the existing Storage-first order, so a stale legacy removal can delete a file before its save conflicts. Review that lifecycle in step 7 before enabling archives for real notes. Step 3 neither introduces a conversion RPC nor changes legacy cleanup.
