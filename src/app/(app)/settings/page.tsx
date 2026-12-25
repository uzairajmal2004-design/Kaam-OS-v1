import type { Metadata } from 'next';
import { IconSettings } from '@/components/Icons';
import PlaceholderPage from '@/components/PlaceholderPage';

export const metadata: Metadata = {
  title: 'Settings',
};

export default function SettingsPage() {
  return (
    <PlaceholderPage
      title="Settings"
      description="Yahan app ki settings aayengi."
      icon={IconSettings}
      tone="slate"
    />
  );
}
