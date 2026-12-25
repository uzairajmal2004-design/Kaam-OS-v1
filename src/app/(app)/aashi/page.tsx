import type { Metadata } from 'next';
import AashiClient from '@/components/AashiClient';

export const metadata: Metadata = {
  title: 'Aashi',
};

export default function AashiPage() {
  return <AashiClient />;
}
