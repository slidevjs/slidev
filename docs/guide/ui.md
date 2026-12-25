---
outline: deep
---

# User Interface

## Navigation Bar {#navigation-bar}

In Play mode, move your mouse to the bottom left corner of the page, you can see the navigation bar.
![](/screenshots/navbar.png)

> You can extend the navigation bar via <LinkInline link="features/global-layers" />.

## Navigation Actions {#navigation-actions}

| Keyboard Shortcut                                               | Button in Navigation Bar                                                              | Description                                                                     |
| --------------------------------------------------------------- | ------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| <kbd>f</kbd>                                                    | <carbon-maximize class="inline-icon-btn"/> <carbon-minimize class="inline-icon-btn"/> | Toggle fullscreen                                                               |
| <kbd>cmd</kbd>+<kbd>enter</kbd> / <kbd>ctrl</kbd>+<kbd>F5</kbd> | -                                                                                     | Toggle fullscreen (Google Slides "Present" keys, used by presentation clickers) |
| <kbd>right</kbd> / <kbd>space</kbd>                             | <carbon-arrow-right class="inline-icon-btn"/>                                         | Next animation or slide                                                         |
| <kbd>left</kbd>                                                 | <carbon-arrow-left class="inline-icon-btn"/>                                          | Previous animation or slide                                                     |
| <kbd>up</kbd>                                                   | -                                                                                     | Previous slide                                                                  |
| <kbd>down</kbd>                                                 | -                                                                                     | Next slide                                                                      |
| <kbd>o</kbd>                                                    | <carbon-apps class="inline-icon-btn"/>                                                | Toggle [Quick Overview](#quick-overview)                                        |
| <kbd>d</kbd>                                                    | <carbon-sun class="inline-icon-btn"/> <carbon-moon class="inline-icon-btn"/>          | Toggle dark mode                                                                |
| -                                                               | <carbon-user-avatar class="inline-icon-btn"/>                                         | Toggle [Camera View](../features/recording#camera-view)                         |
| -                                                               | <carbon-video class="inline-icon-btn"/>                                               | Start <LinkInline link="features/recording" />                                  |
| -                                                               | <carbon-user-speaker class="inline-icon-btn"/>                                        | Enter [Presenter Mode](#presenter-mode)                                         |
| -                                                               | <carbon-text-annotation-toggle class="inline-icon-btn"/>                              | Toggle <LinkInline link="features/side-editor" />                               |
| -                                                               | <carbon-document-pdf class="inline-icon-btn"/>                                        | Enter [Browser Exporter](#exporter)                                             |
| -                                                               | <carbon-download class="inline-icon-btn"/>                                            | Download PDF. See <LinkInline link="features/build-with-pdf" />                 |
| -                                                               | <carbon-information class="inline-icon-btn"/>                                         | Show information about the slides                                               |
| -                                                               | <carbon-settings-adjust class="inline-icon-btn"/>                                     | More options                                                                    |
| <kbd>g</kbd>                                                    | -                                                                                     | Show goto...                                                                    |

For decks with <LinkInline link="features/nested-slides" />, the navigation bar displays four directional buttons and a `column.row` coordinate badge, and the arrow keys navigate the 2D grid (<kbd>right</kbd> / <kbd>left</kbd> between columns, <kbd>down</kbd> / <kbd>up</kbd> within the current column). Use <kbd>space</kbd> and <kbd>shift</kbd> + <kbd>space</kbd> to step linearly through animations and nested slides.

> You can [configure the shortcuts](../custom/config-shortcuts).

### Optional slides {#optional-slides}

To keep a slide for Q&A, set `skipInNavigation: true` in its [frontmatter](/custom/#frontmatter). This works for both regular and nested slides.

<!-- eslint-skip -->

```md
# Topic

<v-click>Detail</v-click>

---
skipInNavigation: true
nested: true
routeAlias: extra
---

# Extra

---

# Finish
```

Press <kbd>space</kbd> once to reveal Detail. Presenter and the clicker now show Finish as the next slide. Press <kbd>space</kbd> again to go to Finish. Press <kbd>shift</kbd> + <kbd>space</kbd> to return to Topic with Detail visible.

To show Extra, select it in the overview, open `/extra`, or press <kbd>down</kbd> from Topic. Advancing from Extra takes you to Finish.

Extra keeps its slide number and counts toward the total. Add `export: false` to omit it from [exports](/features/slide-export). Use `hide: true` or `disabled: true` to remove a slide from the deck entirely.

### Suppressing accidental advances

If your presentation remote sometimes sends two advances for one press, set `advanceDebounce` in the [headmatter](/custom/#headmatter):

```yaml
---
advanceDebounce: 100 # milliseconds; defaults to 0 (disabled)
---
```

The first advance happens immediately. Further `next()` or `nextSlide()` calls within the window are ignored, including keyboard shortcuts, navigation buttons, and custom controls using these methods. They share one window across click animations and slide changes. Ignored advances do not extend the window or run later. An advance at or after the end of the window is accepted.

Backward navigation and explicit jumps remain immediate and reset the window. Printing and exporting are unaffected. A held key still uses Slidev's normal auto-repeat; repeat actions within the configured window are ignored. Choose a window shorter than the interval between your intentional advances. Set it to `0` to restore unrestricted navigation.

## Quick Overview {#quick-overview}

By pressing <kbd>o</kbd> or clicking the <carbon-apps class="inline-icon-btn"/> button in the navigation bar, you can have an overview of your slides so you can jump between them easily. For decks with nested slides, Quick Overview automatically switches to a 2D column-and-row grid.

![](/screenshots/slides-overview.png)

<LinkCard link="features/nested-slides" />

## Presenter Mode {#presenter-mode}

To enter the presenter mode, you can click the <carbon-user-speaker class="inline-icon-btn"/> button in the navigation panel, or visit `http://localhost:<port>/presenter`.

When giving a presentation, it's recommended to open two browser windows - one in the play mode for the audience, and another one in the presenter mode for you. Then you can share the first screen to the audience and keep the second screen for yourself.

Whenever you navigate through the slides in the presenter mode, all other opened pages will automatically follow this navigation to stay in sync with the presenter. Speaker notes support syntax-highlighted code blocks and a **Rendered / Source** toggle (see <LinkInline link="features/notes-rendered-source" />).

![](/screenshots/presenter-mode.png)

### Presenter Layouts {#presenter-layouts}

> Available since v0.50.0

The presenter view offers three different layouts that you can cycle through by clicking the layout toggle button <carbon-template class="inline-icon-btn"/> in the navigation bar:

- **Layout 1** (default): Current slide prominently displayed at the top, with notes and next slide preview below
- **Layout 2**: Notes panel on the left, current slide and next slide stacked on the right
- **Layout 3**: Notes and current slide on the left, larger next slide preview on the right

Each layout is optimized for different screen sizes and presentation preferences.

### Screen Mirror {#screen-mirror}

> Available since v0.50.0

In the presenter view, you can switch the main slide area to "Screen Mirror" mode. This allows you to capture and display another monitor or window directly in the presenter view.

Click the "Screen Mirror" option in the presenter view's segment control, then select the screen or window you want to mirror. This is useful when you want to see exactly what your audience sees on the projector or external display (e.g. live coding / live demo).

## Clicker Mode {#clicker-mode}

Slidev provides a simplified, mobile-first clicker view at `http://localhost:<port>/clicker` (or from the `/entry` portal when running with `--remote`) for controlling presentations from a phone or tablet.

![](/screenshots/clicker-mode.png)

<LinkCard link="features/clicker-mode" />

## Responsive Layout {#responsive-layout}

Slidev's client views — Play, Presenter, Overview, Notes, Clicker, Entry, and Browser Exporter — adapt across mobile, tablet, and desktop viewports without horizontal overflow. On narrow screens, Presenter mode switches to a stacked layout, the Overview navigation rail collapses cleanly, and modals, popovers, the recording dialog, and floating toolbars clamp within the viewport.

## Slide Overview {#slides-overview}

> Available since v0.48.0

<video src="https://github.com/slidevjs/slidev/assets/11247099/01bbf5b3-f916-4646-9ea4-cf269c0567cb"
controls rounded shadow></video>

You can visit an overview of all of your slides by first opening the [Quick Overview panel](#quick-overview) and then clicking the <carbon-list-boxes class="inline-icon-btn"/> on the top right, or by visiting `http://localhost:<port>/overview` directly.

The overview page gives you a linear list of all your slides, with all of your notes on the side. For decks with <LinkInline link="features/nested-slides" />, nested slides are indented under their parent slide in both the list and the left rail. You can double-click on the notes to edit the notes directly, and drag the clicks sliders to preview the steps in your slides.

Clicking a slide number in the left rail updates the URL hash (for example `http://localhost:<port>/overview#slide-24`), making it easy to refresh the page or share a direct link to a specific slide section in long decks.

## Notes Editor {#notes-editor}

> Available since v0.52.0

Slidev provides a batch notes editor at `http://localhost:<port>/notes-edit` where you can edit notes for all slides in a single text area.

Notes for each slide are separated by `--- #[slide-number]` markers. Changes are automatically saved as you type with debouncing.

This is useful when you want to write or review all your speaker notes in one place without switching between slides.

## Drawing UI {#drawing}

See:

<LinkCard link="features/drawing" />

## Recording UI {#recording}

See:

<LinkCard link="features/recording"/>

## Browser Exporter {#exporter}

See:

<LinkCard link="guide/exporting#browser"/>

## Settings {#settings}

Click the <carbon-settings-adjust class="inline-icon-btn"/> button in the navigation bar to access additional settings.

### CSS Filters {#css-filters}

> Available since v0.50.0

When presenting on different projectors or displays, colors may appear differently than expected. Slidev provides CSS filter controls to adjust the display in real-time:

- **Invert**: Flip all colors
- **Brightness**: Adjust overall brightness (0.5 - 1.5)
- **Contrast**: Adjust contrast levels (0.5 - 1.5)
- **Saturation**: Adjust color saturation (0.5 - 1.5)
- **Sepia**: Add sepia tone effect
- **Hue Rotate**: Shift all colors by degrees (-180 to 180)

These settings are stored locally and persist across sessions. A dot indicator appears on the settings button when any filter is active.

### Hide Idle Cursor {#hide-idle-cursor}

> Available since v0.50.0

When enabled, the cursor will automatically hide after a period of inactivity during the presentation. This provides a cleaner viewing experience for your audience.

### Slide Scale {#slide-scale}

Choose between "Fit" mode (scales slides to fit the viewport) or "1:1" mode (displays slides at their native resolution).

### Wake Lock {#wake-lock}

When enabled, prevents the screen from dimming or locking during your presentation. Requires browser support for the Wake Lock API.

## Global Layers {#global-layers}

You can add any custom UI below or above your slides for the whole presentation or per-slide:

<LinkCard link="features/global-layers" />
