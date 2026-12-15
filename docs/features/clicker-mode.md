---
depends:
  - guide/ui#clicker-mode
  - features/remote-access
relates:
  - features/timer
  - features/notes-rendered-source
tags: [presenter, remote, navigation]
description: |
  Turn your phone or tablet into a wireless presentation remote with live sync, timer, and speaker notes.
---

# Mobile Clicker Mode

Clicker Mode provides a mobile-first remote control view at `/clicker` for advancing slides from a smartphone or tablet without cluttering the screen.

![](/screenshots/clicker-mode.png)

## Accessing Clicker Mode

Start Slidev with `--remote` (see <LinkInline link="features/remote-access" />):

```bash
slidev --remote
```

Open the remote entry URL printed in the terminal on your phone and select **Clicker**, or open `http://<host>:<port>/clicker` directly. When `--remote=<password>` is configured, `/clicker` requires the same password as Presenter Mode.

## Capabilities

- **Large touch controls**: Dedicated **Next** and **Previous** buttons sized for one-handed use, with a top progress bar showing slide position and click step progress.
- **Live multi-view sync**: Synchronizes slide changes and `v-click` animations in real time with Play mode and Presenter mode, honoring `advanceDebounce` when configured in [headmatter](/custom/#headmatter).
- **Elapsed timer & speaker notes**: Tap the timer to start or pause it, and toggle the collapsible speaker notes drawer to read rendered or source notes synchronized with the current click step.
- **Wake Lock & haptics**: Keeps the mobile screen awake via the Wake Lock API (when enabled) and provides subtle vibration feedback on supported devices.
- **Keyboard & Bluetooth remotes**: Supports hardware clickers and keyboards paired with your device:
  - Next: <kbd>ArrowRight</kbd>, <kbd>ArrowDown</kbd>, <kbd>PageDown</kbd>, or <kbd>Space</kbd>
  - Previous: <kbd>ArrowLeft</kbd>, <kbd>ArrowUp</kbd>, <kbd>PageUp</kbd>, or <kbd>Shift</kbd>+<kbd>Space</kbd>
