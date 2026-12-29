---
depends:
  - guide/ui#navigation-bar
relates:
  - features/builtin-addons
  - RecordRTC: https://github.com/muaz-khan/RecordRTC
  - WebRTC API: https://webrtc.org/
tags: [presenter, tool, addon]
description: |
  Record your presentation with the built-in camera view and recording feature.
---

# Recording

Slidev comes with a built-in camera view and recording feature provided by the official <LinkInline link="features/builtin-addons" /> `@slidev/addon-recording`. It activates automatically in development mode (`record: 'dev'` by default) and stays out of production builds unless enabled via `record: true` or `record: 'build'`, keeping unused recording and audio-processing dependencies out of your static bundle. You can disable it completely with `record: false`.

## Camera View {#camera-view}

Click the <carbon-user-avatar class="inline-icon-btn"/> button in the [navigation bar](../guide/ui#navigation-bar) to show your camera view in the presentation. You can drag it to move it, and use the handler on the right bottom corner to resize it. The size and position persist across reloads.

Set a default in the deck headmatter, and override it on any slide. A slide only needs the fields it wants to change. Values are pixels of the slide canvas (the same coordinate system as `canvasWidth`), not the browser window. `position` (or `x`) can also be `top-left`, `top-right`, `bottom-left`, or `bottom-right`, inset 30 canvas pixels from that corner of the slide. The bubble scales with the slide and stays in place when the window resizes.

```yaml
---
camera:
  x: 40
  y: 40
  size: 200
---
```

```yaml
---
camera:
  position: bottom-left
  size: 160
---
```

When `camera` is set on the deck or the slide, dragging the bubble affects that slide until the page reloads. With no `camera` config, dragging still updates the shared position saved in the browser.

Moving to a slide with a different `camera` position eases the bubble into place. Dragging it yourself does not.

### Presenter Mode Camera Preview {#presenter-camera-preview}

When your camera is active, Presenter Mode displays a synchronized circular preview on top of the current slide so you can see whether the bubble covers any content. Drag the circle to reposition it or drag its bottom-right handle to resize it — changes sync live to the audience view. Use the camera controls in the Presenter Mode toolbar to toggle the camera on or off, switch the preview style between **Silhouette**, **Outline**, **Live video**, and **Hidden**, or reset the camera position to the deck default.

<TheTweet id="1395006771027120133" />

## Start Recording {#start-recording}

Clicking the <carbon-video class="inline-icon-btn"/> button in the [navigation bar](../guide/ui#navigation-bar) opens the recording dialog, where you can choose to record your camera embedded in the slides or save slides and camera as separate video files.

### Audio Processing {#audio-processing}

Both the recording dialog and the camera/microphone menu include microphone audio controls:

- **Echo cancellation**: Enabled by default (`echoCancellation: true`) to reduce speaker bleed into the microphone.
- **Noise suppression**: Choose between four modes:
  - **Off**: Keep the original microphone signal without suppression.
  - **Browser** (default): Use the browser's built-in noise suppression.
  - **RNNoise**: WebAssembly AudioWorklet processor suited for voice and steady background noise.
  - **GTCRN**: Stronger WebAssembly AudioWorklet processor for heavier or changing background noise (higher CPU usage).

### Video Format {#video-format}

Slidev detects supported `MediaRecorder` formats in your browser, including **WebM**, native **MP4** (H.264/AAC, compatible with QuickTime and standard video editors), and **MKV**, and lets you configure frame rate, bit rate, and resolution.

This feature is powered by [RecordRTC](https://github.com/muaz-khan/RecordRTC) and uses the [WebRTC API](https://webrtc.org/).

![](/screenshots/recording.png)
