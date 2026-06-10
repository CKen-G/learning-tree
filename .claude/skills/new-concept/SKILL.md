---
name: new-concept
description: >-
  Create a new Learning Tree concept (a leaf .md file) or branch (a folder with
  an index.md overview) under the content/ tree, with correct frontmatter,
  NN- filename prefix, sibling-aware ordering, and title resolution. Use whenever
  the user wants to add a concept, topic, lesson, leaf, branch, or section to the
  study tree.
---

# Create a Learning Tree concept

A **concept** is a leaf: one `.md` file under the content tree. A **branch** is a
folder; it may hold one `index.md`/`README.md` *overview* (readable, never a leaf,
never counted toward progress). This skill creates either, correctly the first time.

> New here? Get the app building and running first with the **`run-learning-tree`**
> skill (`/run-learning-tree`), then come back to add content.

Read `learning-tree-spec-sheet.md` §7 if anything below is ambiguous — it is the
source of truth.

## Step 1 — Resolve the content root

The tree lives under `contentDir`, default `./content`. Override order: env
`CONTENT_DIR` wins, else `contentDir` in `learn.config.json` at repo root, else
`./content`. Resolve it before doing anything:

```sh
node -e "try{console.log(require('./learn.config.json').contentDir||'./content')}catch{console.log('./content')}"
```

(Env `CONTENT_DIR`, if set, overrides that.) Everything below is relative to this root.

## Step 2 — Pick the target folder (branch)

Ask the user where the concept belongs if it isn't obvious from their request —
e.g. `content/algebra/equations/`. Inspect the existing tree first so you suggest a
real location and match its style:

```sh
find content -type f -name '*.md' | sort
```

- If the folder exists, you'll add a leaf into it.
- If it doesn't, you're also creating a **branch** — see Step 5.

## Step 3 — Name the file (NN- prefix + slug)

Leaves are ordered partly by a numeric filename prefix, so use `NN-slug.md`:

- **slug** = lowercase title, spaces/punctuation → hyphens
  (`Quadratic Equations` → `quadratic-equations`).
- **NN** = two-digit prefix that puts it next in the folder. Find the current max
  among siblings and add one (pad to 2 digits). To slot it *between* existing
  concepts, renumber as little as possible, or rely on the `order` key (Step 4)
  instead of renaming files.

```sh
ls content/algebra/equations/    # see existing 01-..., 02-..., index.md
```

`index.md`/`README.md` are overview files — never give them an `NN-` prefix and
never count them when picking the next number.

## Step 4 — Write the frontmatter + body

Use this exact frontmatter for a new leaf. The app owns **only** `completed` and
`completed_at`; everything else is author-owned, so set sensible values now:

```markdown
---
title: Quadratic Equations
order: 2
completed: false
---

# Quadratic Equations

<one or two sentences defining the concept; use **bold** for the term>

## <a subsection, optional>

...

When you're done reading, tick this leaf complete.
```

Rules:
- `title` — human title. (Resolution fallback is first `# H1`, then humanized
  filename, but set it explicitly.)
- `order` — number, ascending, nulls last. Set it to match the filename prefix so
  ordering is unambiguous even if files get renamed. Omit it only if the `NN-`
  prefix alone is enough.
- `completed: false` — always start incomplete. **Do not** write `completed_at`;
  the app sets it on the first false→true tick.
- Optional `id:` — a stable slug if you want the node's id decoupled from its path
  (defaults to the POSIX relative path).
- Body: GitHub-flavored Markdown. Fenced code blocks get syntax highlighting;
  tables and the usual GFM work. Reference local images as relative paths — they
  are served via `/content-assets/`.

Match the voice and length of neighbouring concept files in the same branch.

## Step 5 — If you created a new branch (folder)

A new folder is a branch automatically once it holds a leaf. Optionally add an
**overview** so the branch has readable intro text in the reading pane:

```markdown
---
title: Equations
---

# Equations

<short overview of what this branch covers>
```

Save it as `index.md` in the folder. Branch overviews have **no** `completed`,
`order`, or `NN-` prefix — they are not leaves and never affect progress.

## Step 6 — Confirm

List the new file(s) and show the frontmatter you wrote. Remind the user that
branch progress is derived automatically — the new leaf will appear in the tree
as incomplete and bump its ancestors' totals on next load (or live, if the dev
server is watching). No build or restart is needed to pick up new files.

## Checklist

- [ ] File is under the resolved content root, in the right folder.
- [ ] Filename is `NN-slug.md` (or an intentional rename); not an index/README.
- [ ] Frontmatter has `title`, `order` (matching prefix), `completed: false`.
- [ ] No `completed_at` written by hand.
- [ ] Body has an `# H1` and is GFM; assets referenced relatively.
- [ ] New folders given an `index.md` overview if useful.
