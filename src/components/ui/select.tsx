import * as React from "react";
import { Select as BaseSelect } from "@base-ui/react/select";
import { ChevronDown } from "lucide-react";
import { cn } from "./cn";
import {
  FieldShell,
  FormControlContext,
  fieldInputClass,
  type FieldSize,
  type FieldVariant,
} from "./field-shell";
import { MenuKindContext, POPUP_LIST, POPUP_SURFACE } from "./menu";

export type SelectValue = string | number;

/** MUI's event shape, so `event.target.value` call sites stay as they are. */
export interface SelectChangeEvent<T = SelectValue> {
  target: { value: T; name?: string };
}

export interface SelectProps<T extends SelectValue = string> {
  /** The selected value. `""` means nothing selected. */
  value: T | "" | null | undefined;
  onChange?: (event: SelectChangeEvent<T>) => void;
  /** Floating label, drawn by the Select itself (no separate InputLabel). */
  label?: React.ReactNode;
  size?: FieldSize;
  variant?: FieldVariant;
  fullWidth?: boolean;
  disabled?: boolean;
  error?: boolean;
  required?: boolean;
  helperText?: React.ReactNode;
  /** Show the option whose value is `""` instead of an empty box. */
  displayEmpty?: boolean;
  /** Custom content for the closed box. */
  renderValue?: (value: T) => React.ReactNode;
  /** Shown, muted, while nothing is selected. */
  placeholder?: React.ReactNode;
  defaultOpen?: boolean;
  open?: boolean;
  onOpen?: () => void;
  onClose?: () => void;
  autoFocus?: boolean;
  /** Standard variant: no underline. */
  disableUnderline?: boolean;
  startAdornment?: React.ReactNode;
  id?: string;
  name?: string;
  /** Accepted and ignored: the label is wired up internally. */
  labelId?: string;
  /** Classes for the outermost element. */
  className?: string;
  /** Classes for the clickable box. */
  inputClassName?: string;
  /** Classes for the dropdown surface. */
  popupClassName?: string;
  style?: React.CSSProperties;
  /** `MenuItem`s (with `value`) and `ListSubheader`s. */
  children?: React.ReactNode;
  /** The trigger button: `ref.current.focus()` focuses the select. */
  ref?: React.Ref<HTMLButtonElement>;
  "aria-label"?: string;
}

type OptionElement = React.ReactElement<{
  value?: unknown;
  children?: React.ReactNode;
}>;

/** value → what to show in the closed box, read off the MenuItem children. */
function collectLabels(children: React.ReactNode, into: Map<string, React.ReactNode>) {
  React.Children.forEach(children, (child) => {
    if (!React.isValidElement(child)) return;
    const element = child as OptionElement;
    if (element.type === React.Fragment) {
      collectLabels(element.props.children, into);
    } else if (element.props.value !== undefined) {
      into.set(String(element.props.value), element.props.children);
    }
  });
}

// MUI compares option values as strings, so `value="5"` selects `value={5}`.
function looseEqual(a: unknown, b: unknown): boolean {
  return a === b || String(a) === String(b);
}

export function Select<T extends SelectValue = string>({
  value,
  onChange,
  label,
  size: sizeProp,
  variant = "outlined",
  fullWidth: fullWidthProp,
  disabled: disabledProp,
  error: errorProp,
  required: requiredProp,
  helperText,
  displayEmpty = false,
  renderValue,
  placeholder,
  defaultOpen,
  open,
  onOpen,
  onClose,
  autoFocus,
  disableUnderline,
  startAdornment,
  id: idProp,
  name,
  className,
  inputClassName,
  popupClassName,
  style,
  children,
  ref,
  "aria-label": ariaLabel,
}: SelectProps<T>) {
  const form = React.useContext(FormControlContext);
  const size = sizeProp ?? form?.size ?? "medium";
  const fullWidth = fullWidthProp ?? form?.fullWidth ?? false;
  const disabled = disabledProp ?? form?.disabled ?? false;
  const error = errorProp ?? form?.error ?? false;
  const required = requiredProp ?? form?.required ?? false;

  const reactId = React.useId();
  const id = idProp ?? reactId;
  const labelId = `${id}-label`;

  const empty = value === "" || value === null || value === undefined;

  let display: React.ReactNode = null;
  if (!empty || displayEmpty) {
    if (renderValue) {
      display = renderValue(value as T);
    } else {
      const labels = new Map<string, React.ReactNode>();
      collectLabels(children, labels);
      display = labels.get(String(value ?? "")) ?? (empty ? null : String(value));
    }
  }
  const hasDisplay = display !== null && display !== undefined && display !== false && display !== "";
  const showPlaceholder = !hasDisplay && placeholder !== undefined;

  const handleValueChange = React.useCallback(
    (next: unknown) => {
      onChange?.({ target: { value: next as T, name } });
    },
    [onChange, name]
  );

  const handleOpenChange = React.useCallback(
    (nextOpen: boolean) => {
      if (nextOpen) onOpen?.();
      else onClose?.();
    },
    [onOpen, onClose]
  );

  const outlined = variant !== "standard";
  const hasStart = startAdornment !== undefined && startAdornment !== null && startAdornment !== false;

  return (
    <BaseSelect.Root
      value={empty ? (displayEmpty ? "" : null) : value}
      onValueChange={handleValueChange}
      isItemEqualToValue={looseEqual}
      open={open}
      defaultOpen={defaultOpen}
      onOpenChange={handleOpenChange}
      disabled={disabled}
      required={required}
      name={name}
    >
      <FieldShell
        label={label}
        size={size}
        variant={variant}
        fullWidth={fullWidth}
        disabled={disabled}
        error={error}
        required={required}
        helperText={helperText}
        shrink={hasDisplay || showPlaceholder}
        startAdornment={startAdornment}
        disableUnderline={disableUnderline}
        labelId={labelId}
        className={cn(!fullWidth && "min-w-16", className)}
        style={style}
      >
        <BaseSelect.Trigger
          ref={ref}
          id={id}
          autoFocus={autoFocus}
          aria-label={ariaLabel}
          aria-labelledby={label && !ariaLabel ? labelId : undefined}
          aria-invalid={error || undefined}
          className={cn(
            fieldInputClass(variant, size, hasStart, false),
            "relative flex cursor-pointer select-none items-center text-left data-[disabled]:cursor-default",
            outlined ? "pr-8" : "pr-6",
            inputClassName
          )}
        >
          <span
            className={cn(
              "block min-w-0 flex-auto truncate",
              showPlaceholder && "fg-alpha-42 dark:fg-alpha-50"
            )}
          >
            {hasDisplay ? display : showPlaceholder ? placeholder : <>&#8203;</>}
          </span>
          <BaseSelect.Icon
            className={cn(
              "pointer-events-none absolute top-1/2 flex -translate-y-1/2 items-center transition-transform duration-150",
              outlined ? "right-[7px]" : "right-0",
              disabled ? "text-disabled" : "fg-alpha-54 dark:text-fg"
            )}
          >
            <ChevronDown size={22} />
          </BaseSelect.Icon>
        </BaseSelect.Trigger>
      </FieldShell>
      <BaseSelect.Portal>
        <BaseSelect.Positioner
          alignItemWithTrigger={false}
          side="bottom"
          align="start"
          sideOffset={2}
          className="z-[1400] outline-none"
        >
          <BaseSelect.Popup
            className={cn(POPUP_SURFACE, "min-w-(--anchor-width)", popupClassName)}
          >
            <BaseSelect.List className={cn(POPUP_LIST, "outline-none")}>
              <MenuKindContext.Provider value="select">{children}</MenuKindContext.Provider>
            </BaseSelect.List>
          </BaseSelect.Popup>
        </BaseSelect.Positioner>
      </BaseSelect.Portal>
    </BaseSelect.Root>
  );
}
