import { getCollection, type CollectionEntry } from 'astro:content';
import { site } from '../../site.config';

export type Wall = CollectionEntry<'wall'>;

const byNewest = (a: Wall, b: Wall) => +b.data.date - +a.data.date || a.id.localeCompare(b.id);

let cache: Wall[] | null = null;

/** Semua wallpaper, terbaru dulu. Build gagal bila `featured` ganda. */
export async function allWalls(): Promise<Wall[]> {
  if (cache) return cache;
  const items = (await getCollection('wall')).sort(byNewest);
  const seen = new Map<number, string>();
  for (const e of items) {
    const f = e.data.featured;
    if (f === undefined) continue;
    const other = seen.get(f);
    if (other) throw new Error(`featured: ${f} dipakai ganda oleh "${other}" dan "${e.id}". Setiap nilai 1-12 hanya boleh satu wallpaper.`);
    seen.set(f, e.id);
  }
  cache = items;
  return items;
}

/** 12 untuk Home: `featured` 1-12 urut naik, sisanya diisi yang terbaru. */
export async function homeWalls(): Promise<Wall[]> {
  const items = await allWalls();
  const picked = items.filter((e) => e.data.featured !== undefined).sort((a, b) => a.data.featured! - b.data.featured!);
  const rest = items.filter((e) => e.data.featured === undefined);
  return [...picked, ...rest].slice(0, 12);
}

export async function inCategory(slug: string): Promise<Wall[]> {
  return (await allWalls()).filter((e) => e.data.category === slug);
}

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

/**
 * Wallpaper paling mirip: tag sama paling berat, lalu kategori sama,
 * lalu kedekatan warna `palette`. Lintas kategori boleh, supaya tema seperti "winter" saling menaut.
 */
export async function similarWalls(entry: Wall, n: number): Promise<Wall[]> {
  const tags = new Set(entry.data.tags);
  const base = rgb(entry.data.palette);
  const score = (e: Wall) => {
    const shared = e.data.tags.filter((t) => tags.has(t)).length;
    const c = rgb(e.data.palette);
    const dist = Math.hypot(c[0] - base[0], c[1] - base[1], c[2] - base[2]) / 441.7; // 0..1
    return shared * 3 + (e.data.category === entry.data.category ? 2 : 0) + (1 - dist) * 2;
  };
  return (await allWalls())
    .filter((e) => e.id !== entry.id)
    .map((e) => [score(e), e] as const)
    .sort((a, b) => b[0] - a[0] || a[1].id.localeCompare(b[1].id))
    .slice(0, n)
    .map(([, e]) => e);
}

export function categoryOf(slug: string) {
  const c = site.categories.find((x) => x.slug === slug);
  if (!c) throw new Error(`Kategori "${slug}" tidak ada di site.config.ts`);
  return c;
}

/** Nomor plate dari akhiran slug (`sp-soft-002` -> `PL.002`); urutan arsip, bukan peringkat. */
export const plateNo = (e: Wall) => `PL.${e.id.match(/(\d+)$/)?.[1] ?? e.id}`;

/** Catatan plate di bawah kartu: `1728 x 3072 · 218 KB · WEBP`. */
export const plateNote = (e: Wall) => `${e.data.width}\u00a0x\u00a0${e.data.height} · ${kb(e.data.bytes)} · ${e.data.format.toUpperCase()}`;

/** Prompt yang tampil dan disalin, tanpa frasa teknis `site.hiddenPromptPhrases`. */
export const cleanPrompt = (e: Wall) =>
  site.hiddenPromptPhrases.reduce((p, w) => p.replace(new RegExp(`,?\\s*${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*`, 'gi'), ''), e.data.prompt).trim();

// Spasi tak-putus supaya angka dan satuan tidak terpisah di baris sempit.
export const kb = (bytes: number) => `${Math.round(bytes / 1024)}\u00a0KB`;
export const dims = (e: Wall) => `${e.data.width} x ${e.data.height} px`;
export const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** Satu ukuran untuk semua file bila memang sama; null bila campur. */
export async function sharedDims(): Promise<string | null> {
  const items = await allWalls();
  const set = new Set(items.map((e) => `${e.data.width} x ${e.data.height} px`));
  return set.size === 1 ? [...set][0] : null;
}

/** Tag terbanyak dari sekumpulan wallpaper. */
export function topTags(items: Wall[], n: number): string[] {
  const count = new Map<string, number>();
  for (const e of items) for (const t of e.data.tags) count.set(t, (count.get(t) ?? 0) + 1);
  return [...count.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, n).map(([t]) => t);
}

/**
 * Tag suasana untuk pil: tag terbanyak tanpa kata warna rambut dan kulit. Kata-kata itu pecahan frasa prompt
 * ("dark brown hair", "fair skin") yang ikut jadi tag saat metadata ditulis; halaman /tag/-nya tetap ada, hanya tidak dipromosikan.
 */
const APPEARANCE = new Set(['brown', 'black', 'dark', 'deep', 'fair', 'tan', 'olive', 'copper', 'honey', 'blonde', 'hair', 'warm', 'key', 'red', 'auburn', 'pale', 'light', 'golden', 'skin', 'silver', 'white', 'grey', 'gray', 'chestnut', 'freckled', 'jet', 'her', 'low', 'against', 'off']);
export function moodTags(items: Wall[], n: number): string[] {
  return topTags(items, n + APPEARANCE.size).filter((t) => !APPEARANCE.has(t)).slice(0, n);
}

/** Nilai `[ISI: ...]` belum diisi: elemen yang bergantung padanya tidak dirender. */
export const isFilled = (v: string) => !/^\[ISI/i.test(v.trim());
