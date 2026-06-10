---
title: How progress works
completed: false
---

# How progress works

Every branch shows a progress badge derived from its leaf descendants:

- It counts **all** leaves below it, however deeply nested — not just direct
  children.
- `progress = completed / total`, shown as a percentage.
- A branch with **no** leaves has no percentage at all (it shows `—`), because
  `0 / 0` is undefined, not zero.
- Because the number is recomputed from the files, it can never drift out of
  sync with reality.

That's why you never tick a *branch* — only leaves. The branches keep their own
score automatically.

This is leaf **1 of 2** in this sub-branch. Tick it complete (the badge above
will read 50%), then open **Finish this branch** →
