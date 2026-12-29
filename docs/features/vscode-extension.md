---
relates:
  - VS Code: https://code.visualstudio.com/
  - View in Marketplace: https://marketplace.visualstudio.com/items?itemName=antfu.slidev
  - View in OVSX: https://open-vsx.org/extension/antfu/slidev
tags: [editor]
description: |
  Help you better organize your slides and have a quick overview of them.
---

# VS Code Extension

<p align="center">
    <a href="https://github.com/slidevjs/slidev" target="_blank">
        <img src="https://cdn.jsdelivr.net/gh/slidevjs/slidev/assets/logo-for-vscode.png" alt="Slidev" width="300" />
    </a>
</p>

<a href="https://marketplace.visualstudio.com/items?itemName=antfu.slidev" target="__blank">
  <img inline src="https://img.shields.io/visual-studio-marketplace/v/antfu.slidev.svg?color=4EC5D4&amp;label=VS%20Code%20Marketplace&logo=visual-studio-code" alt="Visual Studio Marketplace Version" />
</a> &nbsp;
<a href="https://marketplace.visualstudio.com/items?itemName=antfu.slidev" target="__blank">
  <img inline src="https://img.shields.io/visual-studio-marketplace/d/antfu.slidev.svg?color=2B90B6" alt="Visual Studio Marketplace Downloads" />
</a>

The VS Code extension provides some features to help you better organize your slides and have a quick overview of them.

### Features

- Preview slides in the side panel (including remote and Docker-hosted servers)
- Slides tree view with slide numbers and nested slide grouping
- Re-ordering slides via drag and drop
- Deleting slides from the slides tree view
- Folding for slide blocks
- Clickable navigation to imported code snippets (`<<<`)
- Multiple slides project support
- Start the dev server with one click
- AI/Copilot integration via Language Model Tools

![](https://github.com/slidevjs/slidev/assets/63178754/2c9ba01a-d21f-4b33-b6b6-4e249873f865)

<TheTweet id="1395333405345148930" />

<TheTweet id="1789684139152810151" />

### Installation

You can install the extension from the [VS Code Marketplace](https://marketplace.visualstudio.com/items?itemName=antfu.slidev) or the [Open VSX Registry](https://open-vsx.org/extension/antfu/slidev).

### Usage

Click the `Slidev` icon in the activity bar to open the **Slidev panel**. In the Slidev panel, you can see the projects tree view, slides tree view, and the preview webview.

In the **projects tree view**, you can see the Slidev projects loaded in your workspace. You can click the item to open the corresponding file, and click the <codicon-eye /> icon over it to switch the active project. The <codicon-add /> icon allows you to load a slides project that wasn't scanned automatically.

In the **slides tree view**, you can see all the slides in the active project. You can click the item to move your cursor to the slide in the editor, and drag and drop to reorder the slides. A dropped slide is placed right after the slide you drop it on, and the first slide stays in place. Right-click a slide and choose **Delete Slide** to remove it from the Markdown file. The first slide (which holds the headmatter), imported slides, and slides in a nested group can't be deleted this way.

In the **preview webview**, you can click the <codicon-run-all /> icon to start the dev server and click the <codicon-globe /> icon to open the slides in the browser. Toggle <codicon-lock /> icon to sync/unsync the preview navigation with the editor cursor.

There are also some **commands** you can use. Type `Slidev` in the command palette to see them.

#### Project Discovery {#project-discovery}

Any `.md` file in your workspace can activate the extension. By default, Slidev only looks for entries matching `**/slides.md`.

Setting `slidev.include` replaces the default array. To pick up `presentation.md` alongside `slides.md`, include both patterns in `.vscode/settings.json`.

```json
{
  "slidev.include": ["**/slides.md", "**/presentation.md"]
}
```

By default (`slidev.force-enabled` is `null`), the Slidev panel becomes available when the first project loads. It stays available for the rest of the session, even if you remove all projects.

To enable the panel sooner, run **Slidev: Force enable Slidev extension** from the Command Palette.

#### Dev Command {#dev-command}

You can customize the command to start dev server by setting the `slidev.dev-command` configuration. The default value is `npm exec -c 'slidev ${args}'`.

The configured command can contain placeholders:

- `${args}`: All CLI arguments. e.g. `slides.md --port 3000 --remote`
- `${port}`: The port number. e.g. `3000`

Examples:

- Global installation: `slidev ${args}`
- For PNPM users, you can set it to `pnpm slidev ${args}`.
- For [code-server](https://coder.com/docs/code-server/) users, you can set it to `pnpm slidev ${args} --base /proxy/${port}/`. This will make the dev server accessible at `http://localhost:8080/proxy/3000/`.

#### Server Host {#host}

By default, the preview connects to the Slidev server on `localhost`. If the server is running on another machine, set `slidev.host` to its hostname or IP address:

```json
{
  "slidev.host": "192.168.1.20"
}
```

Make sure the server is reachable from your machine, for example by starting it with `slidev --remote`.

Since the remote server reports the path of the slides on its own machine, the preview is matched to your project by port rather than by path, so make sure `slidev.port` (or the project's port) matches the remote server. The same port-based fallback also applies automatically on `localhost` when a Slidev server runs inside Docker or a container whose reported entry path does not exist on the host filesystem.

#### Snippet Navigation {#snippet-navigation}

Code snippet imports using `<<<` (both relative paths and `@/` project-root paths, including `#region` suffixes) become clickable document links in VS Code. Use **Ctrl+Click** (**Cmd+Click** on macOS) to jump directly to the referenced file. See <LinkInline link="features/import-snippet" />.

#### Slides Tree View {#slides-tree}

> Available since v0.52.0

The slides tree view shows all slides in your presentation with their slide numbers and titles. Each slide is displayed as `{slideNo}. {title}` making it easy to navigate to specific slides. Slides marked with `nested: true` are grouped under their parent slide (see <LinkInline link="features/nested-slides" />).

#### AI/Copilot Integration {#ai-integration}

> Available since v0.52.0

The extension provides Language Model Tools that allow VSCode's Copilot and other AI assistants to interact with your Slidev project. The following tools are available:

- `slidev_getActiveSlide` - Get information about the current active slide and project
- `slidev_getSlideContent` - Retrieve the content of a specific slide by number
- `slidev_getAllSlideTitles` - List all slide titles in the presentation
- `slidev_findSlideNoByTitle` - Find a slide number by its title
- `slidev_listEntries` - List all loaded Slidev project entries
- `slidev_getPreviewPort` - Get the preview server port for a project
- `slidev_chooseEntry` - Switch the active Slidev entry

These tools enable AI assistants to help you navigate, edit, and understand your slides more effectively.
