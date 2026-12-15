# Hello

---
export: foo
---

# Invalid top-level export

---
export:
  clicks: foo
---

# Invalid clicks string

---
export:
  clicks: [1, 'two', 3]
---

# Partially invalid clicks array

---
export:
  clicks: 3-1
---

# Reversed range

---
export: [0, 2]
---

# Array directly on export
