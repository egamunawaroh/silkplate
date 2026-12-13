import { defineCollection, z } from 'astro:content';
import { glob } from 'astro/loaders';

const wall = defineCollection({
  loader: glob({ base: './src/content/wall', pattern: '**/*.yaml' }),
  schema: ({ image }) =>
    z.object({
      title: z.string().min(3),
      date: z.coerce.date(),
      prompt: z.string().min(10),
      model: z.enum(['z-image-turbo']),
      category: z.string(),
      tags: z.array(z.string()).min(1),
      cover: image(),
      width: z.number().int().positive(),
      height: z.number().int().positive(),
      bytes: z.number().int().positive(),
      format: z.enum(['avif', 'webp']),
      alt: z.string().min(10),
      palette: z.string().regex(/^#[0-9a-f]{6}$/),
      sourceBatch: z.string(),
      seed: z.number().int(),
      // Urutan Home (PRODUCT.md): 1 = hero, 2-4 = plate kecil hero, 1-12 = grid. Unik, dicek di src/lib/walls.ts.
      featured: z.number().int().min(1).max(12).optional(),
    }),
});

export const collections = { wall };
