---
tags: [presenter]
description: Timer for the presenter mode.
---

# Presenter Timer

Slidev provides a timer for the presenter mode. You can start, pause, and reset the timer.

It will show a timer (in stopwatch or countdown mode), and a progress bar in the presenter mode.

## Configuration

You can set the duration of the presentation in the headmatter. Default is `30min`.

```yaml
---
# duration of the presentation, default is '30min'
duration: 30min
# timer mode, can be 'countdown' or 'stopwatch', default is 'stopwatch'
timer: stopwatch
---
```

## Pacing targets

Set `timesplit` in the frontmatter of the last slide of a section. Presenter mode shows which slide to finish and how much time is left. If you run past the target, it shows how long you've gone over.

For example, in a 20-minute talk with `duration: 20m` in the headmatter, you could budget 5 minutes for the introduction and 3 minutes for a demo.

- On slide 4, set `timesplit: 5m` to finish the introduction 5 minutes after starting the timer.
- On slide 9, set `timesplit: +3m` to finish the demo at 8 minutes. The `+` adds time to the previous target, even if you finish the introduction early.

The target stays visible through the last click on its slide. Moving forward or backward selects the next applicable target without restarting the timer. After the last target, only the overall timer remains. This works in both stopwatch and countdown modes.
