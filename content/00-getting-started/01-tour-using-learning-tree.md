---
title: "Tour: Using Learning Tree"
order: 1
completed: false
---

# Tour: Using Learning Tree

Welcome! **Learning Tree** turns a plain folder of Markdown files into a
check-off-as-you-learn study tree. This page is itself a piece of that tree — so
you can learn the app by using the app. It takes about two minutes.

## 1. The tree is just your folders

On the left is the **tree**. The rules are simple:

- A **folder** is a *branch* (this "Getting Started" section is one).
- A **`.md` file** is a *leaf* — a single concept you read and tick off.
- A folder's `index.md` is an *overview*: readable, but never a checkbox.

Nothing is in a database. The tree you see *is* the `content/` directory on disk.

## 2. Read a leaf

Clicking a leaf opens it here in the **reading pane**. Markdown renders the way
you'd expect — headings, **bold**, lists, tables, and fenced code with syntax
highlighting:

```js
// Branch progress is derived, never stored:
const progress = done / total; // null when a branch has no leaves
```

| You do        | The app does                          |
| ------------- | ------------------------------------- |
| Click a leaf  | Renders it in the reading pane        |
| Tick the box  | Saves `completed: true` to that file  |
| Add a `.md`   | It shows up in the tree automatically |

## 3. Tick this leaf complete

When you finish reading a leaf, mark it done — either the checkbox next to its
name in the tree, or the **Mark complete** control on this page.

Watch what happens (and what *doesn't*):

- ✅ The leaf flips to complete and the **progress** of every branch above it
  updates instantly — "Getting Started" and the global percentage in the header.
- 🚫 The page does **not** reload, pop a dialog, jump your scroll position, or
  collapse the tree. Ticking a box is meant to be friction-free, so you stay in
  the flow of studying.

Untick it and the rollup reverses just as smoothly. Branch progress is always
*derived* from its leaves, so it can never go stale.

## 4. Files are the database

Your tick was written straight into this file's frontmatter as
`completed: true` (plus a `completed_at` timestamp). Open
`content/00-getting-started/01-tour-using-learning-tree.md` in any editor and
you'll see it. Because completion lives in the files:

- Keep `content/` under **git** and every check-off is a reviewable diff.
- Edit a file in your editor while the app is open — the change shows up **live**.
- Back up or sync your progress by backing up the folder. That's it.

## 5. Make it yours

Delete the sample `algebra/` and `geometry/` branches, drop in your own notes,
and start ticking. To add concepts with the right frontmatter and ordering
automatically, use the **`new-concept`** skill (`/new-concept`).

---

That's the whole app. When you're done reading, tick this leaf complete — and
notice how little it interrupts you.
