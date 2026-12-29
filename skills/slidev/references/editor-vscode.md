---
name: vscode-extension
description: Manage slides visually in VS Code
---

# VS Code Extension

Manage slides visually in VS Code.

## Installation

Install from VS Code Marketplace: `antfu.slidev`

## Features

- Preview slides in side panel (including remote and Docker-hosted localhost servers)
- Slides tree view with nested slide grouping (`nested: true`)
- Drag and drop to reorder slides (the dropped slide goes right after the drop target; the first slide can't be moved)
- Right-click **Delete Slide** in the slides tree (not for the first slide, imported slides, or slides in a nested group)
- Folding for slide blocks
- Clickable navigation (`Ctrl`/`Cmd`+Click) to imported code snippets (`<<<`)
- Multiple project support
- One-click dev server start

## Usage

1. Click `Slidev` icon in activity bar
2. Projects tree shows all Slidev projects in workspace
3. Slides tree shows slides in active project
4. Preview panel shows live preview

## Commands

Type `Slidev` in command palette to see available commands.

## Configuration

Include specific files as Slidev entries:

```json
{
  "slidev.include": ["**/presentation.md"]
}
```

Custom dev command:

```json
{
  "slidev.dev-command": "pnpm slidev ${args}"
}
```

Connect to a server running on another machine (default `localhost`):

```json
{
  "slidev.host": "192.168.1.20"
}
```

## Placeholders

- `${args}` - All CLI arguments
- `${port}` - Port number
