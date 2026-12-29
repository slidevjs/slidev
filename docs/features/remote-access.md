---
relates:
  - guide/ui
  - features/clicker-mode
  - CLI: builtin/cli
  - Cloudflare Quick Tunnels: https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/do-more-with-tunnels/trycloudflare/
tags: [remote, tool]
description: |
  Access your presentation remotely with Slidev's remote access feature.
---

# Remote Access

You can run your presentation with remote access by using the `--remote` flag:

::: code-group

```bash [pnpm]
pnpm dev --remote
# i.e. slidev --remote
```

```bash [npm]
npm run dev -- --remote
# i.e. slidev --remote
```

```bash [yarn]
yarn dev --remote
# i.e. slidev --remote
```

```bash [bun]
bun dev --remote
# i.e. slidev --remote
```

```bash [deno]
deno run dev --remote
# i.e. slidev --remote
```

```bash [vlt]
vlt run dev -- --remote
# i.e. slidev --remote
```

:::

Remote sessions disable slide editing, the MCP server, and optional dependency installation. To use these features, restart Slidev locally without `--remote` or `--tunnel`.

## Password Protection

If you want to share your slides but don't want other people to access the presenter mode, clicker mode, or overview, you can pass a password to the option, i.e. `--remote=your_password`. Then the password is required when accessing those routes.

## Mobile Clicker

When `--remote` is enabled, open the remote control entry URL on your phone and choose **Clicker** (or visit `/clicker` directly) to turn your phone into a two-button wireless clicker with speaker notes and timer. See <LinkInline link="features/clicker-mode" />.

## Remote Tunnel

You can open a [Cloudflare Quick Tunnels](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/do-more-with-tunnels/trycloudflare/) to expose your local server to the internet. This way, you can share your slides with others without setting up a server.

::: code-group

```bash [pnpm]
pnpm dev --remote --tunnel
# i.e. slidev --remote --tunnel
```

```bash [npm]
npm run dev -- --remote --tunnel
# i.e. slidev --remote --tunnel
```

```bash [yarn]
yarn dev --remote --tunnel
# i.e. slidev --remote --tunnel
```

```bash [bun]
bun dev --remote --tunnel
# i.e. slidev --remote --tunnel
```

```bash [deno]
deno run dev --remote --tunnel
# i.e. slidev --remote --tunnel
```

```bash [vlt]
vlt run dev -- --remote --tunnel
# i.e. slidev --remote --tunnel
```

:::
