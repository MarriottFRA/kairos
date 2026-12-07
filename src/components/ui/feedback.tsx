import * as React from "react";
import { cn } from "./cn";
import { colorVars, type PaletteColor } from "./colors";

/* ── CircularProgress ───────────────────────────────────────────────────── */

export interface CircularProgressProps
  extends Omit<React.HTMLAttributes<HTMLSpanElement>, "color"> {
  /** Diameter. Numbers are pixels. Default 40. */
  size?: number | string;
  color?: PaletteColor | "inherit";
  /** Stroke width in the 44-unit viewBox. Default 3.6. */
  thickness?: number;
  variant?: "indeterminate" | "determinate";
  /** 0–100, for `variant="determinate"`. */
  value?: number;
  ref?: React.Ref<HTMLSpanElement>;
}

const SIZE = 44;

export function CircularProgress({
  size = 40,
  color = "primary",
  thickness = 3.6,
  variant = "indeterminate",
  value = 0,
  className,
  style,
  ref,
  ...rest
}: CircularProgressProps) {
  const radius = (SIZE - thickness) / 2;
  const circumference = 2 * Math.PI * radius;
  const determinate = variant === "determinate";
  const dims: React.CSSProperties = { width: size, height: size, ...style };

  return (
    <span
      ref={ref}
      role="progressbar"
      aria-valuenow={determinate ? Math.round(value) : undefined}
      className={cn(
        "inline-block shrink-0 align-middle",
        color === "inherit" ? "text-inherit" : [colorVars[color], "text-(color:--c)"],
        determinate ? "-rotate-90" : "animate-spin-slow",
        className
      )}
      style={dims}
      {...rest}
    >
      <svg className="block" viewBox={`${SIZE / 2} ${SIZE / 2} ${SIZE} ${SIZE}`}>
        <circle
          cx={SIZE}
          cy={SIZE}
          r={radius}
          fill="none"
          stroke="currentColor"
          strokeWidth={thickness}
          strokeLinecap={determinate ? undefined : "round"}
          strokeDasharray={
            determinate ? circumference.toFixed(3) : `${(circumference * 0.7).toFixed(3)} 200`
          }
          strokeDashoffset={
            determinate
              ? `${(((100 - Math.min(100, Math.max(0, value))) / 100) * circumference).toFixed(3)}px`
              : undefined
          }
          className={determinate ? "transition-[stroke-dashoffset] duration-300" : undefined}
        />
      </svg>
    </span>
  );
}

/** Alias of {@link CircularProgress}. */
export const Spinner = CircularProgress;
export type SpinnerProps = CircularProgressProps;

/* ── LinearProgress ─────────────────────────────────────────────────────── */

export interface LinearProgressProps
  extends Omit<React.HTMLAttributes<HTMLSpanElement>, "color"> {
  variant?: "indeterminate" | "determinate";
  /** 0–100, for `variant="determinate"`. */
  value?: number;
  color?: PaletteColor | "inherit";
  ref?: React.Ref<HTMLSpanElement>;
}

export function LinearProgress({
  variant = "indeterminate",
  value = 0,
  color = "primary",
  className,
  ref,
  ...rest
}: LinearProgressProps) {
  const determinate = variant === "determinate";
  const clamped = Math.min(100, Math.max(0, value));
  return (
    <span
      ref={ref}
      role="progressbar"
      aria-valuenow={determinate ? Math.round(clamped) : undefined}
      aria-valuemin={determinate ? 0 : undefined}
      aria-valuemax={determinate ? 100 : undefined}
      className={cn(
        "relative block h-1 overflow-hidden bg-(--c)/30",
        colorVars[color],
        className
      )}
      {...rest}
    >
      {determinate ? (
        <span
          className="absolute inset-y-0 left-0 w-full origin-left bg-(--c) transition-transform duration-300 ease-linear"
          style={{ transform: `translateX(${clamped - 100}%)` }}
        />
      ) : (
        <span className="absolute inset-y-0 animate-progress bg-(--c)" />
      )}
    </span>
  );
}

/* ── Skeleton ───────────────────────────────────────────────────────────── */

export interface SkeletonProps extends React.HTMLAttributes<HTMLSpanElement> {
  variant?: "text" | "rectangular" | "rounded" | "circular";
  width?: number | string;
  height?: number | string;
  /** `false` turns the pulse off. `"wave"` falls back to the pulse. */
  animation?: "pulse" | "wave" | false;
  ref?: React.Ref<HTMLSpanElement>;
}

export function Skeleton({
  variant = "text",
  width,
  height,
  animation = "pulse",
  className,
  style,
  ref,
  children,
  ...rest
}: SkeletonProps) {
  const dims: React.CSSProperties | undefined =
    width !== undefined || height !== undefined || style
      ? { width, height, ...style }
      : undefined;
  return (
    <span
      ref={ref}
      className={cn(
        "block bg-fg-alpha-11",
        animation !== false && "animate-pulse-soft",
        variant === "text" &&
          "h-auto origin-[0_55%] scale-y-60 rounded empty:before:content-['\\00a0']",
        variant === "text" && height === undefined && "h-[1.2em]",
        variant === "rounded" && "rounded",
        variant === "circular" && "rounded-full",
        children ? "max-w-fit [&>*]:invisible" : null,
        className
      )}
      style={dims}
      {...rest}
    >
      {children}
    </span>
  );
}
