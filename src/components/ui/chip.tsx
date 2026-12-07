import * as React from "react";
import { X } from "lucide-react";
import { cn } from "./cn";
import { colorVars, type PaletteColor } from "./colors";

export type ChipColor = "default" | PaletteColor;

export interface ChipProps
  extends Omit<React.HTMLAttributes<HTMLDivElement>, "color" | "children"> {
  label?: React.ReactNode;
  size?: "small" | "medium";
  variant?: "filled" | "outlined";
  color?: ChipColor;
  /** Leading icon. */
  icon?: React.ReactNode;
  /** Leading avatar (a small round element). */
  avatar?: React.ReactNode;
  /** Renders a round "x" at the right edge. */
  onDelete?: (event: React.MouseEvent<HTMLElement>) => void;
  /** Replaces the default "x". */
  deleteIcon?: React.ReactNode;
  /** Force (or suppress) the hover/press affordance. Defaults to `!!onClick`. */
  clickable?: boolean;
  disabled?: boolean;
  ref?: React.Ref<HTMLDivElement>;
}

export function Chip({
  label,
  size = "medium",
  variant = "filled",
  color = "default",
  icon,
  avatar,
  onDelete,
  deleteIcon,
  onClick,
  onKeyDown,
  clickable: clickableProp,
  disabled = false,
  className,
  ref,
  ...rest
}: ChipProps) {
  const small = size === "small";
  const clickable = clickableProp ?? Boolean(onClick);
  const isDefault = color === "default";
  const filled = variant === "filled";

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    onKeyDown?.(event);
    if (event.defaultPrevented || event.target !== event.currentTarget) return;
    if (clickable && (event.key === "Enter" || event.key === " ")) {
      event.preventDefault();
      event.currentTarget.click();
    } else if (onDelete && (event.key === "Backspace" || event.key === "Delete")) {
      event.preventDefault();
      onDelete(event as unknown as React.MouseEvent<HTMLElement>);
    }
  };

  const handleDelete = (event: React.MouseEvent<HTMLElement>) => {
    // The x is not a click on the chip.
    event.stopPropagation();
    onDelete?.(event);
  };

  return (
    <div
      ref={ref}
      role={clickable ? "button" : undefined}
      tabIndex={disabled ? undefined : clickable || onDelete ? 0 : undefined}
      aria-disabled={disabled || undefined}
      onClick={disabled ? undefined : onClick}
      onKeyDown={disabled ? undefined : handleKeyDown}
      className={cn(
        "relative box-border inline-flex max-w-full select-none items-center justify-center whitespace-nowrap rounded-2xl align-middle font-sans text-[0.8125rem] leading-normal tracking-normal outline-none transition-colors duration-200",
        small ? "h-6" : "h-8",
        colorVars[color],
        filled
          ? isDefault
            ? "border-0 bg-fg-alpha-8 text-fg"
            : "border-0 bg-(--c) text-(color:--c-fg)"
          : isDefault
            ? "border border-solid border-outline bg-transparent text-fg"
            : "border border-solid border-(--c)/70 bg-transparent text-(color:--c)",
        clickable
          ? [
              "cursor-pointer [-webkit-tap-highlight-color:transparent]",
              filled
                ? isDefault
                  ? "hover:bg-fg-alpha-12 focus-visible:bg-fg-alpha-20"
                  : "hover:bg-(--c-dark) focus-visible:bg-(--c-dark)"
                : isDefault
                  ? "hover:bg-hover focus-visible:bg-selected"
                  : "hover:bg-(--c)/4 focus-visible:bg-(--c)/12 dark:hover:bg-(--c)/8",
            ]
          : "cursor-default",
        !clickable && onDelete && "focus-visible:bg-fg-alpha-20",
        disabled && "pointer-events-none opacity-38",
        className
      )}
      {...rest}
    >
      {avatar ? (
        <span
          className={cn(
            "flex shrink-0 items-center justify-center overflow-hidden rounded-full [&>*]:size-full",
            small ? "-mr-1 ml-0.5 size-[18px] text-[0.625rem]" : "-mr-1.5 ml-1 size-6 text-xs"
          )}
        >
          {avatar}
        </span>
      ) : icon ? (
        <span
          className={cn(
            "flex shrink-0 items-center",
            small ? "-mr-1 ml-1 [&>svg]:size-[18px]" : "-mr-1.5 ml-[5px] [&>svg]:size-6",
            isDefault && "text-[rgb(var(--fg-rgb)/0.62)]"
          )}
        >
          {icon}
        </span>
      ) : null}
      <span className={cn("truncate", small ? "px-2" : "px-3")}>{label}</span>
      {onDelete ? (
        <span
          role="button"
          aria-label="Remove"
          aria-hidden={clickable ? undefined : true}
          onClick={handleDelete}
          className={cn(
            "flex shrink-0 cursor-pointer items-center justify-center rounded-full transition-colors",
            small ? "-ml-1 mr-1 size-4" : "-ml-1.5 mr-[5px] size-[22px]",
            deleteIcon
              ? "[&>svg]:size-full"
              : filled && !isDefault
                ? "bg-(--c-fg)/70 text-(color:--c) hover:bg-(--c-fg)"
                : isDefault
                  ? "bg-fg-alpha-26 text-paper hover:bg-fg-alpha-40"
                  : "bg-(--c)/70 text-paper hover:bg-(--c)"
          )}
        >
          {deleteIcon ?? <X size={small ? 12 : 14} strokeWidth={3} />}
        </span>
      ) : null}
    </div>
  );
}
