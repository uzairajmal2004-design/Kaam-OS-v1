import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Kaam OS',
    short_name: 'Kaam OS',
    description: 'Apna kaam, tasks aur projects manage karne wali app.',
    start_url: '/',
    display: 'standalone',
    orientation: 'portrait',
    background_color: '#F4F7F4',
    theme_color: '#0F6B5C',
    icons: [
      {
        src: '/icon.svg',
        sizes: 'any',
        type: 'image/svg+xml',
        purpose: 'any',
      },
    ],
  };
}
