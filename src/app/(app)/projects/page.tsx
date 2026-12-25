import type { Metadata } from 'next';
import { IconFolder } from '@/components/Icons';
import PlaceholderPage from '@/components/PlaceholderPage';

export const metadata: Metadata = {
  title: 'Projects',
};

export default function ProjectsPage() {
  return (
    <PlaceholderPage
      title="Projects"
      description="Yahan aap ke projects aayenge."
      icon={IconFolder}
      tone="emerald"
    />
  );
}
