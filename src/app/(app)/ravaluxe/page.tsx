import type { Metadata } from 'next';
import { IconStorefront } from '@/components/Icons';
import PlaceholderPage from '@/components/PlaceholderPage';

export const metadata: Metadata = {
  title: 'Ravaluxe',
};

export default function RavaluxePage() {
  return (
    <PlaceholderPage
      title="Ravaluxe"
      description="Ravaluxe ka section."
      icon={IconStorefront}
      tone="rose"
    />
  );
}
