import * as React from "react";
import { cn } from "./cn";
import {
  FieldShell,
  FormControlContext,
  fieldInputClass,
  type FieldSize,
  type FieldVariant,
  type FormControlState,
} from "./field-shell";
import { Select, type SelectProps } from "./select";

export type { FieldSize, FieldVariant } from "./field-shell";

/* ── TextField ──────────────────────────────────────────────────────────── */

type NativeInputAttrs = React.InputHTMLAttributes<HTMLInputElement> &
  React.TextareaHTMLAttributes<HTMLTextAreaElement> & {
    [key: `data-${string}`]: string | number | boolean | undefined;
  };

export interface TextFieldProps
  extends Omit<
    React.HTMLAttributes<HTMLDivElement>,
    "onChange" | "onKeyDown" | "onBlur" | "onFocus" | "defaultValue" | "children"
  > {
  label?: React.ReactNode;
  value?: string | number | null;
  defaultValue?: string | number;
  /** The native change event; with `select`, `{ target: { value } }`. */
  onChange?: React.ChangeEventHandler<HTMLInputElement | HTMLTextAreaElement>;
  type?: React.HTMLInputTypeAttribute;
  placeholder?: string;
  size?: FieldSize;
  /** `"standard"` = no box, just an underline (grid editors). */
  variant?: FieldVariant;
  fullWidth?: boolean;
  disabled?: boolean;
  error?: boolean;
  helperText?: React.ReactNode;
  required?: boolean;
  multiline?: boolean;
  minRows?: number;
  maxRows?: number;
  /** A fixed number of rows (no auto-grow). */
  rows?: number;
  autoFocus?: boolean;
  name?: string;
  id?: string;
  inputRef?: React.Ref<HTMLInputElement | HTMLTextAreaElement>;
  startAdornment?: React.ReactNode;
  endAdornment?: React.ReactNode;
  /** Native attributes for the `<input>`: min, max, step, maxLength, inputMode… */
  inputProps?: NativeInputAttrs;
  /** Classes for the `<input>` / `<textarea>` itself. */
  inputClassName?: string;
  onKeyDown?: React.KeyboardEventHandler<HTMLInputElement | HTMLTextAreaElement>;
  onBlur?: React.FocusEventHandler<HTMLInputElement | HTMLTextAreaElement>;
  onFocus?: React.FocusEventHandler<HTMLInputElement | HTMLTextAreaElement>;
  autoComplete?: string;
  readOnly?: boolean;
  /** Float the label regardless of content. */
  shrink?: boolean;
  /** Standard variant: no underline. */
  disableUnderline?: boolean;
  /** Render a Select with this field's label and helper text. */
  select?: boolean;
  /** Extra props for the Select when `select` is set (e.g. `displayEmpty`). */
  SelectProps?: Partial<SelectProps<string | number>>;
  /** `MenuItem`s, when `select` is set. */
  children?: React.ReactNode;
  ref?: React.Ref<HTMLDivElement>;
}

/** Input types whose native UI always shows something, so the label must float. */
const ALWAYS_SHRINK = new Set(["date", "time", "datetime-local", "month", "week", "color", "file", "range"]);

const LINE_EM = 1.4375;

export function TextField({
  label,
  value,
  defaultValue,
  onChange,
  type = "text",
  placeholder,
  size: sizeProp,
  variant = "outlined",
  fullWidth: fullWidthProp,
  disabled: disabledProp,
  error: errorProp,
  helperText,
  required: requiredProp,
  multiline = false,
  minRows,
  maxRows,
  rows,
  autoFocus,
  name,
  id: idProp,
  inputRef,
  startAdornment,
  endAdornment,
  inputProps,
  inputClassName,
  onKeyDown,
  onBlur,
  onFocus,
  autoComplete,
  readOnly,
  shrink,
  disableUnderline,
  select = false,
  SelectProps: selectProps,
  children,
  className,
  style,
  ref,
  ...rest
}: TextFieldProps) {
  const form = React.useContext(FormControlContext);
  const size = sizeProp ?? form?.size ?? "medium";
  const fullWidth = fullWidthProp ?? form?.fullWidth ?? false;
  const disabled = disabledProp ?? form?.disabled ?? false;
  const error = errorProp ?? form?.error ?? false;
  const required = requiredProp ?? form?.required ?? false;

  const reactId = React.useId();
  const id = idProp ?? reactId;
  const helperTextId = helperText ? `${id}-helper` : undefined;

  if (select) {
    const handleSelectChange = onChange
      ? (event: { target: { value: string | number; name?: string } }) =>
          onChange(
            event as unknown as React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>
          )
      : undefined;
    return (
      <Select<string | number>
        value={value}
        onChange={handleSelectChange}
        label={label}
        size={size}
        variant={variant}
        fullWidth={fullWidth}
        disabled={disabled}
        error={error}
        required={required}
        helperText={helperText}
        placeholder={placeholder}
        autoFocus={autoFocus}
        disableUnderline={disableUnderline}
        startAdornment={startAdornment}
        name={name}
        id={id}
        className={className}
        inputClassName={inputClassName}
        style={style}
        ref={inputRef as React.Ref<HTMLButtonElement> | undefined}
        {...selectProps}
      >
        {children}
      </Select>
    );
  }

  const outlined = variant !== "standard";
  const small = size === "small";
  const hasStart = startAdornment !== undefined && startAdornment !== null && startAdornment !== false;
  const hasEnd = endAdornment !== undefined && endAdornment !== null && endAdornment !== false;
  const forceShrink = Boolean(shrink || placeholder || ALWAYS_SHRINK.has(type));

  let control: React.ReactNode;
  if (multiline) {
    const autoGrow = rows === undefined;
    const textareaStyle: React.CSSProperties | undefined = autoGrow
      ? {
          minHeight: `${(minRows ?? 1) * LINE_EM}em`,
          maxHeight: maxRows !== undefined ? `${maxRows * LINE_EM}em` : undefined,
        }
      : undefined;
    control = (
      <textarea
        data-field-input=""
        ref={inputRef as React.Ref<HTMLTextAreaElement> | undefined}
        id={id}
        name={name}
        rows={rows ?? minRows ?? 1}
        value={value === null ? "" : value}
        defaultValue={defaultValue}
        onChange={onChange}
        onKeyDown={onKeyDown}
        onBlur={onBlur}
        onFocus={onFocus}
        placeholder={placeholder ?? " "}
        disabled={disabled}
        readOnly={readOnly}
        required={required}
        autoFocus={autoFocus}
        autoComplete={autoComplete}
        aria-invalid={error || undefined}
        aria-describedby={helperTextId}
        style={textareaStyle}
        {...(inputProps as React.TextareaHTMLAttributes<HTMLTextAreaElement> | undefined)}
        className={cn(
          "m-0 box-border block w-full min-w-0 flex-1 resize-none border-0 bg-transparent p-0 font-[inherit] text-[length:inherit] leading-[inherit] tracking-[inherit] text-inherit outline-none placeholder:fg-alpha-42 placeholder:opacity-100 dark:placeholder:fg-alpha-50",
          // `field-sizing` would also shrink the width to the text; keep roughly
          // the 20 characters a plain input is wide by default.
          autoGrow && "min-w-[11.5rem] [field-sizing:content]",
          inputClassName
        )}
      />
    );
  } else {
    control = (
      <input
        data-field-input=""
        ref={inputRef as React.Ref<HTMLInputElement> | undefined}
        id={id}
        name={name}
        type={type}
        value={value === null ? "" : value}
        defaultValue={defaultValue}
        onChange={onChange}
        onKeyDown={onKeyDown}
        onBlur={onBlur}
        onFocus={onFocus}
        placeholder={placeholder ?? " "}
        disabled={disabled}
        readOnly={readOnly}
        required={required}
        autoFocus={autoFocus}
        autoComplete={autoComplete}
        aria-invalid={error || undefined}
        aria-describedby={helperTextId}
        {...(inputProps as React.InputHTMLAttributes<HTMLInputElement> | undefined)}
        className={cn(fieldInputClass(variant, size, hasStart, hasEnd), inputClassName)}
      />
    );
  }

  return (
    <FieldShell
      label={label}
      size={size}
      variant={variant}
      fullWidth={fullWidth}
      disabled={disabled}
      error={error}
      required={required}
      helperText={helperText}
      shrink={forceShrink}
      startAdornment={startAdornment}
      endAdornment={endAdornment}
      disableUnderline={disableUnderline}
      autoHeight={multiline}
      htmlFor={id}
      helperTextId={helperTextId}
      className={className}
      boxClassName={
        multiline
          ? outlined
            ? small
              ? "px-3.5 py-[8.5px]"
              : "px-3.5 py-[16.5px]"
            : "pb-[5px] pt-1"
          : undefined
      }
      style={style}
      rootRef={ref}
      rootProps={rest}
    >
      {control}
    </FieldShell>
  );
}

/* ── InputAdornment ─────────────────────────────────────────────────────── */

export interface InputAdornmentProps extends React.HTMLAttributes<HTMLDivElement> {
  position: "start" | "end";
  /** Let clicks fall through to the input. */
  disablePointerEvents?: boolean;
  ref?: React.Ref<HTMLDivElement>;
}

export function InputAdornment({
  position,
  disablePointerEvents = false,
  className,
  ref,
  ...rest
}: InputAdornmentProps) {
  return (
    <div
      ref={ref}
      className={cn(
        "flex h-[0.01em] max-h-[2em] shrink-0 items-center whitespace-nowrap text-body1 text-muted",
        position === "start" ? "mr-2" : "ml-2",
        disablePointerEvents && "pointer-events-none",
        className
      )}
      {...rest}
    />
  );
}

/* ── Bare primitives ────────────────────────────────────────────────────── */

const BARE_FIELD =
  "m-0 box-border block w-full min-w-0 rounded border border-solid border-outline bg-transparent px-3.5 font-sans text-body1 text-fg outline-none transition-colors placeholder:fg-alpha-42 hover:border-fg focus:border-primary focus:shadow-[inset_0_0_0_1px_var(--primary)] disabled:border-fg-alpha-26 disabled:text-disabled aria-invalid:border-error aria-invalid:focus:shadow-[inset_0_0_0_1px_var(--error)] dark:placeholder:fg-alpha-50";

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  error?: boolean;
  ref?: React.Ref<HTMLInputElement>;
}

/** A plain bordered input, 40px tall, with no label or helper text. */
export function Input({ error, className, ref, ...rest }: InputProps) {
  return (
    <input
      ref={ref}
      aria-invalid={error || undefined}
      className={cn(BARE_FIELD, "h-10", className)}
      {...rest}
    />
  );
}

export interface TextareaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  error?: boolean;
  ref?: React.Ref<HTMLTextAreaElement>;
}

/** A plain bordered textarea that grows with its content. */
export function Textarea({ error, className, rows = 3, ref, ...rest }: TextareaProps) {
  return (
    <textarea
      ref={ref}
      rows={rows}
      aria-invalid={error || undefined}
      className={cn(BARE_FIELD, "resize-y py-2 [field-sizing:content]", className)}
      {...rest}
    />
  );
}

/* ── Form bits ──────────────────────────────────────────────────────────── */

export interface FormLabelProps extends React.LabelHTMLAttributes<HTMLLabelElement> {
  error?: boolean;
  disabled?: boolean;
  required?: boolean;
  /** e.g. `"legend"` inside a `FormControl component="fieldset"`. */
  component?: React.ElementType;
  ref?: React.Ref<HTMLLabelElement>;
}

export function FormLabel({
  error: errorProp,
  disabled: disabledProp,
  required: requiredProp,
  component,
  className,
  children,
  ref,
  ...rest
}: FormLabelProps) {
  const form = React.useContext(FormControlContext);
  const error = errorProp ?? form?.error ?? false;
  const disabled = disabledProp ?? form?.disabled ?? false;
  const required = requiredProp ?? form?.required ?? false;
  const Comp: React.ElementType = component ?? "label";
  return (
    <Comp
      ref={ref}
      className={cn(
        "m-0 block p-0 text-body1",
        disabled ? "text-disabled" : error ? "text-error" : "text-muted",
        className
      )}
      {...rest}
    >
      {children}
      {required ? <span aria-hidden>{" *"}</span> : null}
    </Comp>
  );
}

export interface FormHelperTextProps extends React.HTMLAttributes<HTMLParagraphElement> {
  error?: boolean;
  disabled?: boolean;
  ref?: React.Ref<HTMLParagraphElement>;
}

export function FormHelperText({
  error: errorProp,
  disabled: disabledProp,
  className,
  ref,
  ...rest
}: FormHelperTextProps) {
  const form = React.useContext(FormControlContext);
  const error = errorProp ?? form?.error ?? false;
  const disabled = disabledProp ?? form?.disabled ?? false;
  return (
    <p
      ref={ref}
      className={cn(
        "mx-3.5 mb-0 mt-[3px] text-left text-caption",
        disabled ? "text-disabled" : error ? "text-error" : "text-muted",
        className
      )}
      {...rest}
    />
  );
}

export interface FormControlProps extends React.HTMLAttributes<HTMLDivElement> {
  fullWidth?: boolean;
  size?: FieldSize;
  error?: boolean;
  disabled?: boolean;
  required?: boolean;
  /** e.g. `"fieldset"`. */
  component?: React.ElementType;
  /** Accepted for MUI compatibility; set `variant` on the field itself. */
  variant?: FieldVariant;
  ref?: React.Ref<HTMLDivElement>;
}

/**
 * A layout wrapper. It passes `size`, `error`, `disabled`, `required` and
 * `fullWidth` down as defaults to the TextField / Select inside it.
 */
export function FormControl({
  fullWidth,
  size,
  error,
  disabled,
  required,
  component,
  variant: _variant,
  className,
  ref,
  ...rest
}: FormControlProps) {
  const state = React.useMemo<FormControlState>(
    () => ({ size, error, disabled, required, fullWidth }),
    [size, error, disabled, required, fullWidth]
  );
  const Comp: React.ElementType = component ?? "div";
  return (
    <FormControlContext.Provider value={state}>
      <Comp
        ref={ref}
        className={cn(
          "relative m-0 min-w-0 flex-col border-0 p-0 align-top",
          fullWidth ? "flex w-full" : "inline-flex",
          className
        )}
        {...rest}
      />
    </FormControlContext.Provider>
  );
}

export interface InputLabelProps extends React.LabelHTMLAttributes<HTMLLabelElement> {
  ref?: React.Ref<HTMLLabelElement>;
}

/**
 * A simple label. Inside a `FormControl` it renders nothing: there the Select
 * (or TextField) draws its own floating label from its `label` prop, and a
 * second one would sit on top of it.
 */
export function InputLabel({ className, ref, ...rest }: InputLabelProps) {
  const form = React.useContext(FormControlContext);
  if (form) return null;
  return (
    <label ref={ref} className={cn("block text-body1 text-muted", className)} {...rest} />
  );
}

/* ── FormControlLabel ───────────────────────────────────────────────────── */

interface ControlProps {
  disabled?: boolean;
  value?: unknown;
  checked?: boolean;
  onChange?: unknown;
  name?: string;
}

export interface FormControlLabelProps
  extends Omit<React.LabelHTMLAttributes<HTMLLabelElement>, "onChange"> {
  /** A Checkbox, Switch or Radio. */
  control: React.ReactElement;
  label?: React.ReactNode;
  labelPlacement?: "end" | "start" | "top" | "bottom";
  disabled?: boolean;
  /** Passed to the control (a Radio's value inside a RadioGroup). */
  value?: unknown;
  /** Passed to the control when given. */
  checked?: boolean;
  /** Passed to the control when given. */
  onChange?: (event: React.ChangeEvent<HTMLInputElement>, checked: boolean) => void;
  name?: string;
  /** Classes for the label text. */
  labelClassName?: string;
  ref?: React.Ref<HTMLLabelElement>;
}

const PLACEMENT = {
  end: "-ml-[11px] mr-4 flex-row",
  start: "-mr-[11px] ml-4 flex-row-reverse",
  top: "mx-4 flex-col-reverse",
  bottom: "mx-4 flex-col",
} as const;

export function FormControlLabel({
  control,
  label,
  labelPlacement = "end",
  disabled: disabledProp,
  value,
  checked,
  onChange,
  name,
  labelClassName,
  className,
  ref,
  ...rest
}: FormControlLabelProps) {
  const controlProps = control.props as ControlProps;
  const disabled = disabledProp ?? controlProps.disabled ?? false;

  // Only clone when there is something to hand down.
  let rendered = control;
  const extra: ControlProps = {};
  let needsClone = false;
  if (disabledProp !== undefined && controlProps.disabled === undefined) {
    extra.disabled = disabledProp;
    needsClone = true;
  }
  if (value !== undefined && controlProps.value === undefined) {
    extra.value = value;
    needsClone = true;
  }
  if (checked !== undefined && controlProps.checked === undefined) {
    extra.checked = checked;
    needsClone = true;
  }
  if (onChange !== undefined && controlProps.onChange === undefined) {
    extra.onChange = onChange;
    needsClone = true;
  }
  if (name !== undefined && controlProps.name === undefined) {
    extra.name = name;
    needsClone = true;
  }
  if (needsClone) rendered = React.cloneElement(control, extra);

  return (
    <label
      ref={ref}
      className={cn(
        "inline-flex items-center align-middle [-webkit-tap-highlight-color:transparent]",
        PLACEMENT[labelPlacement],
        disabled ? "cursor-default" : "cursor-pointer",
        className
      )}
      {...rest}
    >
      {rendered}
      <span className={cn("text-body1", disabled && "text-disabled", labelClassName)}>
        {label}
      </span>
    </label>
  );
}
