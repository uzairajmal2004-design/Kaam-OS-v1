import { IconMic } from '../Icons';
import type { AashiVoiceActivity } from './AashiVoiceProvider';

type AashiOrbProps = {
  activity: AashiVoiceActivity;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
};

export default function AashiOrb({ activity, size = 'md', className }: AashiOrbProps) {
  const showWave = size !== 'sm' && (activity === 'listening' || activity === 'speaking');
  const showDots = size !== 'sm' && activity === 'thinking';

  return (
    <span
      className={`aashi-orb-shell aashi-orb-${size} is-${activity}${className ? ` ${className}` : ''}`}
      aria-hidden="true"
    >
      <span className="aashi-orb-halo" />
      <span className="aashi-orb-ring aashi-orb-ring-one" />
      <span className="aashi-orb-ring aashi-orb-ring-two" />
      <span className="aashi-orb-core">
        {showWave ? (
          <span className="aashi-wave">
            <i />
            <i />
            <i />
            <i />
            <i />
          </span>
        ) : showDots ? (
          <span className="aashi-orb-dots">
            <i />
            <i />
            <i />
          </span>
        ) : (
          <IconMic />
        )}
      </span>
    </span>
  );
}
