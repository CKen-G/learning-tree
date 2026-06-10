---
title: Files are the database
completed: false
---

# Files are the database

Every box you've ticked so far was written straight into a file. Open
`content/00-getting-started/03-friction-free.md` in any editor and you'll see
what the app added to its frontmatter:

```yaml
---
title: Friction-free check-off
completed: true
completed_at: 2026-06-09T12:00:00Z
---
```

The app touches **only** `completed` and `completed_at` — your title, ordering,
and any other keys or comments are left exactly as you wrote them. Because your
progress lives in the files:

- **Git just works.** Keep `content/` in a repo and every check-off is a small,
  reviewable, revertible diff.
- **Edit live.** Change a file in your editor while the app is open and the
  reading pane updates on its own — no refresh.
- **Backup is a copy.** Your notes *and* your progress travel together; sync the
  folder and you're done.

There's no separate database to corrupt or migrate. Tick this leaf and finish
with **Make it yours** →
