---
name: frontmatter-merging
description: Priority rules when importing slides with conflicting frontmatter
---

# Frontmatter Merging

When importing slides, frontmatter from main entry can be overrided by the imported file for each slide.

## Example

Main file (`slides.md`):
```md
---
src: ./cover.md
background: https://sli.dev/bar.png
class: text-center
---
```

Imported file (`cover.md`):
```md
---
layout: cover
background: https://sli.dev/foo.png
---

# Cover

Cover Page
```

## Result

```md
---
layout: cover
background: https://sli.dev/foo.png  # imported entry wins
class: text-center
---

# Cover

Cover Page
```

## Priority Rule

Main entry **<** Imported file for duplicate keys.
