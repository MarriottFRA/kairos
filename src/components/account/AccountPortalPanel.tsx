import React from 'react';
import { ExternalLink } from 'lucide-react';
import AccountPortalActions from './AccountPortalActions';

interface Props {
  title: string;
  /** Main explanation. Keep it to a sentence or two. */
  message: string;
  /** Primary button label — e.g. "Register on Atlas", "Request access". */
  actionLabel?: string;
  /** Icon shown in the badge. Defaults to a "launch" glyph. */
  icon?: React.ReactNode;
  /** Badge gradient. Defaults to the Kairos teal accent. */
  accent?: [string, string];
  /** Optional trailing content — e.g. a "Back to Welcome" button. */
  children?: React.ReactNode;
}

/**
 * Full-card "this lives on the Atlas portal" screen, used wherever the desktop
 * app dead-ends on something only the browser can do: registering an account,
 * requesting access, or chasing an approval.
 *
 * It always states that the link opens in the user's default browser, because
 * the app cannot render the portal itself and a button that silently throws
 * the user into another window is disorienting.
 */
const AccountPortalPanel: React.FC<Props> = ({
  title,
  message,
  actionLabel,
  icon,
  accent,
  children,
}) => {
  const [from, to] = accent ?? ['var(--primary)', 'var(--primary-dark)'];

  return (
    <div className="flex w-full flex-col items-center gap-5">
      <div
        className="flex size-16 items-center justify-center rounded-full"
        style={{
          background: `linear-gradient(135deg, ${from}, ${to})`,
          // 25% alpha: what the former `${from}40` hex suffix gave.
          boxShadow: `0 20px 40px color-mix(in srgb, ${from} 25%, transparent)`,
        }}
      >
        {icon ?? <ExternalLink size={32} className="text-white" />}
      </div>

      <h6 className="text-center text-h6 font-bold">{title}</h6>

      <p className="text-center text-body2 text-muted">{message}</p>

      <AccountPortalActions label={actionLabel} fullWidth />

      <span className="text-center text-caption text-muted opacity-80">
        This opens in your default web browser. Sign in there with the same
        company account you use here.
      </span>

      {children}
    </div>
  );
};

export default AccountPortalPanel;
