// Satu file konfigurasi per instance situs. Ubah file ini untuk membuat galeri sendiri.
export interface SiteConfig {
  name: string;
  domain: string;
  /** Buram thumbnail sejak kunjungan pertama (Discreet Mode). Pengunjung tetap bisa mematikannya. */
  discreetByDefault: boolean;
  /** Konten dewasa: pil 18+ di header dan footer, meta rating adult, kalimat batas usia di Terms. */
  adult: boolean;
  /** Frasa teknis generator yang dibuang dari prompt yang tampil dan dicek tidak bocor ke HTML. */
  hiddenPromptPhrases: string[];
  tagline: string;
  /** `numeral` dan `blurb` tampil di Home (chapter) dan kepala indeks kategori. */
  categories: { slug: string; title: string; numeral: string; blurb: string }[];
  ads: {
    publisher: string;
    bannerSideSrc: string;
    bannerSmallSrc: string;
    popunderSrc: string;
    adsenseClient: string;
  };
  perPage: number;
  /** Kode verifikasi kepemilikan situs (meta tag di <head>). Kosongkan bila belum ada. */
  verify: { pinterest: string };
  /** Alamat email kontak dan permintaan takedown. `[ISI]` = baris kontak tidak dirender. */
  contact: string;
}

export const site: SiteConfig = {
  name: 'Silkplate',
  domain: 'example.com',
  discreetByDefault: true,
  adult: true,
  hiddenPromptPhrases: ['no visible nipple'],
  tagline: 'AI-generated phone wallpapers for adults, free for personal use.',
  categories: [
    { slug: 'soft', title: 'Soft', numeral: 'I', blurb: 'Candlelight, knit and linen. Calm portraits against pale backdrops.' },
    { slug: 'lingerie', title: 'Lingerie', numeral: 'II', blurb: 'Lace and silk in dim rooms under warm practical lamp light.' },
    { slug: 'artistic', title: 'Artistic', numeral: 'III', blurb: 'Fine-art studies in linen and sheer fabric under low-key light.' },
    { slug: 'cosplay', title: 'Cosplay', numeral: 'IV', blurb: 'Costume portraits: elves, pirates, sorceresses and cyberpunk street looks.' },
  ],
  ads: {
    publisher: '[ISI: Adsterra publisher id]',
    // Banner 300x250 (detail-side) dan 320x50 (detail-bottom, index-row), unit Adsterra aktif.
    bannerSideSrc: '[ISI: unit side]',
    bannerSmallSrc: '[ISI: unit small]',
    // Popunder; pasang frequency cap di dashboard Adsterra.
    popunderSrc: '[ISI: unit popunder]',
    adsenseClient: '[ISI: ca-pub-]',
  },
  perPage: 24,
  contact: '[ISI: email kontak dan takedown]',
  verify: {
    // Token klaim domain dari akun Pinterest situs ini. Kosong = meta tag tidak dirender.
    pinterest: '',
  },
};
