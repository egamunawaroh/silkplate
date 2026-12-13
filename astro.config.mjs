// @ts-check
import { defineConfig } from 'astro/config';
export default defineConfig({
  site: 'https://example.com',
  build: { format: 'directory' },
  image: { responsiveStyles: true },
});
