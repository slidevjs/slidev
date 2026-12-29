---
name: recording
description: Record presentations with camera and screen capture
---

# Recording

Record presentations with built-in camera and screen capture.

## Camera View

Click the camera icon in navigation bar to show camera overlay.

- Drag to move
- Resize from bottom-right corner
- Position persists across reloads
- Configure default and per-slide `camera` placement in frontmatter (canvas pixels, or `position: top-left | top-right | bottom-left | bottom-right`):

```yaml
---
camera:
  position: bottom-left
  size: 160
---
```

## Start Recording

Click the video icon in navigation bar.

Options:
- Camera embedded in slides or separate video files
- Audio processing: Echo cancellation and noise suppression (`Off`, `Browser`, `RNNoise`, `GTCRN`)
- Video formats: WebM, native QuickTime-compatible MP4, or MKV (based on browser support)

## Technology

Powered by the bundled `@slidev/addon-recording` addon (`RecordRTC`, WebRTC API, and `@sapphi-red/web-noise-suppressor`). Disable in headmatter with `record: false`.
