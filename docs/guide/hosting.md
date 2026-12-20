---
outline: deep
---

# Building and Hosting

Slidev is designed to run as a web server when you are editing or presenting your slides. However, after the presentation, you may still want to share your **interactive** slides with others. This guide will show you how to build and host your slides.

## Build as a SPA {#spa}

You can build the slides into a static [Single-page application (SPA)](https://developer.mozilla.org/en-US/docs/Glossary/SPA) via the following command:

```bash
$ slidev build
```

By default, the generated files are placed in the `dist` folder.

### Preview Locally {#preview}

You can preview the built output locally with [`slidev preview`](/builtin/cli#preview):

```bash
$ slidev preview
```

Or build and start the preview server in one step:

```bash
$ slidev build --serve
```

`slidev preview` automatically infers `--base` from the built `index.html` when omitted and serves SPA fallbacks for direct slide routes (such as `/2` or `/presenter/1`). Pass `--out`, `--port`, `--open`, or `--remote` as needed. Note that `--serve` is supported for single-entry builds only.

### Base Path {#base}

To deploy your slides under sub-routes, you need to pass the `--base` option. The `--base` path **must begin and end with a slash `/`**. For example:

```bash
$ slidev build --base /talks/my-cool-talk/
```

When referencing files from the [`public` folder](/custom/directory-structure#public) inside slide frontmatter or headmatter, use the `${BASE_URL}` placeholder so the path resolves against the configured `--base` URL:

```md
---
background: ${BASE_URL}/cover.jpg
image:
  src: ${BASE_URL}/hero.png
---
```

Both `${BASE_URL}/hero.png` and `${BASE_URL}hero.png` resolve to `/talks/my-cool-talk/hero.png` (or `/hero.png` with the default base `/`) without duplicate slashes. This works recursively across nested frontmatter objects, arrays, `defaults`, and headmatter options such as `themeConfig` and `favicon`.

If you are authoring a custom layout or theme that reads asset paths from frontmatter, you can also use the `resolveAssetUrl` helper exported from `@slidev/client`. See [Writing Layouts](/guide/write-layout#resolving-asset-urls).

Refer to [Vite's documentation](https://vitejs.dev/guide/build.html#public-base-path) for more details.

### Output directory {#output-directory}

You can change the output directory using `--out`.

```bash
$ slidev build --out my-build-folder
```

### Remove speaker notes {#without-notes}

If you are sharing the built slides publicly and don't want to include your speaker notes, run the build with `--without-notes`:

```bash
$ slidev build --without-notes
```

### Multiple Builds {#multiple-builds}

You can build multiple slide decks in one go by passing multiple markdown files as arguments:

```bash
$ slidev build slides1.md slides2.md
```

Or if your shell supports it, you can use a glob pattern:

```bash
$ slidev build *.md
```

In this case, each input file will generate a folder containing the build in the output directory, along with a root `index.html` listing all decks (pass `--no-index` to opt out; an existing `index.html` is never overwritten). See <LinkInline link="features/multi-entry-build" /> for more details.

### Examples {#examples}

Here are a few examples of the exported SPA:

- [Demo Slides](https://sli.dev/demo/starter)
- [Composable Vue](https://talks.antfu.me/2021/composable-vue) by [Anthony Fu](https://github.com/antfu)
- More in [Showcases](../resources/showcases)

### Options {#options}

<LinkCard link="features/multi-entry-build" />
<LinkCard link="features/build-with-pdf" />
<LinkCard link="features/bundle-remote-assets" />

## Hosting {#hosting}

We recommend using `npm init slidev@latest` to scaffold your project, which contains the necessary configuration files for hosting services out-of-the-box.

### GitHub Pages {#github-pages}

To deploy your slides on [GitHub Pages](https://pages.github.com/) via GitHub Actions, follow these steps:

1. In your repository, go to `Settings` > `Pages`. Under `Build and deployment`, select `GitHub Actions`. (Do not choose `Deploy from a branch` and upload the `dist` directory, which is not recommended.) Alternatively, the `enablement: true` option in `configure-pages` can auto-enable Pages for you.
2. Create `.github/workflows/deploy.yml` with the following content to deploy your slides to GitHub Pages via GitHub Actions.

::: details deploy.yml

```yaml
name: Deploy pages

on:
  workflow_dispatch:
  push:
    branches: [main, master]

permissions:
  contents: read
  pages: write
  id-token: write

concurrency:
  group: pages
  cancel-in-progress: false

jobs:
  build:
    runs-on: ubuntu-latest

    steps:
      - uses: actions/checkout@v7

      - uses: actions/setup-node@v6
        with:
          node-version: 'lts/*'

      - name: Setup @antfu/ni
        run: npm i -g @antfu/ni

      - name: Install dependencies
        run: nci

      - name: Build
        run: nr build --base /${{github.event.repository.name}}/

      - name: Setup Pages
        uses: actions/configure-pages@v6
        with:
          enablement: true

      - uses: actions/upload-pages-artifact@v5
        with:
          path: dist

  deploy:
    environment:
      name: github-pages
      url: ${{ steps.deployment.outputs.page_url }}
    needs: build
    runs-on: ubuntu-latest
    name: Deploy
    steps:
      - name: Deploy to GitHub Pages
        id: deployment
        uses: actions/deploy-pages@v5
```

:::

3. Commit and push the changes to your repository. The GitHub Actions workflow will automatically deploy your slides to GitHub Pages every time you push to the `main` branch.
4. You can access your slides at `https://<username>.github.io/<repository-name>/`.

#### Multiple slide decks on one site {#github-pages-multiple-decks}

You can also publish several slide decks on one GitHub Pages site, each in its own folder, for example `https://<username>.github.io/talks/intro/` and `https://<username>.github.io/talks/workshop/`. Build each of them with its own [base path](#base) and [output directory](#output-directory), then publish the `dist` folder:

```bash
$ slidev build intro.md --base /talks/intro/ --out dist/intro
$ slidev build workshop.md --base /talks/workshop/ --out dist/workshop
```

With this layout, `/talks/intro/` works, but opening or refreshing a link to a single slide, such as `/talks/intro/11`, shows the GitHub Pages 404 page. Slidev writes a `404.html` into every build to handle these links, but GitHub Pages only uses the [`404.html` at the root of the site](https://docs.github.com/en/pages/getting-started-with-github-pages/creating-a-custom-404-page-for-your-github-pages-site), not the ones inside each folder.

There are two ways to make links to single slides work:

- Set `routerMode: hash` in the [headmatter](/custom/#headmatter) of each slide deck. The links then look like `/talks/intro/#/11` and need no fallback.
- Keep the default links, and add one `404.html` at the root of the published folder (`dist/404.html` in the example above). It loads the slide deck the link belongs to, so the address stays the same and the requested slide opens.

::: details 404.html

```html
<!doctype html>
<meta charset="utf-8">
<title>Not found</title>
<p>Not found</p>
<script type="module">
  const prefix = '/talks/' // Public path to the published site
  const route = /^(?:\d+|presenter(?:\/(?:\d+|print))?|overview|notes(?:-edit)?|entry|print|export(?:\/\d+)?)\/?$/

  async function openDeck() {
    if (!location.pathname.startsWith(prefix))
      return
    const [deck, ...rest] = location.pathname.slice(prefix.length).split('/')
    if (!/^[\w.-]+$/.test(deck) || !route.test(rest.join('/')))
      return

    const response = await fetch(prefix + deck + '/index.html', { redirect: 'error' })
    if (!response.ok)
      return
    const html = await response.text()
    if (html.includes('id="app"')) {
      document.open()
      document.write(html)
      document.close()
    }
  }

  openDeck().catch(() => { /* Keep the Not found page on network errors. */ })
</script>
```

:::

Set `prefix` to the part of the path before the slide deck folders: `/<repository-name>/` for a project site, or `/` for a user or organization site at `https://<username>.github.io/` and for a custom domain that serves the folders at its root. The folder names can contain letters, digits, dots, underscores, and hyphens.

::: warning
This fallback needs JavaScript, and the response for the link itself still has the HTTP status 404, so search engines and link previews may not pick up links to single slides. If that matters to you, use the hash mode above, or a host with rewrite rules such as [Netlify](#netlify), with one rule for each slide deck.
:::

### Netlify

Create `netlify.toml` in your project root with the following content:

::: details netlify.toml

```toml
[build]
publish = 'dist'
command = 'npm run build'

[build.environment]
NODE_VERSION = '24'

[[redirects]]
from = '/*'
to = '/index.html'
status = 200
```

:::

Then go to your [Netlify dashboard](https://netlify.com/) and create a new site with the repository.

### Vercel

Create `vercel.json` in your project root with the following content:

::: details vercel.json

```json
{
  "rewrites": [
    { "source": "/(.*)", "destination": "/index.html" }
  ]
}
```

:::

Then go to your [Vercel dashboard](https://vercel.com/) and create a new site with the repository.

### Cloudflare Workers {#cloudflare-workers}

Create `wrangler.jsonc` in your project root with the following content, so that Workers serves `index.html` for paths like `/2` or `/presenter/1`:

::: details wrangler.jsonc

```jsonc
{
  "name": "my-slides",
  "compatibility_date": "2026-11-01",
  "assets": {
    "directory": "./dist",
    "not_found_handling": "single-page-application"
  }
}
```

:::

`slidev build` also writes a `_redirects` file with a catch-all rule for hosts that read it. Workers rejects that rule as an infinite loop, so the deploy fails with `Invalid _redirects configuration`. Slidev does not write the file when the build output already has one, so add an empty `public/_redirects` to your project.

Then build your slides and deploy them with `npx wrangler deploy`, or connect the repository in your [Cloudflare dashboard](https://dash.cloudflare.com/).

### Zephyr Cloud {#zephyr-cloud}

To deploy your Slidev deck on [Zephyr Cloud](https://zephyr-cloud.io/), you can add Zephyr support to an existing Slidev project with:

```bash
npx with-zephyr@latest
```

This codemod detects your bundler (Slidev uses Vite) and updates your config for Zephyr Cloud.

After setup, run your normal build command, for example:

```bash
npm run build
```

When the build runs with Zephyr enabled, your app is deployed and Zephyr Cloud returns a preview URL.

::: info
Zephyr Cloud is a bit different from most hosting providers: every `build` run triggers a deployment.
:::

### deed.page {#deed-page}

[deed.page](https://deed.page) hosts static sites without an account. Build your slides, pack the `dist` folder and upload it with one HTTP `PUT`:

```bash
npm run build
tar -C dist -czf slides.tar.gz .
curl -T slides.tar.gz -H "X-Spa: 1" "https://deed.page/v1/sites?slug=my-slides"
```

The `X-Spa: 1` header serves `index.html` for unknown paths, so links to individual slides such as `/2` or `/presenter/1` keep working. The response contains the live `https://my-slides.deed.page/` URL and a token; send the token as `Authorization: Bearer <token>` to publish updates to the same slug. See the [deed.page docs](https://deed.page/docs) for limits and larger uploads.

### BrewPage {#brewpage}

[BrewPage](https://brewpage.app) hosts temporary copies of a static site without an account, which suits sharing a deck for a talk or a review. Build your slides with hash routing, zip the `dist` folder and upload it:

```bash
npx slidev build --router-mode hash
rm -f slides.zip
(cd dist && zip -qr ../slides.zip .)
curl -F "archive=@slides.zip" "https://brewpage.app/api/sites?ttl=7"
```

Hash routing is needed because BrewPage has no fallback to `index.html`: links such as `/#/2` work, `/2` does not. `ttl` is the number of days the deck stays up. The response contains the live `link` and an `ownerToken`, which you need to update or delete the deck.

One upload can hold up to 200 files and 20 MB, with 5 MB per file. A deck that uses both Mermaid and LaTeX can go over 200 files, and the Monaco editor's TypeScript worker is larger than 5 MB, so it is left out of the upload. BrewPage also shows a small tab and a promo card that viewers can close. See the [BrewPage API docs](https://brewpage.app/api) for the details.

### Host on Docker {#docker}

If you need a rapid way to run a presentation with containers, you can use the prebuilt [docker image](https://hub.docker.com/r/tangramor/slidev) maintained by [tangramor](https://github.com/tangramor), or build your own.

::: details Use the Docker Image

Just run the following command in your work folder:

```bash
docker run --name slidev --rm -it \
    --user node \
    -v ${PWD}:/slidev \
    -p 3030:3030 \
    -e NPM_MIRROR="https://registry.npmmirror.com" \
    tangramor/slidev:latest
```

**_Note_**: You can use `NPM_MIRROR` to specify a npm mirror to speed up the installation process.

If your work folder is empty, it will generate a template `slides.md` and other related files under your work folder, and launch the server on port `3030`.

You can access your slides from `http://localhost:3030/`

To create an Docker Image for your slides, you can use the following Dockerfile:

```Dockerfile
FROM tangramor/slidev:latest

ADD . /slidev
```

Create the docker image: `docker build -t myslides .`

And run the container: `docker run --name myslides --rm --user node -p 3030:3030 myslides`

You can visit your slides at `http://localhost:3030/`

:::
