import React from 'react';
import { cn } from '@/components/ui';

/**
 * The Kairos brand mark: a grey ring, a half-arc in the accent colour rotated
 * -18deg, and a centre dot.
 *
 * The same geometry is baked into the app icon — scripts/generate-brand-icons.mjs
 * renders src/images/kairos_logo.{png,ico} from it. Change one, re-run the other.
 *
 * Colours default to the landing page's scene variables when they're in scope
 * (`--accent` / `--line`) and fall back to the app theme tokens everywhere else,
 * so the mark drops into any screen without wiring.
 */
export interface KairosMarkProps {
  /** Edge length in px. All strokes scale from this. */
  size?: number;
  /** Arc + centre dot colour. */
  accent?: string;
  /** Ring colour. */
  ring?: string;
  className?: string;
}

const KairosMark: React.FC<KairosMarkProps> = ({
  size = 60,
  accent,
  ring,
  className,
}) => {
  // Proportions taken from the original 60px mark: 1.5px stroke, 12px dot.
  const stroke = (size * 1.5) / 60;
  const dot = (size * 12) / 60;

  const accentColor = accent ?? 'var(--accent)';
  const ringColor = ring ?? 'var(--line)';

  return (
    <div
      aria-hidden
      className={cn('relative shrink-0', className)}
      style={{ width: size, height: size }}
    >
      {/* Full ring */}
      <div
        className="absolute inset-0 rounded-full"
        style={{ border: `${stroke}px solid ${ringColor}` }}
      />
      {/* Accent half — top + right borders, rotated so the split reads off-axis */}
      <div
        className="absolute inset-0 rounded-full"
        style={{
          border: `${stroke}px solid transparent`,
          borderTopColor: accentColor,
          borderRightColor: accentColor,
          transform: 'rotate(-18deg)',
        }}
      />
      {/* Centre dot */}
      <div
        className="absolute left-1/2 top-1/2 rounded-full"
        style={{
          width: dot,
          height: dot,
          marginTop: -dot / 2,
          marginLeft: -dot / 2,
          background: accentColor,
        }}
      />
    </div>
  );
};

export default KairosMark;
