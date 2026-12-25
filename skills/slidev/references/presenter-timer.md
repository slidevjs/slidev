---
name: presenter-timer
description: Timer and progress bar in presenter mode
---

# Presenter Timer

Timer and progress bar in presenter mode.

## Configuration

```yaml
---
duration: 30min
timer: stopwatch
---
```

## Options

- `duration`: Presentation length (default: `30min`)
- `timer`: Mode - `stopwatch` or `countdown` (default: `stopwatch`)

## Pacing targets

Add `timesplit` to the last slide of each timed section.

- `timesplit: 5m` on slide 4 sets a target of 5 minutes from the start.
- `timesplit: +3m` on slide 9 adds 3 minutes to the previous target, so slide 9 should end at 8 minutes.

In either timer mode, Presenter shows the target slide and time left or over through that slide's last click. Jumping between slides keeps elapsed time. After the final target, only the overall timer remains.

## Features

- Start, pause, reset controls
- Progress bar showing time elapsed/remaining
- Visible only in presenter mode

## Duration Format

- `30min` - 30 minutes
- `1h` - 1 hour
- `45min` - 45 minutes
