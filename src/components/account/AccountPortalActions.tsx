import React from 'react';
import { Check, Copy, ExternalLink } from 'lucide-react';
import { Button, cn } from '@/components/ui';
import { useAccountPortal } from './useAccountPortal';

interface Props {
  /** Primary button label. Defaults to the generic "Open Atlas portal". */
  label?: string;
  /** Tighter spacing for use inside an alert or a menu-sized surface. */
  dense?: boolean;
  /** Stretch the buttons to the container width (terminal auth cards). */
  fullWidth?: boolean;
}

/**
 * The standard "take me to the Atlas portal" control: open in the default
 * browser, copy the link, and the URL in plain text. All three are offered
 * together on purpose — a machine with no default browser, or a locked-down
 * clipboard, still leaves the user a way to reach the portal.
 */
const AccountPortalActions: React.FC<Props> = ({
  label = 'Open Atlas portal',
  dense = false,
  fullWidth = false,
}) => {
  const { url, open, copy, copied, failed } = useAccountPortal();

  return (
    <div className="w-full">
      <div
        className={cn(
          'flex flex-col items-stretch gap-2',
          !fullWidth && 'min-[600px]:flex-row min-[600px]:items-center'
        )}
      >
        <Button
          variant="contained"
          size={dense ? 'small' : 'medium'}
          startIcon={<ExternalLink />}
          onClick={() => void open()}
          fullWidth={fullWidth}
        >
          {label}
        </Button>
        <Button
          variant="outlined"
          size={dense ? 'small' : 'medium'}
          startIcon={copied ? <Check /> : <Copy />}
          onClick={() => void copy()}
          fullWidth={fullWidth}
        >
          {copied ? 'Copied' : 'Copy link'}
        </Button>
      </div>

      {failed && (
        <span className="mt-2 block text-caption text-warning">
          Could not open your browser. Copy the link below and paste it in manually.
        </span>
      )}

      <span
        className={cn(
          'block select-text break-all rounded bg-fg-alpha-4 px-2 py-1 font-[family-name:monospace] text-[0.72rem] leading-[1.66] tracking-[0.03333em] text-muted',
          dense ? 'mt-1.5' : 'mt-2.5'
        )}
      >
        {url}
      </span>
    </div>
  );
};

export default AccountPortalActions;
