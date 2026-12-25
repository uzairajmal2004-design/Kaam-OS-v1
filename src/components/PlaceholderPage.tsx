import Link from 'next/link';
import type { ComponentType, SVGProps } from 'react';
import { IconArrowRight, IconSparkles } from './Icons';
import PageHeader from './PageHeader';

type PlaceholderPageProps = {
  title: string;
  description: string;
  icon: ComponentType<SVGProps<SVGSVGElement>>;
  tone: 'amber' | 'rose' | 'violet' | 'slate' | 'emerald';
};

export default function PlaceholderPage({ title, description, icon: Icon, tone }: PlaceholderPageProps) {
  return (
    <div className="page">
      <PageHeader title={title} subtitle={description} />

      <section className={`placeholder-card card tone-${tone}`}>
        <div className="placeholder-art" aria-hidden="true">
          <span className="placeholder-ring placeholder-ring-one" />
          <span className="placeholder-ring placeholder-ring-two" />
          <span className="placeholder-icon">
            <Icon />
          </span>
        </div>

        <span className="badge badge-soon">
          <IconSparkles />
          Jald aa raha hai
        </span>

        <h2>Ye section abhi khali hai</h2>
        <p>Features baad mein add honge. Tab tak aap My Tasks istemal kar sakte hain.</p>

        <Link href="/my-tasks" className="btn btn-secondary">
          <span>My Tasks kholein</span>
          <IconArrowRight />
        </Link>
      </section>
    </div>
  );
}
