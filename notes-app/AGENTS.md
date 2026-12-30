# agents.md: standing rules for this repo

read PROJECT_BRIEF.md before doing anything. it is the source of truth for scope, stack, schema and design.

## how to work
- work one step at a time, in the order listed in PROJECT_BRIEF.md. do only the step i ask for, then stop.
- commit after each finished step with a clear message.
- after each step, tell me exactly what to test by hand and what to expect.
- keep the code simple and readable. i am learning, so add short comments that explain non-obvious decisions.
- do not invent features outside PROJECT_BRIEF.md. if something is unclear or a choice changes the schema, ask me first.
- never commit secrets. keys go in .env, and .env.example lists the variable names only.
- sql is written in lowercase. every schema change is a migration file in /supabase/migrations, never an edit made only in the dashboard.
- if a command fails, show me the error and your fix. do not silently work around it.
