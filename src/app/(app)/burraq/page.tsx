import type { Metadata } from 'next';
import { IconBriefcase } from '@/components/Icons';
import PlaceholderPage from '@/components/PlaceholderPage';

export const metadata: Metadata = {
  title: 'Burraq',
};

export default function BurraqPage() {
  return (
    <PlaceholderPage
      title="Burraq"
      description="Burraq ka section."
      icon={IconBriefcase}
      tone="amber"
    />
  );
}
