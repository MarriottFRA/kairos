/**
 * BetaNotice — the "we are still building this" panel on Home
 * -----------------------------------------------------------
 * Sits under the calendar card, deliberately after the work rather than above
 * it: a hotel opens Home to key numbers in, not to read us. It is a message
 * from the team, so it is styled as a quiet tinted panel rather than a banner
 * or an Alert — the app already uses Alert for things that need acting on, and
 * borrowing that vocabulary here would make an introduction look like a fault.
 */

import { ReactNode } from "react";
import { Bug, Lightbulb, Mail, Shield } from "lucide-react";
import { Button, Chip, Link, Paper, iconSize } from "@/components/ui";

// The EMEA reporting inbox the rest of the tool already points at (see
// Help & Support). One address, so a reply never depends on which screen the
// user happened to be on when they wrote in.
const SUPPORT_EMAIL = "emeapowerBIsupport@marriott.com";

const MAILTO = `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent("Kairos — feedback")}`;

/** One of the three things worth writing in about. */
function Point({
  icon,
  title,
  children,
}: {
  icon: ReactNode;
  title: string;
  children: ReactNode;
}) {
  return (
    <div className="flex min-w-[220px] flex-[1_1_220px] gap-3">
      <div className="grid size-8 shrink-0 place-items-center rounded-md bg-primary/10 text-primary">
        {icon}
      </div>
      <div>
        <h6 className="text-subtitle2 font-bold leading-[1.4]">
          {title}
        </h6>
        <p className="text-body2 text-muted">
          {children}
        </p>
      </div>
    </div>
  );
}

export default function BetaNotice() {
  return (
    <Paper
      elevation={0}
      className="mt-6 rounded-xl border border-line bg-primary/3 p-6"
    >
      <div className="mb-3 flex items-center gap-2">
        <Chip
          size="small"
          label="Beta"
          color="primary"
          className="h-[22px] font-bold tracking-[0.04em]"
        />
        {/* Build-time define, same one the login footer and Settings show — the
            version is what makes "shipping most days" checkable rather than a
            claim, so it sits in the header line and not in the small print. */}
        <span className="text-caption font-bold tabular-nums text-muted">
          v{__APP_VERSION__}
        </span>
        <span className="block size-[3px] rounded-full bg-disabled" />
        {/* A live dot, not an animation: the point is that the tool is moving,
            and a pulsing element next to body copy is a distraction on a page
            people sit on for a long time. */}
        <div className="flex items-center gap-1.5">
          <span className="block size-[7px] rounded-full bg-success" />
          <span className="text-caption font-semibold uppercase tracking-[0.06em] text-muted">
            In active development
          </span>
        </div>
      </div>

      <h6 className="mb-2 text-h6 font-bold">
        Built in-house by the EMEA FR&amp;A team
      </h6>

      <p className="mb-2.5 max-w-[760px] text-body2 text-muted">
        Kairos is one of the first tools we have taken on end to end ourselves, and it is
        still early. We are shipping improvements most days — new capability, refinements
        to what is already here, and fixes for the things you tell us are wrong.
      </p>

      <p className="mb-5 max-w-[760px] text-body2 text-muted">
        We would rather hear from you than not. Feature requests, a workflow that fights
        you, or a number that does not look right — write to us. It is read by the people
        building the tool, and it is what decides what we work on next.
      </p>

      <div className="mb-5 flex flex-wrap gap-5">
        <Point icon={<Lightbulb size={iconSize.small} />} title="Requests & ideas">
          Tell us what the tool should do next, or what it should stop doing.
        </Point>
        <Point icon={<Bug size={iconSize.small} />} title="Bugs & odd numbers">
          A figure that looks wrong is always worth an email. So is a screen that feels wrong.
        </Point>
        <Point icon={<Shield size={iconSize.small} />} title="Data-safe updates">
          The Excel tools before this never destroyed your work across an update. Kairos
          holds that line, and aims to raise it: updates migrate your data forward, never
          over it.
        </Point>
      </div>

      <div className="flex flex-col gap-3 min-[600px]:flex-row min-[600px]:items-center">
        <Button
          variant="contained"
          disableElevation
          startIcon={<Mail />}
          href={MAILTO}
          className="self-start px-5 font-semibold normal-case"
        >
          Email the team
        </Button>
        <p className="text-body2 text-muted">
          <Link href={MAILTO} underline="hover">
            {SUPPORT_EMAIL}
          </Link>
        </p>
      </div>

      <span className="mt-5 block text-caption italic text-disabled">
        Thank you for using it this early, and for telling us what it still needs.
        — EMEA FR&amp;A
      </span>
    </Paper>
  );
}
