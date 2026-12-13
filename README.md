# Silkplate

A static gallery for AI-generated phone wallpapers (9:16), built with Astro and Pagefind. Every wallpaper is a "plate": the real file, its exact dimensions and size, the prompt that made it, and a one-tap download. No accounts, no server, no database.

The repo ships with 50 sample wallpapers so it builds and runs as is. **The samples are adult content (18+): AI-generated, fictional adult subjects, some with partial nudity.** The site marks itself 18+ and blurs thumbnails by default; set `adult: false` and `discreetByDefault: false` in `site.config.ts` and replace the samples for a general-audience gallery.

## Features

- **Direct download** of the original file, byte for byte, with dimensions, size and format shown before the click.
- **Lock-screen preview**: toggle a 09:41 clock, date and home bar over the plate to check framing before downloading.
- **Discreet mode**: one header toggle blurs every thumbnail until hover, focus or tap. Default set in `site.config.ts` (`discreetByDefault`); the visitor's choice is kept in `localStorage`.
- **Prompt specimen** with copy-to-clipboard and a fallback when the clipboard is blocked.
- **Similar plates** ranked by shared tags, category and palette distance.
- **Search** with Pagefind (built at `npm run build`, works offline, no service).
- Category and tag indexes with pagination, RSS, sharded sitemap with `image:image`, `ImageObject` JSON-LD.
- Reserved ad slots that render only once an ad unit is configured.

## Quick start

Requires Node 22+.

```sh
npm install
npm run dev            # search does not work in dev; Pagefind is built at build time
npm run build          # prebuild checks assets and metadata, postbuild builds the search index
npm run preview
```

## Configuration

Everything instance-specific lives in `site.config.ts`: name, domain, categories (with numeral and blurb), `adult` (18+ marks and rating meta), `discreetByDefault`, `hiddenPromptPhrases` (generator phrases hidden from the displayed prompt and blocked from the built HTML), ad units, items per page, contact address and Pinterest verification. Values written as `[ISI: ...]` are treated as unset, and the elements that depend on them are not rendered. Also set `site` in `astro.config.mjs`.

## Content

One wallpaper = one image plus one YAML file in `src/content/wall/`, sharing a name that ends in a number (`sp-soft-002`); the number becomes the plate number.

```yaml
title: "Moonlit Ridge"
date: "2026-12-10T21:02:43+00:00"
prompt: "A moonlit ridge above a sea of cloud, cold blue light, distant lone tower"
model: "z-image-turbo"
category: "landscapes"                 # a slug from site.config.ts
tags: ["night", "mountain", "tower"]   # 3-5 lowercase single words
cover: "./moonlit-ridge-001.webp"
width: 1728
height: 3072
bytes: 118368                          # must match the file
format: "webp"
alt: "Moonlit ridge above a cloud sea"
palette: "#061626"                     # shown behind the plate while it loads
sourceBatch: "sample"
seed: -1
featured: 1                            # optional, 1-12, unique: order on the home page
```

The build stops with a clear message when a field is missing, when `bytes`, dimensions or the 9:16 ratio do not match the file (`scripts/qa/check-assets.mjs`), or when titles or alts repeat, tags break the rules, or `featured` values collide (`scripts/qa/check-meta.mjs`). `hiddenPromptPhrases` from `site.config.ts` (plus `GUARD_PHRASES`, comma separated) must not appear in titles, alts, tags or the built HTML; `BANNED_TAGS` blocks unwanted tags.

`scripts/gen/` holds a WaveSpeed z-image-turbo batch client (`batch.py`: CSV in, images plus YAML out). It reads `WAVESPEED_API_KEY` from the environment; see `.env.example`.

## Verification

```sh
npx playwright install chromium   # once
npm run verify
```

`verify` runs a full build, then checks every route at 1440x900 and 375x812: console errors, failed assets, horizontal overflow, 44 px touch targets, labelled inputs, the download button inside the first screen, no em dash in visible text, and ad slot space when ads are on. Then content scenarios (schema, internal links, search, RSS, copy button), interaction scenarios (focus, keyboard flows for Discreet and the lock-screen preview, corrupted storage, reduced motion, CLS, a 15 KB JS budget on the plate page), a first-load budget (home 260 KB, plate 200 KB at 375 px) and a `dist/` audit (source maps, secrets, unset `[ISI]` values). Routes and selectors are in `verify.config.mjs`.

If another `astro preview` for the same project is already running, run `VERIFY_STATIC=1 npm run verify` to serve `dist/` with the bundled static server instead.

Selectors the scenarios rely on: `[data-primary-cta]`, `[data-discreet-toggle]`, `html.discreet`, `[data-view="clean"]` / `[data-view="lock"]`, `[data-plate]`, `[data-copy]`, `[data-ad-slot]`.

## Design

Dark green-black canvas, Bodoni Moda display, Hanken Grotesk body, IBM Plex Mono for technical notes, square controls, one warm accent for active and focus states. Tokens are at the top of `src/styles/global.css`. Fonts are self-hosted (OFL; licences in `src/assets/fonts/`).

## Licence

Code: MIT (see `LICENSE`). The sample wallpapers in `src/content/wall/` (adult, 18+) are included for demonstration only and are not covered by the code licence; replace them with your own. Fonts keep their own OFL licences.
