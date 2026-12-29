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
