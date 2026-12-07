import * as React from "react";
import { Slider as BaseSlider } from "@base-ui/react/slider";
import { Check, Minus } from "lucide-react";
import { cn } from "./cn";
import { colorVars, type PaletteColor } from "./colors";

/*
 * Checkbox, Switch and Radio are native inputs with a drawn face on top: the
 * (invisible) input covers the whole hit area, so labels, forms, keyboard and
 * `event.target.checked` all behave natively and each one costs a few DOM nodes
 * and no state — they are rendered by the hundred in grids and lists.
 */

type ControlColor = PaletteColor | "default";

type NativeInputProps = Omit<
  React.InputHTMLAttributes<HTMLInputElement>,
  "size" | "onChange" | "color" | "type"
>;

const HIT_AREA =
  "relative box-border inline-flex shrink-0 items-center justify-center rounded-full align-middle transition-colors [-webkit-tap-highlight-color:transparent] has-[:enabled:hover]:bg-(--c)/4 has-[:focus-visible]:bg-(--c)/12 dark:has-[:enabled:hover]:bg-(--c)/8";

const HIDDEN_INPUT =
  "peer absolute inset-0 z-1 m-0 size-full cursor-pointer p-0 opacity-0 disabled:cursor-default";

/* ── Checkbox ───────────────────────────────────────────────────────────── */

export interface CheckboxProps extends NativeInputProps {
  checked?: boolean;
  indeterminate?: boolean;
  onChange?: (event: React.ChangeEvent<HTMLInputElement>, checked: boolean) => void;
  size?: "small" | "medium";
  color?: ControlColor;
  /** Custom face while unchecked. */
  icon?: React.ReactNode;
  /** Custom face while checked. */
  checkedIcon?: React.ReactNode;
  /** No padding around the box (for dense table cells). */
  disablePadding?: boolean;
  inputRef?: React.Ref<HTMLInputElement>;
  /** Classes for the outer hit area. */
  className?: string;
  style?: React.CSSProperties;
  /** The outer element (what a Tooltip anchors to). */
  ref?: React.Ref<HTMLSpanElement>;
}

export function Checkbox({
  checked,
  indeterminate = false,
  onChange,
  size = "medium",
  color = "primary",
  icon,
  checkedIcon,
  disablePadding = false,
  inputRef,
  className,
  style,
  ref,
  ...rest
}: CheckboxProps) {
  const localRef = React.useRef<HTMLInputElement | null>(null);
  const setInputRef = React.useCallback(
    (node: HTMLInputElement | null) => {
      localRef.current = node;
      if (typeof inputRef === "function") inputRef(node);
      else if (inputRef) (inputRef as React.RefObject<HTMLInputElement | null>).current = node;
    },
    [inputRef]
  );
  // `indeterminate` exists only as a DOM property.
  React.useEffect(() => {
    if (localRef.current) localRef.current.indeterminate = indeterminate;
  }, [indeterminate]);

  const small = size === "small";
  const custom = icon !== undefined || checkedIcon !== undefined;

  return (
    <span
      ref={ref}
      style={style}
      className={cn(
        HIT_AREA,
        colorVars[color],
        disablePadding ? "p-0" : small ? "p-[11px]" : "p-3",
        className
      )}
    >
      <input
        ref={setInputRef}
        type="checkbox"
        checked={checked}
        aria-checked={indeterminate ? "mixed" : undefined}
        onChange={onChange ? (event) => onChange(event, event.target.checked) : undefined}
        className={HIDDEN_INPUT}
        {...rest}
      />
      {custom ? (
        <>
          <span className="inline-flex fg-alpha-60 peer-checked:hidden peer-disabled:text-disabled">
            {icon}
          </span>
          <span className="hidden text-(color:--c) peer-checked:inline-flex peer-disabled:text-disabled">
            {checkedIcon ?? icon}
          </span>
        </>
      ) : (
        <span
          aria-hidden
          className={cn(
            "box-border flex items-center justify-center rounded-xs border-2 border-solid text-(color:--c-fg) transition-colors peer-disabled:border-disabled [&>svg]:opacity-0 peer-checked:[&>svg]:opacity-100",
            small ? "size-4" : "size-[18px]",
            indeterminate
              ? "border-(--c) bg-(--c) peer-disabled:bg-disabled [&>svg]:opacity-100"
              : "border-fg-alpha-60 peer-checked:border-(--c) peer-checked:bg-(--c) peer-checked:peer-disabled:border-transparent peer-checked:peer-disabled:bg-disabled"
          )}
        >
          {indeterminate ? (
            <Minus size={small ? 12 : 14} strokeWidth={4} />
          ) : (
            <Check size={small ? 12 : 14} strokeWidth={4} />
          )}
        </span>
      )}
    </span>
  );
}

/* ── Switch ─────────────────────────────────────────────────────────────── */

export interface SwitchProps extends NativeInputProps {
  checked?: boolean;
  onChange?: (event: React.ChangeEvent<HTMLInputElement>, checked: boolean) => void;
  size?: "small" | "medium";
  color?: ControlColor;
  edge?: "start" | "end" | false;
  inputRef?: React.Ref<HTMLInputElement>;
  className?: string;
  style?: React.CSSProperties;
  ref?: React.Ref<HTMLSpanElement>;
}

export function Switch({
  checked,
  onChange,
  size = "medium",
  color = "primary",
  edge = false,
  inputRef,
  className,
  style,
  ref,
  ...rest
}: SwitchProps) {
  const small = size === "small";
  return (
    <span
      ref={ref}
      style={style}
      className={cn(
        "relative box-border inline-flex shrink-0 align-middle [-webkit-tap-highlight-color:transparent]",
        colorVars[color],
        small ? "h-6 w-10 p-[7px]" : "h-[38px] w-[58px] p-3",
        edge === "start" && (small ? "-ml-[3px]" : "-ml-2"),
        edge === "end" && (small ? "-mr-[3px]" : "-mr-2"),
        className
      )}
    >
      <input
        ref={inputRef}
        type="checkbox"
        role="switch"
        checked={checked}
        onChange={onChange ? (event) => onChange(event, event.target.checked) : undefined}
        className={HIDDEN_INPUT}
        {...rest}
      />
      <span
        aria-hidden
        className="block size-full rounded-[7px] bg-black opacity-38 transition-[background-color,opacity] duration-150 peer-checked:bg-(--c) peer-checked:opacity-50 peer-disabled:opacity-12 dark:bg-white dark:opacity-30 dark:peer-checked:opacity-50 dark:peer-disabled:opacity-20"
      />
      <span
        aria-hidden
        className={cn(
          "absolute left-0 top-0 flex rounded-full transition-[translate,background-color] duration-150 peer-hover:peer-enabled:bg-hover peer-focus-visible:bg-(--c)/12 peer-checked:[&>span]:bg-(--c) peer-disabled:[&>span]:bg-[#f5f5f5] peer-checked:peer-disabled:[&>span]:bg-[color-mix(in_srgb,var(--c)_45%,var(--paper))] dark:peer-disabled:[&>span]:bg-[#757575] dark:[&>span]:bg-[#e0e0e0]",
          small ? "p-1 peer-checked:translate-x-4" : "p-[9px] peer-checked:translate-x-5"
        )}
      >
        <span
          className={cn(
            "block rounded-full bg-white shadow-e1 transition-colors duration-150",
            small ? "size-4" : "size-5"
          )}
        />
      </span>
    </span>
  );
}

/* ── RadioGroup / Radio ─────────────────────────────────────────────────── */

interface RadioGroupContextValue {
  name?: string;
  value?: string;
  onChange?: (event: React.ChangeEvent<HTMLInputElement>, value: string) => void;
}

const RadioGroupContext = React.createContext<RadioGroupContextValue | null>(null);

export interface RadioGroupProps
  extends Omit<React.HTMLAttributes<HTMLDivElement>, "onChange" | "defaultValue"> {
  value?: string | number | null;
  onChange?: (event: React.ChangeEvent<HTMLInputElement>, value: string) => void;
  /** Lay the options out in a row. */
  row?: boolean;
  name?: string;
  ref?: React.Ref<HTMLDivElement>;
}

export function RadioGroup({
  value,
  onChange,
  row = false,
  name: nameProp,
  className,
  ref,
  ...rest
}: RadioGroupProps) {
  const generated = React.useId();
  const name = nameProp ?? generated;
  const stringValue = value === null || value === undefined ? undefined : String(value);
  const context = React.useMemo<RadioGroupContextValue>(
    () => ({ name, value: stringValue, onChange }),
    [name, stringValue, onChange]
  );
  return (
    <RadioGroupContext.Provider value={context}>
      <div
        ref={ref}
        role="radiogroup"
        className={cn("flex flex-wrap", row ? "flex-row" : "flex-col", className)}
        {...rest}
      />
    </RadioGroupContext.Provider>
  );
}

export interface RadioProps extends NativeInputProps {
  value?: string | number;
  checked?: boolean;
  onChange?: (event: React.ChangeEvent<HTMLInputElement>, checked: boolean) => void;
  size?: "small" | "medium";
  color?: ControlColor;
  inputRef?: React.Ref<HTMLInputElement>;
  className?: string;
  style?: React.CSSProperties;
  ref?: React.Ref<HTMLSpanElement>;
}

export function Radio({
  value,
  checked: checkedProp,
  onChange,
  size = "medium",
  color = "primary",
  name: nameProp,
  inputRef,
  className,
  style,
  ref,
  ...rest
}: RadioProps) {
  const group = React.useContext(RadioGroupContext);
  const stringValue = value === undefined ? undefined : String(value);
  const checked = group ? group.value !== undefined && group.value === stringValue : checkedProp;
  const small = size === "small";

  const handleChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    onChange?.(event, event.target.checked);
    group?.onChange?.(event, event.target.value);
  };

  return (
    <span
      ref={ref}
      style={style}
      className={cn(HIT_AREA, colorVars[color], "p-[11px]", className)}
    >
      <input
        ref={inputRef}
        type="radio"
        name={nameProp ?? group?.name}
        value={stringValue}
        checked={checked}
        onChange={handleChange}
        className={HIDDEN_INPUT}
        {...rest}
      />
      <span
        aria-hidden
        className={cn(
          "box-border flex items-center justify-center rounded-full border-2 border-solid border-fg-alpha-60 transition-colors peer-checked:border-(--c) peer-disabled:border-disabled peer-checked:[&>span]:scale-100 peer-disabled:[&>span]:bg-disabled",
          small ? "size-4" : "size-5"
        )}
      >
        <span
          className={cn(
            "block scale-0 rounded-full bg-(--c) transition-transform duration-150",
            small ? "size-2" : "size-2.5"
          )}
        />
      </span>
    </span>
  );
}

/* ── Slider ─────────────────────────────────────────────────────────────── */

export interface SliderMark {
  value: number;
  label?: React.ReactNode;
}

export interface SliderProps
  extends Omit<React.HTMLAttributes<HTMLDivElement>, "onChange" | "defaultValue" | "color"> {
  value?: number | number[];
  defaultValue?: number | number[];
  onChange?: (event: Event, value: number | number[]) => void;
  onChangeCommitted?: (event: Event, value: number | number[]) => void;
  min?: number;
  max?: number;
  step?: number;
  /** `true` = a tick per step; or explicit ticks with optional labels. */
  marks?: boolean | SliderMark[];
  /** `"auto"` shows the value bubble on hover, focus and drag. Default `"off"`. */
  valueLabelDisplay?: "auto" | "on" | "off";
  valueLabelFormat?: (value: number, index: number) => React.ReactNode;
  disabled?: boolean;
  size?: "small" | "medium";
  color?: PaletteColor;
  name?: string;
  "aria-label"?: string;
  ref?: React.Ref<HTMLDivElement>;
}

const MAX_AUTO_MARKS = 200;

export function Slider({
  value,
  defaultValue,
  onChange,
  onChangeCommitted,
  min = 0,
  max = 100,
  step = 1,
  marks = false,
  valueLabelDisplay = "off",
  valueLabelFormat,
  disabled = false,
  size = "medium",
  color = "primary",
  name,
  className,
  ref,
  "aria-label": ariaLabel,
  ...rest
}: SliderProps) {
  const small = size === "small";
  const span = max - min || 1;

  const markList = React.useMemo<SliderMark[]>(() => {
    if (Array.isArray(marks)) return marks;
    if (!marks || step <= 0) return [];
    const count = Math.floor((max - min) / step);
    if (count > MAX_AUTO_MARKS) return [];
    return Array.from({ length: count + 1 }, (_unused, index) => ({ value: min + index * step }));
  }, [marks, min, max, step]);
  const hasMarkLabels = markList.some((mark) => mark.label !== undefined && mark.label !== null);

  const handleChange = React.useCallback(
    (next: number | number[], details: { event: Event }) => onChange?.(details.event, next),
    [onChange]
  );
  const handleCommit = React.useCallback(
    (next: number | number[], details: { event: Event }) =>
      onChangeCommitted?.(details.event, next),
    [onChangeCommitted]
  );

  const current = value ?? defaultValue ?? min;
  const thumbValues = Array.isArray(current) ? current : [current];

  return (
    <BaseSlider.Root
      ref={ref}
      value={value}
      defaultValue={defaultValue}
      onValueChange={onChange ? handleChange : undefined}
      onValueCommitted={onChangeCommitted ? handleCommit : undefined}
      min={min}
      max={max}
      step={step}
      disabled={disabled}
      name={name}
      className={cn(
        "relative box-border inline-block w-full align-middle",
        colorVars[color],
        hasMarkLabels && "mb-5",
        disabled && "[--c:var(--disabled)]",
        className
      )}
      {...rest}
    >
      <BaseSlider.Control
        className={cn(
          "flex w-full cursor-pointer touch-none select-none items-center data-[disabled]:cursor-default",
          small ? "py-[11px]" : "py-[13px]"
        )}
      >
        <BaseSlider.Track
          className={cn(
            "relative w-full rounded-full bg-(--c)/38",
            small ? "h-0.5" : "h-1"
          )}
        >
          <BaseSlider.Indicator className="rounded-full bg-(--c)" />
          {markList.map((mark) => {
            const left = `${((mark.value - min) / span) * 100}%`;
            return (
              <React.Fragment key={mark.value}>
                <span
                  aria-hidden
                  className="pointer-events-none absolute top-1/2 size-0.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-paper opacity-80"
                  style={{ left }}
                />
                {mark.label !== undefined && mark.label !== null ? (
                  <span
                    aria-hidden
                    className="pointer-events-none absolute top-[22px] -translate-x-1/2 whitespace-nowrap text-body2 text-muted"
                    style={{ left }}
                  >
                    {mark.label}
                  </span>
                ) : null}
              </React.Fragment>
            );
          })}
          {thumbValues.map((thumbValue, index) => (
            <BaseSlider.Thumb
              key={index}
              index={index}
              aria-label={ariaLabel}
              className={cn(
                "group/thumb rounded-full bg-(--c) shadow-e2 outline-none transition-shadow duration-150 hover:shadow-[0_0_0_8px_color-mix(in_srgb,var(--c)_16%,transparent)] has-[:focus-visible]:shadow-[0_0_0_8px_color-mix(in_srgb,var(--c)_16%,transparent)] data-[dragging]:shadow-[0_0_0_14px_color-mix(in_srgb,var(--c)_16%,transparent)] data-[disabled]:shadow-none",
                small ? "size-3" : "size-5"
              )}
            >
              {valueLabelDisplay !== "off" ? (
                <span
                  aria-hidden
                  className={cn(
                    "pointer-events-none absolute bottom-full left-1/2 mb-2.5 origin-bottom -translate-x-1/2 whitespace-nowrap rounded-xs bg-[#757575] px-2 py-0.5 text-xs font-medium leading-normal text-white transition-transform duration-150",
                    valueLabelDisplay === "on"
                      ? "scale-100"
                      : "scale-0 group-hover/thumb:scale-100 group-has-[:focus-visible]/thumb:scale-100 group-data-[dragging]/thumb:scale-100"
                  )}
                >
                  {valueLabelFormat ? valueLabelFormat(thumbValue, index) : thumbValue}
                </span>
              ) : null}
            </BaseSlider.Thumb>
          ))}
        </BaseSlider.Track>
      </BaseSlider.Control>
    </BaseSlider.Root>
  );
}

/* ── ToggleButtonGroup / ToggleButton ───────────────────────────────────── */

type ToggleSize = "small" | "medium" | "large";
type ToggleColor = "standard" | PaletteColor;

interface ToggleGroupContextValue {
  value: unknown;
  exclusive: boolean;
  onChange?: (event: React.MouseEvent<HTMLElement>, value: never) => void;
  size: ToggleSize;
  color: ToggleColor;
  disabled: boolean;
  fullWidth: boolean;
}

const ToggleGroupContext = React.createContext<ToggleGroupContextValue | null>(null);

export interface ToggleButtonGroupProps<T = unknown>
  extends Omit<React.HTMLAttributes<HTMLDivElement>, "onChange" | "defaultValue" | "color"> {
  /** With `exclusive`: one value or null. Otherwise an array. */
  value?: T | T[] | null;
  /** Only one button may be on; clicking the active one turns it off (null). */
  exclusive?: boolean;
  /**
   * `value` is the new single value (or null) with `exclusive`, the new array
   * otherwise. Typed loosely, as in MUI.
   */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  onChange?: (event: React.MouseEvent<HTMLElement>, value: any) => void;
  size?: ToggleSize;
  fullWidth?: boolean;
  color?: ToggleColor;
  disabled?: boolean;
  orientation?: "horizontal" | "vertical";
  ref?: React.Ref<HTMLDivElement>;
}

export function ToggleButtonGroup<T = unknown>({
  value,
  exclusive = false,
  onChange,
  size = "medium",
  fullWidth = false,
  color = "standard",
  disabled = false,
  orientation = "horizontal",
  className,
  ref,
  ...rest
}: ToggleButtonGroupProps<T>) {
  const context = React.useMemo<ToggleGroupContextValue>(
    () => ({ value, exclusive, onChange, size, color, disabled, fullWidth }),
    [value, exclusive, onChange, size, color, disabled, fullWidth]
  );
  const vertical = orientation === "vertical";
  return (
    <ToggleGroupContext.Provider value={context}>
      <div
        ref={ref}
        role="group"
        className={cn(
          "rounded",
          fullWidth ? "flex w-full" : "inline-flex",
          vertical
            ? "flex-col [&>*:not(:first-child)]:-mt-px [&>*:not(:first-child)]:rounded-t-none [&>*:not(:first-child)]:border-t-transparent [&>*:not(:last-child)]:rounded-b-none"
            : "[&>*:not(:first-child)]:-ml-px [&>*:not(:first-child)]:rounded-l-none [&>*:not(:first-child)]:border-l-transparent [&>*:not(:last-child)]:rounded-r-none",
          className
        )}
        {...rest}
      />
    </ToggleGroupContext.Provider>
  );
}

export interface ToggleButtonProps
  extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "value" | "onChange" | "color"> {
  value: unknown;
  /** Standalone use (outside a group): whether it is on. */
  selected?: boolean;
  /** Fired on click, with this button's `value`. */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  onChange?: (event: React.MouseEvent<HTMLElement>, value: any) => void;
  size?: ToggleSize;
  color?: ToggleColor;
  fullWidth?: boolean;
  ref?: React.Ref<HTMLButtonElement>;
}

const TOGGLE_SIZE: Record<ToggleSize, string> = {
  small: "p-[7px] text-[0.8125rem] leading-[1.75]",
  medium: "p-[11px] text-[0.875rem] leading-[1.75]",
  large: "p-[15px] text-[0.9375rem] leading-[1.75]",
};

export function ToggleButton({
  value,
  selected: selectedProp,
  onChange,
  onClick,
  size: sizeProp,
  color: colorProp,
  fullWidth: fullWidthProp,
  disabled: disabledProp,
  className,
  type,
  ref,
  ...rest
}: ToggleButtonProps) {
  const group = React.useContext(ToggleGroupContext);
  const size = sizeProp ?? group?.size ?? "medium";
  const color = colorProp ?? group?.color ?? "standard";
  const fullWidth = fullWidthProp ?? group?.fullWidth ?? false;
  const disabled = disabledProp ?? group?.disabled ?? false;

  const groupValue = group?.value;
  const selected =
    selectedProp ??
    (group
      ? group.exclusive
        ? groupValue === value
        : Array.isArray(groupValue) && groupValue.includes(value)
      : false);

  const handleClick = (event: React.MouseEvent<HTMLButtonElement>) => {
    onClick?.(event);
    if (event.defaultPrevented) return;
    onChange?.(event, value);
    if (!group?.onChange) return;
    const emit = group.onChange as (event: React.MouseEvent<HTMLElement>, next: unknown) => void;
    if (group.exclusive) {
      emit(event, groupValue === value ? null : value);
    } else {
      const list: unknown[] = Array.isArray(groupValue) ? groupValue : [];
      emit(
        event,
        list.includes(value) ? list.filter((entry) => entry !== value) : [...list, value]
      );
    }
  };

  const standard = color === "standard";

  return (
    <button
      ref={ref}
      type={type ?? "button"}
      disabled={disabled}
      aria-pressed={selected}
      data-selected={selected ? "" : undefined}
      onClick={handleClick}
      className={cn(
        "relative box-border inline-flex cursor-pointer select-none items-center justify-center rounded border border-solid border-fg-alpha-12 bg-transparent align-middle font-sans font-medium uppercase tracking-[0.02857em] outline-none transition-colors duration-150 [-webkit-tap-highlight-color:transparent] focus-visible:z-1 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary disabled:pointer-events-none disabled:cursor-default disabled:text-disabled",
        TOGGLE_SIZE[size],
        fullWidth && "w-full flex-1",
        !standard && colorVars[color],
        selected
          ? standard
            ? "bg-fg-alpha-8 text-fg hover:bg-fg-alpha-12 dark:bg-fg-alpha-16 dark:hover:bg-fg-alpha-24"
            : "bg-(--c)/8 text-(color:--c) hover:bg-(--c)/12 dark:bg-(--c)/16 dark:hover:bg-(--c)/24"
          : "fg-alpha-54 hover:bg-hover dark:text-fg",
        className
      )}
      {...rest}
    />
  );
}

/* ── Tabs / Tab ─────────────────────────────────────────────────────────── */

interface TabsContextValue {
  value: unknown;
  onChange?: (event: React.SyntheticEvent, value: never) => void;
  fullWidth: boolean;
}

const TabsContext = React.createContext<TabsContextValue | null>(null);

export interface TabsProps
  extends Omit<React.HTMLAttributes<HTMLDivElement>, "onChange"> {
  value: unknown;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  onChange?: (event: React.SyntheticEvent, value: any) => void;
  /** `"scrollable"` scrolls sideways when the tabs overflow. */
  variant?: "standard" | "scrollable" | "fullWidth";
  centered?: boolean;
  ref?: React.Ref<HTMLDivElement>;
}

export function Tabs({
  value,
  onChange,
  variant = "standard",
  centered = false,
  className,
  children,
  ref,
  ...rest
}: TabsProps) {
  const context = React.useMemo<TabsContextValue>(
    () => ({ value, onChange, fullWidth: variant === "fullWidth" }),
    [value, onChange, variant]
  );

  // Like MUI, a Tab without a `value` is identified by its position.
  let index = 0;
  const tabs = React.Children.map(children, (child) => {
    if (!React.isValidElement(child)) return child;
    const position = index++;
    const props = child.props as { value?: unknown };
    return props.value === undefined
      ? React.cloneElement(child as React.ReactElement<{ value?: unknown }>, { value: position })
      : child;
  });

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    const buttons = Array.from(
      event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]:not(:disabled)')
    );
    const at = buttons.indexOf(document.activeElement as HTMLButtonElement);
    if (at < 0) return;
    event.preventDefault();
    const next = (at + (event.key === "ArrowRight" ? 1 : -1) + buttons.length) % buttons.length;
    buttons[next].focus();
  };

  return (
    <TabsContext.Provider value={context}>
      <div
        ref={ref}
        role="tablist"
        onKeyDown={handleKeyDown}
        className={cn(
          "flex min-h-12",
          variant === "scrollable" && "overflow-x-auto [scrollbar-width:none]",
          centered && "justify-center",
          className
        )}
        {...rest}
      >
        {tabs}
      </div>
    </TabsContext.Provider>
  );
}

export interface TabProps
  extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "value"> {
  value?: unknown;
  label?: React.ReactNode;
  icon?: React.ReactNode;
  iconPosition?: "top" | "start" | "end" | "bottom";
  ref?: React.Ref<HTMLButtonElement>;
}

const TAB_ICON = {
  top: "flex-col [&>svg]:mb-1.5",
  bottom: "flex-col-reverse [&>svg]:mt-1.5",
  start: "flex-row [&>svg]:mr-2",
  end: "flex-row-reverse [&>svg]:ml-2",
} as const;

export function Tab({
  value,
  label,
  icon,
  iconPosition = "top",
  onClick,
  className,
  children,
  type,
  ref,
  ...rest
}: TabProps) {
  const tabs = React.useContext(TabsContext);
  const selected = tabs ? tabs.value === value : false;

  const handleClick = (event: React.MouseEvent<HTMLButtonElement>) => {
    onClick?.(event);
    if (!selected && tabs?.onChange) {
      (tabs.onChange as (event: React.SyntheticEvent, next: unknown) => void)(event, value);
    }
  };

  return (
    <button
      ref={ref}
      type={type ?? "button"}
      role="tab"
      aria-selected={selected}
      tabIndex={selected ? 0 : -1}
      onClick={handleClick}
      className={cn(
        "relative box-border inline-flex min-h-12 min-w-[90px] max-w-[360px] shrink-0 cursor-pointer select-none items-center justify-center overflow-hidden whitespace-normal border-0 bg-transparent px-4 py-3 text-center font-sans text-button uppercase leading-tight outline-none transition-colors duration-150 [-webkit-tap-highlight-color:transparent] after:absolute after:inset-x-0 after:bottom-0 after:h-0.5 after:bg-primary after:opacity-0 after:transition-opacity after:content-[''] focus-visible:bg-hover disabled:pointer-events-none disabled:cursor-default disabled:text-disabled",
        selected ? "text-primary after:opacity-100" : "text-muted hover:text-fg",
        icon && label ? cn("min-h-[72px] py-[9px]", TAB_ICON[iconPosition]) : null,
        tabs?.fullWidth && "max-w-none flex-1 basis-0",
        className
      )}
      {...rest}
    >
      {icon}
      {label}
      {children}
    </button>
  );
}
