import { existsSync } from 'node:fs'
import fs from 'node:fs/promises'
import { resolve } from 'pathe'

export interface DeckIndexEntry {
  name: string
  title: string
  href: string
}

const SLIDEV_LOGO_SVG = `<svg class="logo" width="30" height="30" viewBox="0 0 115 115" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
          <defs>
            <linearGradient id="sl-g0" x1="14" y1="6" x2="104" y2="104" gradientUnits="userSpaceOnUse">
              <stop stop-color="#3ACBD4" />
              <stop offset="1" stop-color="#2988B1" />
            </linearGradient>
            <linearGradient id="sl-g1" x1="-9.5" y1="-11" x2="76.08" y2="90" gradientUnits="userSpaceOnUse">
              <stop stop-color="#95F0CF" />
              <stop offset="1" stop-color="#3AB9D5" />
            </linearGradient>
            <linearGradient id="sl-g2" x1="54.66" y1="49.35" x2="59.88" y2="96.36" gradientUnits="userSpaceOnUse">
              <stop stop-color="#FFEB83" />
              <stop offset="0.08" stop-color="#FFDD35" />
              <stop offset="0.6" stop-color="#FFBB13" />
              <stop offset="1" stop-color="#FFA800" />
            </linearGradient>
          </defs>
          <rect x="14" y="14" width="90" height="90" rx="15" fill="url(#sl-g0)" />
          <rect width="90" height="90" rx="45" fill="url(#sl-g1)" />
          <path d="M56.13 63.93C54.95 59.53 54.36 57.34 54.94 55.82C55.45 54.5 56.5 53.45 57.82 52.94C59.34 52.36 61.53 52.95 65.93 54.13L87.76 59.98C92.15 61.15 94.34 61.74 95.37 63C96.26 64.11 96.64 65.53 96.42 66.93C96.17 68.54 94.56 70.15 91.34 73.36L75.36 89.34C72.15 92.56 70.54 94.17 68.93 94.42C67.53 94.64 66.11 94.26 65 93.37C63.74 92.34 63.15 90.15 61.98 85.76L56.13 63.93Z" fill="url(#sl-g2)" />
        </svg>`

const ARROW_SVG = `<svg class="arrow" width="16" height="16" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><path d="M3.5 8h9m0 0-3.5-3.5M12.5 8 9 11.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" /></svg>`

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
  const countLabel = `${decks.length} ${decks.length === 1
    ? 'deck'
    : 'decks'}`
  const items = decks.map((deck, i) => {
    const index = String(i + 1).padStart(2, '0')
    const href = escapeHtml(deck.href)
    const title = escapeHtml(deck.title)
    const subtitle = deck.title !== deck.name
      ? `\n              <span class="name">${escapeHtml(deck.name)}</span>`
      : ''
    return `        <li>
          <a href="${href}">
            <div class="card-top">
              <span class="index">${index}</span>
              ${ARROW_SVG}
            </div>
            <div class="card-body">
              <span class="title">${title}</span>${subtitle}
            </div>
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
        --fg: #121212;
        --muted: #6b7280;
        --border: rgba(156, 163, 175, 0.24);
        --card-bg: #ffffff;
        --card-shadow: 0 1px 2px rgba(0, 0, 0, 0.04);
        --card-hover-shadow: 0 10px 28px -10px rgba(43, 144, 182, 0.24), 0 2px 6px -2px rgba(0, 0, 0, 0.05);
        --pill-bg: rgba(156, 163, 175, 0.1);
        --glow: rgba(58, 185, 212, 0.11);
        --accent: #2b90b6;
        --mono: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace;
      }
      @media (prefers-color-scheme: dark) {
        :root {
          --bg: #121212;
          --fg: #f3f4f6;
          --muted: #9ca3af;
          --border: rgba(156, 163, 175, 0.18);
          --card-bg: rgba(255, 255, 255, 0.03);
          --card-shadow: none;
          --card-hover-shadow: 0 12px 30px -12px rgba(58, 185, 212, 0.26), 0 0 0 1px rgba(58, 185, 212, 0.14);
          --pill-bg: rgba(255, 255, 255, 0.05);
          --glow: rgba(58, 185, 212, 0.13);
          --accent: #3ab9d4;
        }
      }
      * {
        box-sizing: border-box;
      }
      body {
        margin: 0;
        min-height: 100vh;
        display: flex;
        flex-direction: column;
        background:
          radial-gradient(ellipse 75% 38% at 50% -12%, var(--glow), transparent 70%),
          var(--bg);
        color: var(--fg);
        font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
        line-height: 1.5;
        -webkit-font-smoothing: antialiased;
      }
      main {
        flex: 1;
        width: 100%;
        max-width: 960px;
        margin: 0 auto;
        padding: 4.5rem 2rem 3rem;
      }
      header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 1rem;
        padding-bottom: 1.5rem;
        margin-bottom: 2rem;
        border-bottom: 1px solid var(--border);
      }
      .brand {
        display: flex;
        align-items: center;
        gap: 0.75rem;
      }
      .logo {
        flex-shrink: 0;
      }
      h1 {
        margin: 0;
        font-size: 1.5rem;
        font-weight: 600;
        letter-spacing: -0.025em;
        line-height: 1.2;
      }
      .count {
        font-family: var(--mono);
        font-size: 0.75rem;
        color: var(--muted);
        background: var(--pill-bg);
        border: 1px solid var(--border);
        border-radius: 9999px;
        padding: 0.25rem 0.65rem;
        white-space: nowrap;
      }
      ul {
        list-style: none;
        margin: 0;
        padding: 0;
        display: grid;
        grid-template-columns: repeat(auto-fill, minmax(min(340px, 100%), 1fr));
        gap: 1rem;
      }
      li a {
        position: relative;
        overflow: hidden;
        display: flex;
        flex-direction: column;
        justify-content: space-between;
        gap: 1.125rem;
        min-height: 8rem;
        padding: 1.25rem 1.375rem;
        border: 1px solid var(--border);
        border-radius: 0.75rem;
        background: var(--card-bg);
        box-shadow: var(--card-shadow);
        color: inherit;
        text-decoration: none;
        transition: border-color 0.2s ease, transform 0.2s ease, box-shadow 0.2s ease;
      }
      li a::before {
        content: "";
        position: absolute;
        inset: 0 0 auto 0;
        height: 2px;
        background: linear-gradient(90deg, #95f0cf, #3ab9d4, #2b90b6);
        opacity: 0;
        transition: opacity 0.2s ease;
      }
      li a:hover,
      li a:focus-visible {
        border-color: var(--accent);
        transform: translateY(-1px);
        box-shadow: var(--card-hover-shadow);
      }
      li a:hover::before,
      li a:focus-visible::before {
        opacity: 1;
      }
      li a:focus-visible {
        outline: 2px solid var(--accent);
        outline-offset: 2px;
      }
      .card-top {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 0.5rem;
      }
      .index {
        font-family: var(--mono);
        font-size: 0.75rem;
        font-weight: 500;
        letter-spacing: 0.04em;
        color: var(--accent);
        opacity: 0.85;
      }
      .arrow {
        color: var(--muted);
        opacity: 0.55;
        transition: transform 0.2s ease, color 0.2s ease, opacity 0.2s ease;
      }
      li a:hover .arrow,
      li a:focus-visible .arrow {
        color: var(--accent);
        opacity: 1;
        transform: translateX(3px);
      }
      .card-body {
        display: flex;
        flex-direction: column;
        gap: 0.25rem;
      }
      .title {
        font-size: 1.0625rem;
        font-weight: 600;
        line-height: 1.35;
        letter-spacing: -0.015em;
        display: -webkit-box;
        -webkit-line-clamp: 2;
        -webkit-box-orient: vertical;
        overflow: hidden;
      }
      .name {
        font-family: var(--mono);
        font-size: 0.8125rem;
        color: var(--muted);
      }
      .name::after {
        content: "/";
        opacity: 0.5;
      }
      footer {
        width: 100%;
        max-width: 960px;
        margin: 0 auto;
        padding: 1.5rem 2rem 2.5rem;
        text-align: center;
        font-size: 0.8125rem;
        color: var(--muted);
      }
      footer a {
        color: inherit;
        text-decoration: none;
        border-bottom: 1px solid var(--border);
        padding-bottom: 1px;
        transition: color 0.15s ease, border-color 0.15s ease;
      }
      footer a:hover,
      footer a:focus-visible {
        color: var(--accent);
        border-color: var(--accent);
      }
      @media (max-width: 640px) {
        main {
          padding: 2.5rem 1.25rem 2rem;
        }
        footer {
          padding: 1.25rem 1.25rem 2rem;
        }
      }
      @media (prefers-reduced-motion: reduce) {
        li a,
        li a::before,
        .arrow,
        footer a {
          transition: none;
        }
        li a:hover,
        li a:focus-visible,
        li a:hover .arrow,
        li a:focus-visible .arrow {
          transform: none;
        }
      }
    </style>
  </head>
  <body>
    <main>
      <header>
        <div class="brand">
          ${SLIDEV_LOGO_SVG}
          <h1>Presentations</h1>
        </div>
        <span class="count">${countLabel}</span>
      </header>
      <nav aria-label="Presentations">
        <ul>
${items}
        </ul>
      </nav>
    </main>
    <footer>Built with <a href="https://sli.dev" rel="noopener noreferrer">Slidev</a></footer>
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
