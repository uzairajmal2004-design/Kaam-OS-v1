'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState, type ComponentType, type ReactNode, type SVGProps } from 'react';
import { logoutAction } from '@/app/(app)/actions';
import AndroidBridgeSync from './AndroidBridgeSync';
import BrandMark from './BrandMark';
import ReminderWatcher from './ReminderWatcher';
import AashiGlobalVoice from './aashi/AashiGlobalVoice';
import { AashiVoiceProvider } from './aashi/AashiVoiceProvider';
import {
  IconBell,
  IconBriefcase,
  IconCheckCircle,
  IconChevronRight,
  IconFolder,
  IconGrid,
  IconHome,
  IconLogout,
  IconMic,
  IconSettings,
  IconStorefront,
  IconTag,
  IconX,
} from './Icons';

type IconComponent = ComponentType<SVGProps<SVGSVGElement>>;

const TABS: { href: string; label: string; icon: IconComponent; highlight?: boolean }[] = [
  { href: '/dashboard', label: 'Dashboard', icon: IconHome },
  { href: '/my-tasks', label: 'My Tasks', icon: IconCheckCircle },
  { href: '/aashi', label: 'Aashi', icon: IconMic, highlight: true },
  { href: '/projects', label: 'Projects', icon: IconFolder },
];

const MORE_SECTIONS: {
  href: string;
  label: string;
  description: string;
  icon: IconComponent;
  tone: 'amber' | 'rose' | 'violet' | 'slate';
}[] = [
  {
    href: '/burraq',
    label: 'Burraq',
    description: 'Burraq ka section.',
    icon: IconBriefcase,
    tone: 'amber',
  },
  {
    href: '/ravaluxe',
    label: 'Ravaluxe',
    description: 'Ravaluxe ka section.',
    icon: IconStorefront,
    tone: 'rose',
  },
  {
    href: '/custom-products',
    label: 'Custom Products',
    description: 'Custom products ka section.',
    icon: IconTag,
    tone: 'violet',
  },
  {
    href: '/memories',
    label: 'Memory & Reminders',
    description: 'Yaad rakhi baatein aur reminders.',
    icon: IconBell,
    tone: 'violet',
  },
  {
    href: '/settings',
    label: 'Settings',
    description: 'Yahan app ki settings aayengi.',
    icon: IconSettings,
    tone: 'slate',
  },
];

export default function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [sheetOpen, setSheetOpen] = useState(false);

  const moreActive = MORE_SECTIONS.some(
    (section) => pathname === section.href || pathname.startsWith(`${section.href}/`),
  );

  useEffect(() => {
    setSheetOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!sheetOpen) return;

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setSheetOpen(false);
    };

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [sheetOpen]);

  return (
    <AashiVoiceProvider>
      <div className="app-frame">
        <header className="app-header">
        <Link href="/dashboard" className="brand" aria-label="Aashi Dashboard">
          <BrandMark size={38} />
          <span className="brand-text">
            <span className="brand-name">Aashi</span>
            <span className="brand-tag">Aap ki AI assistant</span>
          </span>
        </Link>

        <form action={logoutAction}>
          <button type="submit" className="logout-btn">
            <IconLogout />
            <span>Logout</span>
          </button>
        </form>
      </header>

      <main className="app-main">{children}</main>

      <nav className="bottom-nav" aria-label="Main navigation">
        {TABS.map((tab) => {
          const Icon = tab.icon;
          const isActive = pathname === tab.href || pathname.startsWith(`${tab.href}/`);
          return (
            <Link
              key={tab.href}
              href={tab.href}
              className={`tab-btn${isActive ? ' active' : ''}${tab.highlight ? ' tab-aashi' : ''}`}
              aria-current={isActive ? 'page' : undefined}
              aria-label={tab.highlight ? 'Aashi — voice assistant' : undefined}
            >
              <span className="tab-icon">
                <Icon />
              </span>
              <span className="tab-label">{tab.label}</span>
            </Link>
          );
        })}

        <button
          type="button"
          className={`tab-btn${moreActive ? ' active' : ''}`}
          aria-haspopup="dialog"
          aria-expanded={sheetOpen}
          onClick={() => setSheetOpen(true)}
        >
          <span className="tab-icon">
            <IconGrid />
          </span>
          <span className="tab-label">More</span>
        </button>
      </nav>

      {sheetOpen ? (
        <div className="sheet-layer">
          <div className="sheet-backdrop" onClick={() => setSheetOpen(false)} aria-hidden="true" />

          <section className="sheet" role="dialog" aria-modal="true" aria-label="More sections">
            <div className="sheet-handle" aria-hidden="true" />

            <div className="sheet-head">
              <div>
                <h2>Aur Sections</h2>
                <p>Baaki kaam yahan se kholein</p>
              </div>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setSheetOpen(false)}
                aria-label="Menu band karein"
              >
                <IconX />
              </button>
            </div>

            <ul className="sheet-list">
              {MORE_SECTIONS.map((section) => {
                const Icon = section.icon;
                return (
                  <li key={section.href}>
                    <Link
                      href={section.href}
                      className={`sheet-link${pathname === section.href ? ' active' : ''}`}
                      onClick={() => setSheetOpen(false)}
                    >
                      <span className={`tone-tile tone-${section.tone}`}>
                        <Icon />
                      </span>
                      <span className="sheet-link-text">
                        <span className="sheet-link-label">{section.label}</span>
                        <span className="sheet-link-desc">{section.description}</span>
                      </span>
                      <IconChevronRight className="sheet-chevron" />
                    </Link>
                  </li>
                );
              })}
            </ul>

            <form action={logoutAction} className="sheet-logout-form">
              <button type="submit" className="sheet-logout">
                <span className="tone-tile tone-danger">
                  <IconLogout />
                </span>
                <span className="sheet-link-text">
                  <span className="sheet-link-label">Logout</span>
                  <span className="sheet-link-desc">App se bahar niklein</span>
                </span>
              </button>
            </form>
          </section>
        </div>
      ) : null}

      <AashiGlobalVoice />
      <ReminderWatcher />
      <AndroidBridgeSync />
      </div>
    </AashiVoiceProvider>
  );
}
