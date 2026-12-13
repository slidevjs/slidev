---
export:
  withClicks: false
---

# Default

<v-clicks>

- Hello
- Hi
- Hey

</v-clicks>

---
export:
  clicks: false
---

# Final state only (boolean false)

<v-clicks>

- Hello
- Hi
- Hey

</v-clicks>

---
export:
  clicks: last
---

# Final state only (last)

<v-clicks>

- Hello
- Hi
- Hey

</v-clicks>

---
export:
  clicks: true
---

# Every click step

<v-clicks>

- Hello
- Hi
- Hey

</v-clicks>

---
clicks: 5
export:
  clicks: [0, 2, 5]
---

# Listed steps

---
clicksStart: 1
export:
  clicks: '0,2-3,99'
---

# Range string

<v-clicks>

- Hello
- Hi
- Hey

</v-clicks>

---
export:
  clicks: [0, last]
---

# First and last

<v-clicks>

- Hello
- Hi
- Hey

</v-clicks>

---
export:
  clicks: '2-'
---

# Open range

<v-clicks>

- Hello
- Hi
- Hey

</v-clicks>

---
export: false
---

# Excluded slide

---
export:
  clicks: []
---

# Skipped with empty clicks
