import * as React from "react";
import { createPortal } from "react-dom";
import { Toast as BaseToast } from "@base-ui/react/toast";
import { cn } from "./cn";
import { Alert } from "./alert";
import { Button } from "./button";
import type { Severity } from "./colors";

/* ── Imperative API ─────────────────────────────────────────────────────── */

export interface ToastAction {
  label: string;
  onClick: () => void;
}

export interface ToastOptions {
  /** Milliseconds before it dismisses itself. Default 6000; `null` = sticky. */
  duration?: number | null;
  /** A text button at the right edge. Clicking it also dismisses the toast. */
  action?: ToastAction;
  /** Re-using an id updates that toast in place and restarts its timer. */
  id?: string;
  /** Called once when the toast closes, however it closed. */
  onClose?: () => void;
}

interface ToastData {
  severity?: Severity;
  action?: ToastAction;
}

const DEFAULT_DURATION = 6000;

/** One manager for the whole app, so `toast()` works outside React. */
const manager = BaseToast.createToastManager<ToastData>();

function show(
  message: React.ReactNode,
  options: ToastOptions | undefined,
  severity: Severity | undefined
): string {
  const duration = options?.duration;
  const data: ToastData = { severity, action: options?.action };
  return manager.add({
    ...(options?.id !== undefined ? { id: options.id } : null),
    description: message,
    type: severity ?? "default",
    // Base UI: 0 = never auto-dismiss.
    timeout: duration === null ? 0 : duration ?? DEFAULT_DURATION,
    priority: severity === "error" ? "high" : "low",
    onClose: options?.onClose,
    data,
  });
}

export interface ToastFn {
  /** A plain dark snackbar. Returns the toast id. */
  (message: React.ReactNode, options?: ToastOptions): string;
  success: (message: React.ReactNode, options?: ToastOptions) => string;
  error: (message: React.ReactNode, options?: ToastOptions) => string;
  info: (message: React.ReactNode, options?: ToastOptions) => string;
  warning: (message: React.ReactNode, options?: ToastOptions) => string;
  /** Dismiss one toast, or every toast when no id is given. */
  dismiss: (id?: string) => void;
}

export const toast: ToastFn = Object.assign(
  (message: React.ReactNode, options?: ToastOptions) => show(message, options, undefined),
  {
    success: (message: React.ReactNode, options?: ToastOptions) =>
      show(message, options, "success"),
    error: (message: React.ReactNode, options?: ToastOptions) =>
      show(message, options, "error"),
    info: (message: React.ReactNode, options?: ToastOptions) =>
      show(message, options, "info"),
    warning: (message: React.ReactNode, options?: ToastOptions) =>
      show(message, options, "warning"),
    dismiss: (id?: string) => manager.close(id),
  }
);

/* ── Toaster ────────────────────────────────────────────────────────────── */

export type ToastPosition =
  | "bottom-left"
  | "bottom-center"
  | "bottom-right"
  | "top-left"
  | "top-center"
  | "top-right";

const POSITION: Record<ToastPosition, string> = {
  "bottom-left": "bottom-6 left-6 flex-col-reverse items-start",
  "bottom-center": "bottom-6 left-1/2 -translate-x-1/2 flex-col-reverse items-center",
  "bottom-right": "bottom-6 right-6 flex-col-reverse items-end",
  "top-left": "top-6 left-6 flex-col items-start",
  "top-center": "top-6 left-1/2 -translate-x-1/2 flex-col items-center",
  "top-right": "top-6 right-6 flex-col items-end",
};

const TOAST_ROOT =
  "relative max-w-[min(560px,calc(100vw-48px))] transition-[opacity,transform] duration-200 data-[ending-style]:opacity-0 data-[limited]:hidden data-[starting-style]:scale-95 data-[starting-style]:opacity-0";

function ToastList() {
  const { toasts } = BaseToast.useToastManager<ToastData>();
  return toasts.map((item) => {
    const data = item.data;
    const action = data?.action;
    const severity = data?.severity;

    if (severity) {
      return (
        <BaseToast.Root key={item.id} toast={item} className={TOAST_ROOT}>
          <BaseToast.Content>
            <Alert
              severity={severity}
              role={undefined}
              className="min-w-72 shadow-e8"
              action={
                action ? (
                  <Button
                    size="small"
                    color="inherit"
                    onClick={() => {
                      action.onClick();
                      manager.close(item.id);
                    }}
                  >
                    {action.label}
                  </Button>
                ) : undefined
              }
              onClose={() => manager.close(item.id)}
            >
              <BaseToast.Description className="m-0" />
            </Alert>
          </BaseToast.Content>
        </BaseToast.Root>
      );
    }

    return (
      <BaseToast.Root key={item.id} toast={item} className={TOAST_ROOT}>
        <BaseToast.Content className="flex min-w-72 items-center rounded bg-[#323232] px-4 py-1.5 text-body2 text-white shadow-e8">
          <BaseToast.Description className="m-0 min-w-0 flex-auto py-2" />
          {action ? (
            <div className="-mr-2 ml-auto flex shrink-0 items-center pl-4">
              <Button
                size="small"
                className="text-primary-light hover:bg-white/8"
                onClick={() => {
                  action.onClick();
                  manager.close(item.id);
                }}
              >
                {action.label}
              </Button>
            </div>
          ) : null}
        </BaseToast.Content>
      </BaseToast.Root>
    );
  });
}

export interface ToasterProps {
  /** Where toasts stack. Default bottom-left, 24px in, like MUI's Snackbar. */
  position?: ToastPosition;
  /** How many toasts show at once; older ones are hidden. Default 4. */
  limit?: number;
  className?: string;
}

/** Mount once at the app root. Renders everything queued through `toast()`. */
export function Toaster({ position = "bottom-left", limit = 4, className }: ToasterProps) {
  return (
    <BaseToast.Provider toastManager={manager} timeout={DEFAULT_DURATION} limit={limit}>
      <BaseToast.Portal>
        <BaseToast.Viewport
          className={cn(
            "pointer-events-none fixed z-[1600] flex gap-2 outline-none [&>*]:pointer-events-auto",
            POSITION[position],
            className
          )}
        >
          <ToastList />
        </BaseToast.Viewport>
      </BaseToast.Portal>
    </BaseToast.Provider>
  );
}

/* ── Snackbar (declarative) ─────────────────────────────────────────────── */

export type SnackbarCloseReason = "timeout" | "escapeKeyDown";

export interface SnackbarOrigin {
  vertical: "top" | "bottom";
  horizontal: "left" | "center" | "right";
}

export interface SnackbarProps
  extends Omit<React.HTMLAttributes<HTMLDivElement>, "children"> {
  open: boolean;
  /** Milliseconds before `onClose` is called with `"timeout"`. `null` = never. */
  autoHideDuration?: number | null;
  onClose?: (event: Event | null, reason: SnackbarCloseReason) => void;
  /** Text for the default dark snackbar. Ignored when `children` is given. */
  message?: React.ReactNode;
  /** Content at the right edge of the default snackbar. */
  action?: React.ReactNode;
  anchorOrigin?: SnackbarOrigin;
  /** Custom content (usually an Alert) in place of the default snackbar. */
  children?: React.ReactElement | null;
  ref?: React.Ref<HTMLDivElement>;
}

const SNACKBAR_VERTICAL = { top: "top-6", bottom: "bottom-6" } as const;
const SNACKBAR_HORIZONTAL = {
  left: "left-6 justify-start",
  center: "left-1/2 -translate-x-1/2 justify-center",
  right: "right-6 justify-end",
} as const;

/**
 * A drop-in for MUI's controlled `<Snackbar open …>`, for call sites whose
 * state already drives one. New code should call `toast()` instead.
 * Differences from MUI: no click-away dismissal, and the timer does not pause
 * on hover.
 */
export function Snackbar({
  open,
  autoHideDuration = null,
  onClose,
  message,
  action,
  anchorOrigin,
  className,
  children,
  ref,
  ...rest
}: SnackbarProps) {
  const onCloseRef = React.useRef(onClose);
  React.useEffect(() => {
    onCloseRef.current = onClose;
  });

  React.useEffect(() => {
    if (!open || autoHideDuration === null) return undefined;
    const timer = window.setTimeout(
      () => onCloseRef.current?.(null, "timeout"),
      autoHideDuration
    );
    return () => window.clearTimeout(timer);
    // `message` restarts the timer when the same snackbar is re-used for a new
    // notice without closing in between.
  }, [open, autoHideDuration, message]);

  if (!open || typeof document === "undefined") return null;

  const vertical = anchorOrigin?.vertical ?? "bottom";
  const horizontal = anchorOrigin?.horizontal ?? "left";

  return createPortal(
    <div
      ref={ref}
      role="presentation"
      className={cn(
        "fixed z-[1600] flex max-w-[calc(100vw-48px)] items-center opacity-100 transition-opacity duration-200 starting:opacity-0",
        SNACKBAR_VERTICAL[vertical],
        SNACKBAR_HORIZONTAL[horizontal],
        className
      )}
      {...rest}
    >
      {children ?? (
        <div
          role="status"
          className="flex min-w-72 grow items-center rounded bg-[#323232] px-4 py-1.5 text-body2 text-white shadow-e8"
        >
          <div className="min-w-0 flex-auto py-2">{message}</div>
          {action ? (
            <div className="-mr-2 ml-auto flex shrink-0 items-center pl-4">{action}</div>
          ) : null}
        </div>
      )}
    </div>,
    document.body
  );
}
