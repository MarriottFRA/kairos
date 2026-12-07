import * as React from "react";
import { cn } from "./cn";

/*
 * FieldShell — the chrome shared by TextField, Select and Combobox: MUI's
 * outlined box with a notched floating label (or the bare "standard" underline),
 * adornments and helper text.
 *
 * Focus, hover and "has a value" are all read by CSS from the DOM, so typing in
 * a field re-renders nothing here:
 *   - focused  = :focus-within, or a Base UI trigger/input inside it carrying
 *                [data-popup-open] (a Select's focus moves into its popup);
 *   - floated  = focused, or [data-shrink] set by the caller, or the real input
 *                (marked [data-field-input]) not showing its placeholder. Inputs
 *                with no placeholder are given " " so :placeholder-shown works.
 */

export type FieldSize = "small" | "medium";
export type FieldVariant = "outlined" | "standard" | "filled";

export interface FieldShellProps {
  label?: React.ReactNode;
  size?: FieldSize;
  variant?: FieldVariant;
  fullWidth?: boolean;
  disabled?: boolean;
  error?: boolean;
  required?: boolean;
  helperText?: React.ReactNode;
  /** Float the label regardless of focus or content. */
  shrink?: boolean;
  startAdornment?: React.ReactNode;
  endAdornment?: React.ReactNode;
  /** Standard variant: no underline. */
  disableUnderline?: boolean;
  /** The box grows with its content (textarea, chips) instead of a fixed height. */
  autoHeight?: boolean;
  /** `id` of the control, for the label's `htmlFor`. */
  htmlFor?: string;
  labelId?: string;
  helperTextId?: string;
  /** Classes for the outermost element. */
  className?: string;
  /** Classes for the box that holds the control. */
  boxClassName?: string;
  style?: React.CSSProperties;
  /** Ref to the outermost element. */
  rootRef?: React.Ref<HTMLDivElement>;
  /** Ref to the box; popups anchor to it. */
  boxRef?: React.Ref<HTMLDivElement>;
  /** Component to render the box with (default `"div"`); must render a div. */
  boxAs?: React.ElementType;
  /** Remaining DOM props for the outermost element. */
  rootProps?: React.HTMLAttributes<HTMLDivElement>;
  children: React.ReactNode;
}

const LABEL_BASE =
  "pointer-events-none absolute left-0 top-0 z-1 block origin-top-left truncate font-sans text-body1 leading-[1.4375em] transition-[translate,scale,color,max-width] duration-200 ease-out";

const LABEL_OUTLINED =
  "max-w-[calc(100%-24px)] translate-x-3.5 group-[:is(:focus-within,[data-shrink],:has([data-popup-open]),:has([data-field-input]:not(:placeholder-shown)))]/field:pointer-events-auto group-[:is(:focus-within,[data-shrink],:has([data-popup-open]),:has([data-field-input]:not(:placeholder-shown)))]/field:max-w-[calc(133%-32px)] group-[:is(:focus-within,[data-shrink],:has([data-popup-open]),:has([data-field-input]:not(:placeholder-shown)))]/field:-translate-y-[9px] group-[:is(:focus-within,[data-shrink],:has([data-popup-open]),:has([data-field-input]:not(:placeholder-shown)))]/field:scale-75";

const LABEL_STANDARD =
  "max-w-full translate-x-0 group-[:is(:focus-within,[data-shrink],:has([data-popup-open]),:has([data-field-input]:not(:placeholder-shown)))]/field:max-w-[133%] group-[:is(:focus-within,[data-shrink],:has([data-popup-open]),:has([data-field-input]:not(:placeholder-shown)))]/field:-translate-y-[1.5px] group-[:is(:focus-within,[data-shrink],:has([data-popup-open]),:has([data-field-input]:not(:placeholder-shown)))]/field:scale-75";

const LABEL_FOCUS_COLOR =
  "group-[:is(:focus-within,:has([data-popup-open]))]/field:text-primary";

const LEGEND =
  "invisible float-none m-0 block h-[11px] w-auto max-w-[0.01px] overflow-hidden whitespace-nowrap p-0 text-[0.75em] leading-[11px] transition-[max-width] duration-100 ease-out group-[:is(:focus-within,[data-shrink],:has([data-popup-open]),:has([data-field-input]:not(:placeholder-shown)))]/field:max-w-full";

const NOTCH_BASE =
  "pointer-events-none absolute inset-x-0 bottom-0 m-0 min-w-0 overflow-hidden rounded-[inherit] border border-solid px-2 text-left";

const NOTCH_IDLE =
  "border-outline group-[:hover:not(:focus-within,:has([data-popup-open]))]/field:border-fg group-[:is(:focus-within,:has([data-popup-open]))]/field:border-2 group-[:is(:focus-within,:has([data-popup-open]))]/field:border-primary";

const NOTCH_ERROR =
  "border-error group-[:is(:focus-within,:has([data-popup-open]))]/field:border-2";

const UNDERLINE_BASE =
  "before:pointer-events-none before:absolute before:inset-x-0 before:bottom-0 before:border-0 before:border-b before:border-solid before:content-[''] after:pointer-events-none after:absolute after:inset-x-0 after:bottom-0 after:scale-x-0 after:border-0 after:border-b-2 after:border-solid after:transition-transform after:duration-200 after:content-[''] group-[:is(:focus-within,:has([data-popup-open]))]/field:after:scale-x-100";

function focusInnerInput(event: React.MouseEvent<HTMLDivElement>) {
  // A press on the box's own padding (or an adornment's gap) lands on no
  // control; send it to the input the way a native field would.
  if (event.target !== event.currentTarget) return;
  const input = event.currentTarget.querySelector<HTMLElement>("[data-field-input]");
  if (input) {
    event.preventDefault();
    input.focus();
  }
}

export function FieldShell({
  label,
  size = "medium",
  variant = "outlined",
  fullWidth = false,
  disabled = false,
  error = false,
  required = false,
  helperText,
  shrink = false,
  startAdornment,
  endAdornment,
  disableUnderline = false,
  autoHeight = false,
  htmlFor,
  labelId,
  helperTextId,
  className,
  boxClassName,
  style,
  rootRef,
  boxRef,
  boxAs,
  rootProps,
  children,
}: FieldShellProps) {
  const Box: React.ElementType = boxAs ?? "div";
  const outlined = variant !== "standard";
  const small = size === "small";
  const hasLabel = label !== undefined && label !== null && label !== false && label !== "";
  const hasHelper =
    helperText !== undefined && helperText !== null && helperText !== false && helperText !== "";
  const hasStart = startAdornment !== undefined && startAdornment !== null && startAdornment !== false;
  const hasEnd = endAdornment !== undefined && endAdornment !== null && endAdornment !== false;

  return (
    <div
      {...rootProps}
      ref={rootRef}
      data-shrink={shrink || hasStart ? "" : undefined}
      data-error={error ? "" : undefined}
      data-disabled={disabled ? "" : undefined}
      data-size={size}
      data-variant={outlined ? "outlined" : "standard"}
      className={cn(
        "group/field relative m-0 min-w-0 flex-col border-0 p-0 align-top font-sans",
        fullWidth ? "flex w-full" : "inline-flex",
        className
      )}
      style={style}
    >
      {hasLabel ? (
        <label
          id={labelId}
          htmlFor={htmlFor}
          className={cn(
            LABEL_BASE,
            outlined ? LABEL_OUTLINED : LABEL_STANDARD,
            outlined ? (small ? "translate-y-[9px]" : "translate-y-4") : small ? "translate-y-[17px]" : "translate-y-5",
            disabled
              ? "text-disabled"
              : error
                ? "text-error"
                : ["text-muted", LABEL_FOCUS_COLOR]
          )}
        >
          {label}
          {required ? (
            <span aria-hidden className={error ? "text-error" : undefined}>
              {" *"}
            </span>
          ) : null}
        </label>
      ) : null}

      <Box
        ref={boxRef}
        data-field-box=""
        onMouseDown={disabled ? undefined : focusInnerInput}
        className={cn(
          "relative box-border flex w-full min-w-0 cursor-text items-center font-sans text-body1 leading-[1.4375em]",
          disabled ? "cursor-default text-disabled" : "text-fg",
          outlined
            ? ["rounded", hasStart && "pl-3.5", hasEnd && "pr-3.5"]
            : [
                hasLabel && "mt-4",
                !disableUnderline && [
                  UNDERLINE_BASE,
                  error
                    ? "before:border-error after:border-error"
                    : disabled
                      ? "before:border-dotted before:border-fg-alpha-42 after:border-primary"
                      : "before:border-fg-alpha-42 after:border-primary hover:before:border-b-2 hover:before:border-fg",
                ],
              ],
          autoHeight
            ? outlined
              ? small
                ? "min-h-10"
                : "min-h-14"
              : "min-h-8"
            : null,
          boxClassName
        )}
      >
        {hasStart ? startAdornment : null}
        {children}
        {hasEnd ? endAdornment : null}
        {outlined ? (
          <fieldset
            aria-hidden
            className={cn(
              NOTCH_BASE,
              hasLabel ? "-top-[5px]" : "top-0",
              disabled ? "border-fg-alpha-26" : error ? NOTCH_ERROR : NOTCH_IDLE
            )}
          >
            {hasLabel ? (
              <legend className={LEGEND}>
                <span className="visible inline-block px-[5px] opacity-0">
                  {label}
                  {required ? " *" : null}
                </span>
              </legend>
            ) : null}
          </fieldset>
        ) : null}
      </Box>

      {hasHelper ? (
        <p
          id={helperTextId}
          className={cn(
            "mb-0 mt-[3px] text-left text-caption",
            outlined ? "mx-3.5" : "mx-0",
            disabled ? "text-disabled" : error ? "text-error" : "text-muted"
          )}
        >
          {helperText}
        </p>
      ) : null}
    </div>
  );
}

/* Input paddings per variant/size, shared by every control hosted in a shell. */

/** Classes for a single-line `<input>` (or trigger) filling a FieldShell box. */
export function fieldInputClass(
  variant: FieldVariant,
  size: FieldSize,
  hasStart: boolean,
  hasEnd: boolean
): string {
  const outlined = variant !== "standard";
  return cn(
    "m-0 box-border block w-full min-w-0 flex-1 rounded-[inherit] border-0 bg-transparent font-[inherit] text-[length:inherit] leading-[inherit] tracking-[inherit] text-inherit outline-none placeholder:fg-alpha-42 placeholder:opacity-100 disabled:cursor-default disabled:[-webkit-text-fill-color:var(--disabled)] dark:placeholder:fg-alpha-50",
    outlined
      ? [
          size === "small" ? "h-10 py-[8.5px]" : "h-14 py-[16.5px]",
          hasStart ? "pl-0" : "pl-3.5",
          hasEnd ? "pr-0" : "pr-3.5",
        ]
      : [size === "small" ? "h-[29px] pb-[5px] pt-px" : "h-8 pb-[5px] pt-1", "px-0"]
  );
}

/* ── FormControl context ────────────────────────────────────────────────── */

export interface FormControlState {
  size?: FieldSize;
  error?: boolean;
  disabled?: boolean;
  fullWidth?: boolean;
  required?: boolean;
}

/**
 * Defaults a `FormControl` hands to the TextField / Select / Combobox inside
 * it, so `<FormControl size="small"><Select …/></FormControl>` keeps working.
 */
export const FormControlContext = React.createContext<FormControlState | null>(null);
