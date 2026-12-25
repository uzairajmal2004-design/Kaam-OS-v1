import type { Metadata } from 'next';
import { IconTag } from '@/components/Icons';
import PlaceholderPage from '@/components/PlaceholderPage';

export const metadata: Metadata = {
  title: 'Custom Products',
};

export default function CustomProductsPage() {
  return (
    <PlaceholderPage
      title="Custom Products"
      description="Custom products ka section."
      icon={IconTag}
      tone="violet"
    />
  );
}
