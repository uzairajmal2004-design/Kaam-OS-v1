'use client';

import { useRouter } from 'next/navigation';
import { useTransition } from 'react';
import { IconRefresh } from './Icons';

type RetryButtonProps = {
  label?: string;
};

export default function RetryButton({ label = 'Dobara koshish karein' }: RetryButtonProps) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  return (
    <button
      type="button"
      className="btn btn-secondary btn-sm"
      onClick={() => startTransition(() => router.refresh())}
      disabled={pending}
    >
      <IconRefresh className={pending ? 'spin' : undefined} />
      <span>{pending ? 'Koshish ho rahi hai...' : label}</span>
    </button>
  );
}
