import { existsSync } from 'node:fs'
import fs from 'node:fs/promises'
import { resolve } from 'pathe'

export interface DeckIndexEntry {
  name: string
  title: string
  href: string
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;')
}

export function resolveDeckHref(deckName: string, deckBase?: string): string {
  if (deckBase && deckBase !== './')
    return deckBase
  return `./${encodeURIComponent(deckName)}/`
}

export function generateIndexHtml(decks: DeckIndexEntry[]): string {
  const items = decks.map((deck) => {
    const href = escapeHtml(deck.href)
    const title = escapeHtml(deck.title)
    const subtitle = deck.title !== deck.name
      ? `\n            <span class="name">${escapeHtml(deck.name)}</span>`
      : ''
    return `        <li>
          <a href="${href}">
            <span class="title">${title}</span>${subtitle}
          </a>
        </li>`
  }).join('\n')

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Presentations</title>
    <style>
      :root {
        color-scheme: light dark;
        --bg: #ffffff;
        --fg: #18181b;
        --muted: #71717a;
        --card-bg: #fafafa;
        --card-border: #e4e4e7;
        --accent: #2b90b6;
      }
      @media (prefers-color-scheme: dark) {
        :root {
          --bg: #121214;
          --fg: #f4f4f5;
          --muted: #a1a1aa;
          --card-bg: #1c1c20;
          --card-border: #27272a;
          --accent: #3ab9d4;
        }
      }
      * {
        box-sizing: border-box;
      }
      body {
        margin: 0;
        background: var(--bg);
        color: var(--fg);
        font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
        line-height: 1.5;
      }
      main {
        max-width: 42rem;
        margin: 0 auto;
        padding: 3rem 1.5rem;
      }
      h1 {
        margin: 0 0 1.5rem;
        font-size: 1.75rem;
        font-weight: 600;
        letter-spacing: -0.02em;
      }
      ul {
        list-style: none;
        margin: 0;
        padding: 0;
        display: grid;
        gap: 0.75rem;
      }
      a {
        display: flex;
        flex-direction: column;
        gap: 0.125rem;
        padding: 1rem 1.25rem;
        border: 1px solid var(--card-border);
        border-radius: 0.5rem;
        background: var(--card-bg);
        color: inherit;
        text-decoration: none;
        transition: border-color 0.15s ease;
      }
      a:hover,
      a:focus-visible {
        border-color: var(--accent);
      }
      a:focus-visible {
        outline: 2px solid var(--accent);
        outline-offset: 2px;
      }
      .title {
        font-weight: 500;
      }
      .name {
        font-size: 0.875rem;
        color: var(--muted);
      }
    </style>
  </head>
  <body>
    <main>
      <h1>Presentations</h1>
      <nav aria-label="Presentations">
        <ul>
${items}
        </ul>
      </nav>
    </main>
  </body>
</html>
`
}

export async function writeIndexHtml(outDir: string, decks: DeckIndexEntry[]): Promise<boolean> {
  const indexPath = resolve(outDir, 'index.html')
  if (existsSync(indexPath))
    return false
  await fs.mkdir(outDir, { recursive: true })
  await fs.writeFile(indexPath, generateIndexHtml(decks), 'utf-8')
  return true
}
