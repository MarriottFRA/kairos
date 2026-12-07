import * as React from "react";
import { CircleAlert, CircleCheck, Info, TriangleAlert, X } from "lucide-react";
import { cn } from "./cn";
import type { Severity } from "./colors";

export type AlertVariant = "standard" | "outlined" | "filled";

export interface AlertProps extends Omit<React.HTMLAttributes<HTMLDivElement>, "title"> {
  severity?: Severity;
  variant?: AlertVariant;
  /** Renders a close button at the right edge. */
  onClose?: (event: React.MouseEvent<HTMLButtonElement>) => void;
  /** Replaces the close button with custom content at the right edge. */
  action?: React.ReactNode;
  /** A custom icon, or `false` for none. */
  icon?: React.ReactNode | false;
  ref?: React.Ref<HTMLDivElement>;
}

/* Written out per severity so Tailwind's scanner sees every class. */
const STANDARD: Record<Severity, string> = {
  error: "bg-error-surface text-error-ink",
  warning: "bg-warning-surface text-warning-ink",
  info: "bg-info-surface text-info-ink",
  success: "bg-success-surface text-success-ink",
};
const OUTLINED: Record<Severity, string> = {
  error: "border border-solid border-error bg-transparent text-error-ink",
  warning: "border border-solid border-warning bg-transparent text-warning-ink",
  info: "border border-solid border-info bg-transparent text-info-ink",
  success: "border border-solid border-success bg-transparent text-success-ink",
};
const FILLED: Record<Severity, string> = {
  error: "bg-error font-medium text-error-fg",
  warning: "bg-warning font-medium text-warning-fg",
  info: "bg-info font-medium text-info-fg",
  success: "bg-success font-medium text-success-fg",
};
const ICON_COLOR: Record<Severity, string> = {
  error: "text-error",
  warning: "text-warning",
  info: "text-info",
  success: "text-success",
};

const ICONS: Record<Severity, React.ReactElement> = {
  error: <CircleAlert size={22} />,
  warning: <TriangleAlert size={22} />,
  info: <Info size={22} />,
  success: <CircleCheck size={22} />,
};

export function Alert({
  severity = "success",
  variant = "standard",
  onClose,
  action,
  icon,
  className,
  children,
  ref,
  ...rest
}: AlertProps) {
  const filled = variant === "filled";
  return (
    <div
      ref={ref}
      role="alert"
      className={cn(
        "flex rounded px-4 py-1.5 text-body2",
        variant === "standard" && STANDARD[severity],
        variant === "outlined" && OUTLINED[severity],
        filled && FILLED[severity],
        className
      )}
      {...rest}
    >
      {icon !== false ? (
        <div
          className={cn(
            "mr-3 flex shrink-0 py-[7px] opacity-90",
            filled ? "text-inherit" : ICON_COLOR[severity]
          )}
        >
          {icon ?? ICONS[severity]}
        </div>
      ) : null}
      <div className="min-w-0 flex-auto overflow-auto py-2">{children}</div>
      {action !== undefined && action !== null ? (
        <div className="-mr-2 ml-auto flex shrink-0 items-start pl-4 pt-1">{action}</div>
      ) : onClose ? (
        <div className="-mr-2 ml-auto flex shrink-0 items-start pl-4 pt-1">
          <button
            type="button"
            aria-label="Close"
            title="Close"
            onClick={onClose}
            className="inline-flex cursor-pointer items-center justify-center rounded-full border-0 bg-transparent p-[5px] text-inherit outline-none transition-colors hover:bg-[color-mix(in_srgb,currentColor_8%,transparent)] focus-visible:bg-[color-mix(in_srgb,currentColor_12%,transparent)]"
          >
            <X size={20} />
          </button>
        </div>
      ) : null}
    </div>
  );
}

export interface AlertTitleProps extends React.HTMLAttributes<HTMLDivElement> {
  ref?: React.Ref<HTMLDivElement>;
}

export function AlertTitle({ className, ref, ...rest }: AlertTitleProps) {
  return (
    <div
      ref={ref}
      className={cn("-mt-0.5 mb-[0.35em] text-body1 font-medium", className)}
      {...rest}
    />
  );
}
