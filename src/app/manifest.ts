import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Aashi',
    short_name: 'Aashi',
    description: 'Aashi — aap ka personal AI assistant, tasks aur projects sab aik jagah.',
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
