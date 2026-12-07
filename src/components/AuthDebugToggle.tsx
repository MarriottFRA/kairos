/**
 * TEMPORARY sign-in tracing toggle — DELETE WITH `main/auth/authDebug.ts`.
 * -----------------------------------------------------------
 * A deliberately discreet control for the sign-in screens: a small, almost
 * invisible dot in the bottom-left corner. Clicking it (or pressing
 * Ctrl+Shift+Alt+D anywhere on the page) turns on tracing of the Microsoft
 * sign-in window; the dot then goes red and pulses, so it is obvious when
 * tracing is live and nobody leaves it on by accident.
 *
 * Tracing itself lives in the main process — this component only flips the
 * switch and mirrors its state. Nothing is written to disk; the diagnostics
 * window that appears has a "Copy all" button for pasting into Teams/email.
 */

import { useCallback, useEffect, useState } from 'react';
import { Tooltip, cn } from '@/components/ui';
import './AuthDebugToggle.css';

/** Same chord the sign-in window itself listens for. */
const CHORD_LABEL = 'Ctrl+Shift+Alt+D';

type TraceApi = {
  debugTraceGet?: () => Promise<{ on: boolean }>;
  debugTraceSet?: (p?: { on?: boolean }) => Promise<{ on: boolean }>;
  onDebugTraceChanged?: (cb: (state: { on: boolean }) => void) => void;
  offDebugTraceChanged?: (cb: (state: { on: boolean }) => void) => void;
};

function traceApi(): TraceApi | null {
  if (typeof window === 'undefined') return null;
  return ((window as unknown as { authApi?: TraceApi }).authApi as TraceApi) ?? null;
}

export default function AuthDebugToggle() {
  const [on, setOn] = useState(false);

  // Mirror main's state, including changes made from the sign-in window's own
  // chord or by the user closing the diagnostics window.
  useEffect(() => {
    const api = traceApi();
    if (!api?.debugTraceGet) return;

    let alive = true;
    void api.debugTraceGet().then((s) => {
      if (alive) setOn(Boolean(s?.on));
    }).catch((): void => { /* best-effort */ });

    const handler = (state: { on: boolean }) => setOn(Boolean(state?.on));
    api.onDebugTraceChanged?.(handler);
    return () => {
      alive = false;
      api.offDebugTraceChanged?.(handler);
    };
  }, []);

  const toggle = useCallback(() => {
    const api = traceApi();
    if (!api?.debugTraceSet) return;
    void api
      .debugTraceSet()
      .then((s) => setOn(Boolean(s?.on)))
      .catch((): void => { /* best-effort */ });
  }, []);

  // The keyboard route, for when talking someone through it over a call is
  // easier than "find the small dot in the corner".
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey && e.shiftKey && e.altKey && (e.key || '').toLowerCase() === 'd') {
        e.preventDefault();
        toggle();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [toggle]);

  return (
    <Tooltip
      title={
        on
          ? `Sign-in tracing ON — reproduce the sign-in, then use “Copy all” (${CHORD_LABEL} to stop)`
          : `Sign-in tracing (${CHORD_LABEL})`
      }
      placement="right"
    >
      <div
        onClick={toggle}
        role="button"
        aria-label="Toggle sign-in tracing"
        className={cn(
          // Bottom-LEFT: the right edge is where a scrollbar lands, and the two
          // fight over the same few pixels.
          'fixed bottom-2 left-2.5 z-[1400]',
          // Dot outermost, label inboard of it.
          'flex flex-row-reverse items-center gap-1.5',
          'cursor-pointer select-none transition-opacity duration-[160ms] ease-[ease]',
          // Off: barely there. On: unmistakable.
          on ? 'opacity-100' : 'opacity-[0.14] hover:opacity-45'
        )}
      >
        {on && (
          <p className="text-[10px] font-bold leading-normal tracking-[0.8px] text-[#ef4444]">
            TRACING
          </p>
        )}
        <div
          className={cn(
            'rounded-full',
            on
              ? 'size-[9px] bg-[#ef4444] shadow-[0_0_0_0_rgba(239,68,68,0.7)] animate-[kairosTracePulse_1.6s_infinite]'
              : 'size-[7px] bg-disabled'
          )}
        />
      </div>
    </Tooltip>
  );
}
