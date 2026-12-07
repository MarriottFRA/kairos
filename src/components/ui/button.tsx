import * as React from "react";
import { cva } from "class-variance-authority";
import { cn } from "./cn";
import { colorVars, type PaletteColor } from "./colors";
import { CircularProgress } from "./feedback";

export type ButtonVariant = "text" | "outlined" | "contained";
export type ButtonSize = "small" | "medium" | "large";
export type ButtonColor = PaletteColor | "inherit";

/* ── ButtonBase ─────────────────────────────────────────────────────────── */

export interface ButtonBaseProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  /** Render another element (`"div"`, `"span"`, `"a"`) with button semantics. */
  component?: React.ElementType;
  ref?: React.Ref<HTMLButtonElement>;
}

/** An unstyled button: no border, background or padding, focus ring reset. */
export function ButtonBase({
  component,
  className,
  type,
  disabled,
  ref,
  ...rest
}: ButtonBaseProps) {
  const Comp: React.ElementType = component ?? "button";
  const native = Comp === "button";
  return (
    <Comp
      ref={ref}
      type={native ? type ?? "button" : undefined}
      disabled={native ? disabled : undefined}
      role={native ? undefined : "button"}
      tabIndex={native ? undefined : disabled ? -1 : 0}
      aria-disabled={!native && disabled ? true : undefined}
      className={cn(
        "relative m-0 inline-flex cursor-pointer select-none items-center justify-center rounded-none border-0 bg-transparent p-0 align-middle text-inherit no-underline outline-none [-webkit-tap-highlight-color:transparent] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:pointer-events-none disabled:cursor-default aria-disabled:pointer-events-none aria-disabled:cursor-default",
        className
      )}
      {...rest}
    />
  );
}

/* ── ButtonGroup context ────────────────────────────────────────────────── */

interface ButtonGroupContextValue {
  variant?: ButtonVariant;
  size?: ButtonSize;
  color?: ButtonColor;
  disabled?: boolean;
  disableElevation?: boolean;
}

const ButtonGroupContext = React.createContext<ButtonGroupContextValue | null>(null);

/* ── Button ─────────────────────────────────────────────────────────────── */

const buttonVariants = cva(
  "relative box-border inline-flex min-w-16 cursor-pointer select-none items-center justify-center rounded align-middle font-sans font-medium uppercase tracking-[0.02857em] no-underline outline-none transition-[background-color,box-shadow,border-color,color] duration-200 [-webkit-tap-highlight-color:transparent] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--c) disabled:pointer-events-none disabled:cursor-default aria-disabled:pointer-events-none aria-disabled:cursor-default",
  {
    variants: {
      variant: {
        text: "border-0 bg-transparent text-(color:--c) hover:bg-(--c)/4 active:bg-(--c)/12 disabled:text-disabled aria-disabled:text-disabled dark:hover:bg-(--c)/8",
        outlined:
          "border border-solid border-(--c)/50 bg-transparent text-(color:--c) hover:border-(--c) hover:bg-(--c)/4 active:bg-(--c)/12 disabled:border-disabled-bg disabled:text-disabled aria-disabled:border-disabled-bg aria-disabled:text-disabled dark:hover:bg-(--c)/8",
        contained:
          "border-0 bg-(--c) text-(color:--c-fg) shadow-e2 hover:bg-(--c-dark) hover:shadow-e4 active:shadow-e8 disabled:bg-disabled-bg disabled:text-disabled disabled:shadow-none aria-disabled:bg-disabled-bg aria-disabled:text-disabled aria-disabled:shadow-none",
      },
      size: {
        // Line height after the font size: tailwind-merge drops an earlier one.
        small: "text-[0.8125rem] leading-[1.75]",
        medium: "text-[0.875rem] leading-[1.75]",
        large: "text-[0.9375rem] leading-[1.75]",
      },
      fullWidth: { true: "w-full", false: null },
      flat: { true: "shadow-none hover:shadow-none active:shadow-none", false: null },
    },
    compoundVariants: [
      { variant: "text", size: "small", className: "px-[5px] py-1" },
      { variant: "text", size: "medium", className: "px-2 py-1.5" },
      { variant: "text", size: "large", className: "px-[11px] py-2" },
      { variant: "outlined", size: "small", className: "px-[9px] py-[3px]" },
      { variant: "outlined", size: "medium", className: "px-[15px] py-[5px]" },
      { variant: "outlined", size: "large", className: "px-[21px] py-[7px]" },
      { variant: "contained", size: "small", className: "px-2.5 py-1" },
      { variant: "contained", size: "medium", className: "px-4 py-1.5" },
      { variant: "contained", size: "large", className: "px-[22px] py-2" },
    ],
  }
);

const ICON_SIZE: Record<ButtonSize, string> = {
  small: "[&>svg]:size-[18px]",
  medium: "[&>svg]:size-5",
  large: "[&>svg]:size-[22px]",
};

const SPINNER_SIZE: Record<ButtonSize, number> = { small: 14, medium: 16, large: 18 };

export interface ButtonProps
  extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "color"> {
  variant?: ButtonVariant;
  color?: ButtonColor;
  size?: ButtonSize;
  startIcon?: React.ReactNode;
  endIcon?: React.ReactNode;
  fullWidth?: boolean;
  /** Shows a spinner in place of `startIcon` and disables the button. */
  loading?: boolean;
  /** Contained buttons only: no shadow. */
  disableElevation?: boolean;
  /** Renders an `<a>` instead of a `<button>`. */
  href?: string;
  target?: string;
  rel?: string;
  download?: string | boolean;
  ref?: React.Ref<HTMLButtonElement>;
}

export function Button({
  variant: variantProp,
  color: colorProp,
  size: sizeProp,
  startIcon,
  endIcon,
  fullWidth = false,
  loading = false,
  disableElevation,
  disabled: disabledProp,
  href,
  className,
  children,
  type,
  ref,
  ...rest
}: ButtonProps) {
  const group = React.useContext(ButtonGroupContext);
  const variant = variantProp ?? group?.variant ?? "text";
  const color = colorProp ?? group?.color ?? "primary";
  const size = sizeProp ?? group?.size ?? "medium";
  const disabled = Boolean(disabledProp || group?.disabled || loading);
  const flat = Boolean(disableElevation ?? group?.disableElevation);

  const classes = cn(
    colorVars[color],
    buttonVariants({ variant, size, fullWidth, flat }),
    className
  );

  const leading = loading ? (
    <CircularProgress size={SPINNER_SIZE[size]} color="inherit" />
  ) : (
    startIcon
  );

  const content = (
    <>
      {leading ? (
        <span
          className={cn(
            "mr-2 inline-flex shrink-0 items-center",
            size === "small" ? "-ml-0.5" : "-ml-1",
            ICON_SIZE[size]
          )}
        >
          {leading}
        </span>
      ) : null}
      {children}
      {endIcon ? (
        <span
          className={cn(
            "ml-2 inline-flex shrink-0 items-center",
            size === "small" ? "-mr-0.5" : "-mr-1",
            ICON_SIZE[size]
          )}
        >
          {endIcon}
        </span>
      ) : null}
    </>
  );

  if (href !== undefined) {
    const anchorProps = rest as unknown as React.AnchorHTMLAttributes<HTMLAnchorElement>;
    return (
      <a
        ref={ref as unknown as React.Ref<HTMLAnchorElement>}
        href={disabled ? undefined : href}
        aria-disabled={disabled || undefined}
        tabIndex={disabled ? -1 : undefined}
        className={classes}
        {...anchorProps}
      >
        {content}
      </a>
    );
  }

  return (
    <button
      ref={ref}
      type={type ?? "button"}
      disabled={disabled}
      className={classes}
      {...rest}
    >
      {content}
    </button>
  );
}

/* ── IconButton ─────────────────────────────────────────────────────────── */

export interface IconButtonProps
  extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "color"> {
  size?: ButtonSize;
  color?: ButtonColor | "default";
  /** Pulls the button into the edge of its container with a negative margin. */
  edge?: "start" | "end" | false;
  ref?: React.Ref<HTMLButtonElement>;
}

const iconButtonVariants = cva(
  "relative box-border inline-flex shrink-0 cursor-pointer select-none items-center justify-center rounded-full border-0 bg-transparent align-middle outline-none transition-colors duration-150 [-webkit-tap-highlight-color:transparent] focus-visible:bg-hover focus-visible:outline-2 focus-visible:outline-(--c) disabled:pointer-events-none disabled:cursor-default disabled:text-disabled",
  {
    variants: {
      size: {
        small: "p-[5px] text-[1.125rem]",
        medium: "p-2 text-[1.5rem]",
        large: "p-3 text-[1.75rem]",
      },
      color: {
        default: "fg-alpha-54 hover:bg-hover active:bg-selected dark:text-fg",
        inherit: "text-inherit hover:bg-hover active:bg-selected",
        colored:
          "text-(color:--c) hover:bg-(--c)/4 active:bg-(--c)/12 dark:hover:bg-(--c)/8",
      },
    },
  }
);

export function IconButton({
  size = "medium",
  color = "default",
  edge = false,
  className,
  type,
  ref,
  ...rest
}: IconButtonProps) {
  const small = size === "small";
  return (
    <button
      ref={ref}
      type={type ?? "button"}
      className={cn(
        colorVars[color],
        iconButtonVariants({
          size,
          color: color === "default" || color === "inherit" ? color : "colored",
        }),
        edge === "start" && (small ? "-ml-[3px]" : "-ml-3"),
        edge === "end" && (small ? "-mr-[3px]" : "-mr-3"),
        className
      )}
      {...rest}
    />
  );
}

/* ── ButtonGroup ────────────────────────────────────────────────────────── */

export interface ButtonGroupProps
  extends Omit<React.HTMLAttributes<HTMLDivElement>, "color"> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  color?: ButtonColor;
  disabled?: boolean;
  fullWidth?: boolean;
  disableElevation?: boolean;
  orientation?: "horizontal" | "vertical";
  ref?: React.Ref<HTMLDivElement>;
}

/**
 * Joins its child Buttons into one control: inner corners squared off, borders
 * shared. Children inherit `variant`, `size`, `color` and `disabled`.
 */
export function ButtonGroup({
  variant = "outlined",
  size = "medium",
  color = "primary",
  disabled,
  fullWidth,
  disableElevation,
  orientation = "horizontal",
  className,
  children,
  ref,
  ...rest
}: ButtonGroupProps) {
  const context = React.useMemo<ButtonGroupContextValue>(
    // The group draws the one shadow; the buttons inside are always flat.
    () => ({ variant, size, color, disabled, disableElevation: true }),
    [variant, size, color, disabled]
  );
  const vertical = orientation === "vertical";
  return (
    <ButtonGroupContext.Provider value={context}>
      <div
        ref={ref}
        role="group"
        className={cn(
          "inline-flex rounded [&>*]:min-w-10",
          fullWidth && "flex w-full [&>*]:flex-1",
          vertical
            ? "flex-col [&>*:not(:first-child)]:rounded-t-none [&>*:not(:last-child)]:rounded-b-none"
            : "[&>*:not(:first-child)]:rounded-l-none [&>*:not(:last-child)]:rounded-r-none",
          variant === "outlined" &&
            (vertical
              ? "[&>*:not(:first-child)]:-mt-px"
              : "[&>*:not(:first-child)]:-ml-px"),
          variant === "outlined" && "[&>*:hover]:z-1",
          variant === "text" &&
            (vertical
              ? "[&>*:not(:last-child)]:border-b [&>*:not(:last-child)]:border-solid [&>*:not(:last-child)]:border-outline"
              : "[&>*:not(:last-child)]:border-r [&>*:not(:last-child)]:border-solid [&>*:not(:last-child)]:border-outline"),
          variant === "contained" && [
            !disableElevation && !disabled && "shadow-e2",
            vertical
              ? "[&>*:not(:last-child)]:border-b [&>*:not(:last-child)]:border-solid [&>*:not(:last-child)]:border-black/20"
              : "[&>*:not(:last-child)]:border-r [&>*:not(:last-child)]:border-solid [&>*:not(:last-child)]:border-black/20",
          ],
          className
        )}
        {...rest}
      >
        {children}
      </div>
    </ButtonGroupContext.Provider>
  );
}
