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
