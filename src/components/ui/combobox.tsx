import * as React from "react";
import { Combobox as BaseCombobox } from "@base-ui/react/combobox";
import { ChevronDown, X } from "lucide-react";
import { cn } from "./cn";
import {
  FieldShell,
  FormControlContext,
  fieldInputClass,
  type FieldSize,
  type FieldVariant,
} from "./field-shell";
import { POPUP_LIST, POPUP_SURFACE } from "./menu";

/*
 * Combobox — the type-ahead picker that replaces MUI's Autocomplete.
 *
 * Filtering is Base UI's own (it keeps the full list visible while the input
 * still shows the current pick, and narrows as soon as the user types), fed
 * with a matcher built from `stringify` and capped at `limit` rendered options.
 * The cap is a deliberate rule of this app: the account list runs to thousands
 * and an unbounded popup janks, while a keystroke or two always narrows it.
 */

/* ── Filtering ──────────────────────────────────────────────────────────── */

export const DEFAULT_OPTION_LIMIT = 50;

export interface CreateFilterOptionsConfig<T> {
  /** Cap on returned options. */
  limit?: number;
  /** The text an option is matched against. Default: its label. */
  stringify?: (option: T) => string;
  /** Default `"any"` (substring); `"start"` = prefix. */
  matchFrom?: "any" | "start";
  /** Default true. */
  ignoreCase?: boolean;
  /** Default true. */
  ignoreAccents?: boolean;
  /** Trim the query first. Default false. */
  trim?: boolean;
}

export type FilterOptions<T> = (
  options: T[],
  inputValue: string | { inputValue: string }
) => T[];

interface TaggedFilter<T> extends FilterOptions<T> {
  /** Present on filters made by `createFilterOptions`. */
  config?: CreateFilterOptionsConfig<T>;
}

const DIACRITICS = /[̀-ͯ]/g;

function normalise(text: string, ignoreCase: boolean, ignoreAccents: boolean): string {
  let out = text;
  if (ignoreCase) out = out.toLowerCase();
  if (ignoreAccents) out = out.normalize("NFD").replace(DIACRITICS, "");
  return out;
}

/** Builds a matcher that normalises each distinct query only once. */
function createMatcher<T>(
  config: CreateFilterOptionsConfig<T>,
  fallbackLabel: (option: T) => string
): (option: T, query: string) => boolean {
  const ignoreCase = config.ignoreCase ?? true;
  const ignoreAccents = config.ignoreAccents ?? true;
  const toText = config.stringify ?? fallbackLabel;
  const fromStart = config.matchFrom === "start";
  let lastQuery: string | null = null;
  let needle = "";
  return (option, query) => {
    if (query !== lastQuery) {
      lastQuery = query;
      needle = normalise(config.trim ? query.trim() : query, ignoreCase, ignoreAccents);
    }
    if (!needle) return true;
    const haystack = normalise(toText(option), ignoreCase, ignoreAccents);
    return fromStart ? haystack.startsWith(needle) : haystack.includes(needle);
  };
}

/**
 * MUI-compatible. The result can be passed as `filterOptions` — the Combobox
 * recognises it and applies its `limit` / `stringify` through Base UI's own
 * filtering — or called directly as `(options, inputValue) => T[]`.
 */
export function createFilterOptions<T>(
  config: CreateFilterOptionsConfig<T> = {}
): FilterOptions<T> {
  const matcher = createMatcher<T>(config, String);
  const filter: TaggedFilter<T> = (options, input) => {
    const query = typeof input === "string" ? input : input.inputValue;
    const out: T[] = [];
    for (const option of options) {
      if (config.limit !== undefined && out.length >= config.limit) break;
      if (matcher(option, query)) out.push(option);
    }
    return out;
  };
  filter.config = config;
  return filter;
}

/* ── Props ──────────────────────────────────────────────────────────────── */

type FreeText<FreeSolo> = FreeSolo extends true ? string : never;

export type ComboboxValue<T, Multiple, FreeSolo> = Multiple extends true
  ? Array<T | FreeText<FreeSolo>>
  : T | FreeText<FreeSolo> | null;

export type ComboboxCloseReason = "escape" | "blur" | "select" | "toggle" | "other";
export type ComboboxInputChangeReason = "input" | "clear" | "reset";

export interface ComboboxProps<
  T,
  Multiple extends boolean | undefined = false,
  FreeSolo extends boolean | undefined = false,
> {
  options: readonly T[];
  /** `T | null`, or `T[]` with `multiple`. */
  value: ComboboxValue<T, Multiple, FreeSolo> | undefined;
  /** Called with the new value (no event argument). */
  onChange: (value: ComboboxValue<T, Multiple, FreeSolo>) => void;
  multiple?: Multiple;
  /** Text shown in the input for an option. Default `String(option)`. */
  getOptionLabel?: (option: T) => string;
  getOptionKey?: (option: T) => string | number;
  isOptionEqualToValue?: (option: T, value: T) => boolean;
  getOptionDisabled?: (option: T) => boolean;
  /** Section heading per option. Options are gathered under each heading. */
  groupBy?: (option: T) => string;
  /** Content of an option row. The row element itself is drawn for you. */
  renderOption?: (option: T, state: { selected: boolean }) => React.ReactNode;
  /** `multiple`: the text on a selected value's chip. Default: its label. */
  getTagLabel?: (option: T) => React.ReactNode;
  /**
   * Either the result of `createFilterOptions(…)` or any
   * `(options, inputValue) => T[]`.
   */
  filterOptions?: FilterOptions<T>;
  /** Cap on rendered options. Default 50. */
  limit?: number;
  /** What the default filter matches against. Default: the label. */
  stringify?: (option: T) => string;
  /** The typed text may itself be the value; committed with Enter. */
  freeSolo?: FreeSolo;
  inputValue?: string;
  onInputChange?: (value: string, reason: ComboboxInputChangeReason) => void;
  label?: React.ReactNode;
  placeholder?: string;
  size?: FieldSize;
  variant?: FieldVariant;
  error?: boolean;
  helperText?: React.ReactNode;
  required?: boolean;
  disabled?: boolean;
  /** Default true. */
  fullWidth?: boolean;
  autoFocus?: boolean;
  /** Open the list as soon as the input takes focus. */
  openOnFocus?: boolean;
  /** Highlight the first match, so Enter picks it. */
  autoHighlight?: boolean;
  /** Hide the clear ("x") button. */
  disableClearable?: boolean;
  /** Escape, with the list already closed, clears the value. Default false. */
  clearOnEscape?: boolean;
  /** Accepted for MUI compatibility. With `multiple` the list stays open. */
  disableCloseOnSelect?: boolean;
  /** Standard variant: no underline. */
  disableUnderline?: boolean;
  /** Shows `loadingText` while there are no options. */
  loading?: boolean;
  loadingText?: React.ReactNode;
  /** `null` hides the popup when nothing matches. */
  noOptionsText?: React.ReactNode;
  inputRef?: React.Ref<HTMLInputElement>;
  /** Minimum width of the dropdown, in pixels; it is never narrower than the field. */
  minPopupWidth?: number;
  onOpen?: () => void;
  /** `reason` tells an Escape / blur (cancel) apart from a pick. */
  onClose?: (reason: ComboboxCloseReason) => void;
  onKeyDown?: React.KeyboardEventHandler<HTMLInputElement>;
  onBlur?: React.FocusEventHandler<HTMLInputElement>;
  onFocus?: React.FocusEventHandler<HTMLInputElement>;
  id?: string;
  name?: string;
  /** Classes for the outermost element. */
  className?: string;
  /** Classes for the `<input>`. */
  inputClassName?: string;
  /** Classes for the dropdown surface. */
  popupClassName?: string;
  style?: React.CSSProperties;
  ref?: React.Ref<HTMLDivElement>;
  "aria-label"?: string;
}

/* ── Internals ──────────────────────────────────────────────────────────── */

interface OptionGroup<T> {
  value: string;
  items: T[];
}

const OPTION_CLASS =
  "relative box-border flex min-h-9 w-full cursor-pointer select-none items-center px-4 py-1.5 text-left font-sans text-body1 text-fg outline-none data-[disabled]:pointer-events-none data-[disabled]:cursor-default data-[disabled]:opacity-38 data-[highlighted]:bg-hover data-[selected]:bg-primary/8 data-[selected]:data-[highlighted]:bg-primary/12 dark:data-[selected]:bg-primary/16 dark:data-[selected]:data-[highlighted]:bg-primary/24";

const ICON_BUTTON =
  "inline-flex cursor-pointer items-center justify-center rounded-full border-0 bg-transparent p-0.5 outline-none transition-colors hover:bg-hover focus-visible:bg-selected disabled:pointer-events-none";

function mapCloseReason(reason: string): ComboboxCloseReason {
  switch (reason) {
    case "escape-key":
      return "escape";
    case "focus-out":
    case "outside-press":
      return "blur";
    case "item-press":
      return "select";
    case "trigger-press":
    case "input-press":
      return "toggle";
    default:
      return "other";
  }
}

function mapInputReason(reason: string): ComboboxInputChangeReason {
  if (reason === "input-change") return "input";
  if (reason === "input-clear" || reason === "clear-press") return "clear";
  return "reset";
}

/* ── Combobox ───────────────────────────────────────────────────────────── */

export function Combobox<
  T,
  Multiple extends boolean | undefined = false,
  FreeSolo extends boolean | undefined = false,
>({
  options,
  value,
  onChange,
  multiple,
  getOptionLabel,
  getOptionKey,
  isOptionEqualToValue,
  getOptionDisabled,
  groupBy,
  renderOption,
  getTagLabel,
  filterOptions,
  limit: limitProp,
  stringify,
  freeSolo,
  inputValue: inputValueProp,
  onInputChange,
  label,
  placeholder,
  size: sizeProp,
  variant = "outlined",
  error: errorProp,
  helperText,
  required: requiredProp,
  disabled: disabledProp,
  fullWidth = true,
  autoFocus,
  openOnFocus = false,
  autoHighlight = false,
  disableClearable = false,
  clearOnEscape = false,
  disableUnderline,
  loading = false,
  loadingText = "Loading…",
  noOptionsText = "No options",
  inputRef,
  minPopupWidth,
  onOpen,
  onClose,
  onKeyDown,
  onBlur,
  onFocus,
  id: idProp,
  name,
  className,
  inputClassName,
  popupClassName,
  style,
  ref,
  "aria-label": ariaLabel,
}: ComboboxProps<T, Multiple, FreeSolo>) {
  const form = React.useContext(FormControlContext);
  const size = sizeProp ?? form?.size ?? "medium";
  const disabled = disabledProp ?? form?.disabled ?? false;
  const error = errorProp ?? form?.error ?? false;
  const required = requiredProp ?? form?.required ?? false;

  const isMultiple = multiple === true;
  const isFreeSolo = freeSolo === true;
  const outlined = variant !== "standard";
  const small = size === "small";

  const reactId = React.useId();
  const id = idProp ?? reactId;
  const helperTextId = helperText ? `${id}-helper` : undefined;

  /* Labels. A free-solo value is a bare string, so every accessor tolerates one. */
  const labelOf = React.useCallback(
    (option: unknown): string => {
      if (option === null || option === undefined) return "";
      if (typeof option === "string" && (isFreeSolo || !getOptionLabel)) return option;
      return getOptionLabel ? getOptionLabel(option as T) : String(option);
    },
    [getOptionLabel, isFreeSolo]
  );
  const isEqual = React.useCallback(
    (a: unknown, b: unknown): boolean => {
      if (a === b) return true;
      if (!isOptionEqualToValue || a === null || b === null) return false;
      if (typeof a === "string" || typeof b === "string") {
        // Free-solo strings only ever equal themselves.
        if (isFreeSolo) return false;
      }
      return isOptionEqualToValue(a as T, b as T);
    },
    [isOptionEqualToValue, isFreeSolo]
  );

  /* Filtering: Base UI's, driven by a stable matcher that reads the latest accessors. */
  const tagged = filterOptions as TaggedFilter<T> | undefined;
  const filterConfig = tagged?.config;
  const customFilter = tagged && !filterConfig ? tagged : undefined;
  const limit = limitProp ?? filterConfig?.limit ?? DEFAULT_OPTION_LIMIT;

  const matcherRef = React.useRef<(option: T, query: string) => boolean>(() => true);
  matcherRef.current = createMatcher<T>(
    filterConfig
      ? stringify
        ? { ...filterConfig, stringify }
        : filterConfig
      : { stringify },
    labelOf
  );
  const filter = React.useCallback(
    (option: unknown, query: string) => matcherRef.current(option as T, query),
    []
  );

  /* Grouping. `groupBy` is usually an inline arrow, so only its presence is a dependency. */
  const groupByRef = React.useRef(groupBy);
  groupByRef.current = groupBy;
  const grouped = Boolean(groupBy);
  const toGroups = React.useCallback((list: readonly T[]): OptionGroup<T>[] => {
    const by = groupByRef.current;
    const groups = new Map<string, OptionGroup<T>>();
    for (const option of list) {
      const key = by ? by(option) ?? "" : "";
      let group = groups.get(key);
      if (!group) {
        group = { value: key, items: [] };
        groups.set(key, group);
      }
      group.items.push(option);
    }
    return Array.from(groups.values());
  }, []);
  const items = React.useMemo<readonly unknown[]>(
    () => (grouped ? toGroups(options) : options),
    [grouped, options, toGroups]
  );

  /* Input text. Single mode leaves it to Base UI, which mirrors the pick's label. */
  const [ownInput, setOwnInput] = React.useState("");
  const controlsInput = inputValueProp !== undefined || isMultiple;
  const inputValue = inputValueProp ?? ownInput;
  // Only tracked when a hand-written `filterOptions` needs to see the query.
  const [query, setQuery] = React.useState("");

  const handleInputValueChange = React.useCallback(
    (next: string, details: { reason: string }) => {
      if (inputValueProp === undefined) setOwnInput(next);
      if (customFilter) setQuery(next);
      onInputChange?.(next, mapInputReason(details.reason));
    },
    [inputValueProp, customFilter, onInputChange]
  );

  const filteredItems = React.useMemo<readonly unknown[] | undefined>(() => {
    if (!customFilter) return undefined;
    const out = customFilter(options as T[], query);
    const capped = limit >= 0 && out.length > limit ? out.slice(0, limit) : out;
    return grouped ? toGroups(capped) : capped;
  }, [customFilter, options, query, limit, grouped, toGroups]);

  /* Open state: owned here so focus can open it. */
  const [open, setOpen] = React.useState(() => Boolean(autoFocus && openOnFocus && !disabled));
  const handleOpenChange = React.useCallback(
    (nextOpen: boolean, details: { reason: string }) => {
      setOpen(nextOpen);
      if (nextOpen) onOpen?.();
      else onClose?.(mapCloseReason(details.reason));
    },
    [onOpen, onClose]
  );

  const handleFocus = (event: React.FocusEvent<HTMLInputElement>) => {
    onFocus?.(event);
    if (openOnFocus && !open && !disabled) {
      setOpen(true);
      onOpen?.();
    }
  };

  /* Values. */
  const values: readonly unknown[] = isMultiple
    ? Array.isArray(value)
      ? value
      : []
    : [];
  const single: unknown = isMultiple ? null : value ?? null;
  const hasValue = isMultiple ? values.length > 0 : single !== null && single !== "";

  const emit = onChange as (next: unknown) => void;
  const handleValueChange = React.useCallback(
    (next: unknown) => {
      emit(next);
    },
    [emit]
  );

  /* Free solo: Enter with nothing highlighted commits the typed text. */
  const highlightedRef = React.useRef<unknown>(undefined);
  const handleItemHighlighted = React.useCallback((item: unknown) => {
    highlightedRef.current = item;
  }, []);

  const handleKeyDown = (
    event: React.KeyboardEvent<HTMLInputElement> & { preventBaseUIHandler?: () => void }
  ) => {
    onKeyDown?.(event);
    if (event.key === "Escape" && !open && !clearOnEscape) {
      // Base UI clears the selection on Escape once the list is closed, and
      // swallows the key. MUI does neither: the value stays, and the Escape
      // carries on to whatever is around the field (a dialog, a grid cell).
      event.preventBaseUIHandler?.();
      return;
    }
    if (!isFreeSolo || event.key !== "Enter" || event.defaultPrevented) return;
    if (open && highlightedRef.current !== undefined) return;
    const text = event.currentTarget.value.trim();
    if (!text) return;
    event.preventDefault();
    if (isMultiple) {
      if (!values.some((existing) => existing === text)) emit([...values, text]);
      if (inputValueProp === undefined) setOwnInput("");
      onInputChange?.("", "reset");
    } else {
      emit(text);
      if (open) {
        setOpen(false);
        onClose?.("select");
      }
    }
  };

  /* Rendering. */
  const keyOf = (option: unknown): string | number => {
    if (getOptionKey && typeof option !== "string") return getOptionKey(option as T);
    if (typeof option === "string" || typeof option === "number") return option;
    return labelOf(option);
  };

  const renderItem = (option: T) => {
    const selected = isMultiple
      ? values.some((picked) => isEqual(option, picked))
      : single !== null && isEqual(option, single);
    return (
      <BaseCombobox.Item
        key={keyOf(option)}
        value={option}
        disabled={getOptionDisabled ? getOptionDisabled(option) : undefined}
        className={OPTION_CLASS}
      >
        {renderOption ? renderOption(option, { selected }) : labelOf(option)}
      </BaseCombobox.Item>
    );
  };

  const renderGroup = (group: OptionGroup<T>) => (
    <BaseCombobox.Group key={group.value} items={group.items} className="block">
      {group.value ? (
        <BaseCombobox.GroupLabel className="box-border block select-none px-4 font-sans text-body2 font-medium leading-[48px] text-muted">
          {group.value}
        </BaseCombobox.GroupLabel>
      ) : null}
      <BaseCombobox.Collection>{renderItem}</BaseCombobox.Collection>
    </BaseCombobox.Group>
  );

  const showClear = !disableClearable && !disabled;
  const showChevron = !isFreeSolo;
  const buttonCount = (showClear ? 1 : 0) + (showChevron ? 1 : 0);

  const input = (
    <BaseCombobox.Input
      data-field-input=""
      ref={inputRef}
      id={id}
      name={name}
      placeholder={placeholder && !(isMultiple && hasValue) ? placeholder : " "}
      autoFocus={autoFocus}
      aria-label={ariaLabel}
      aria-invalid={error || undefined}
      aria-describedby={helperTextId}
      onFocus={handleFocus}
      onBlur={onBlur}
      onKeyDown={handleKeyDown}
      className={cn(
        isMultiple
          ? cn(
              "m-0 box-border block w-0 min-w-[30px] flex-1 border-0 bg-transparent font-[inherit] text-[length:inherit] leading-[inherit] tracking-[inherit] text-inherit outline-none placeholder:fg-alpha-42 placeholder:opacity-100 dark:placeholder:fg-alpha-50",
              outlined ? (small ? "h-7 px-1" : "h-[38px] px-1") : "h-8 px-0"
            )
          : fieldInputClass(variant, size, false, true),
        inputClassName
      )}
    />
  );

  const buttons =
    buttonCount > 0 ? (
      <div
        className={cn(
          "absolute top-1/2 flex -translate-y-1/2 items-center",
          outlined ? "right-[9px]" : "right-0",
          disabled ? "text-disabled" : "fg-alpha-54 dark:text-fg"
        )}
      >
        {showClear ? (
          <BaseCombobox.Clear
            aria-label="Clear"
            title="Clear"
            className={cn(
              ICON_BUTTON,
              "invisible mr-px p-1 text-inherit group-focus-within/field:visible group-hover/field:visible"
            )}
          >
            <X size={18} />
          </BaseCombobox.Clear>
        ) : null}
        {showChevron ? (
          <BaseCombobox.Trigger
            aria-label="Open"
            tabIndex={-1}
            className={cn(
              ICON_BUTTON,
              "text-inherit transition-transform duration-150 data-[popup-open]:rotate-180"
            )}
          >
            <ChevronDown size={22} />
          </BaseCombobox.Trigger>
        ) : null}
      </div>
    ) : null;

  // Room for the buttons, which sit on top of the box's right edge.
  const reserve =
    buttonCount === 2
      ? outlined
        ? "pr-[65px]"
        : "pr-14"
      : buttonCount === 1
        ? outlined
          ? "pr-[39px]"
          : "pr-[30px]"
        : outlined && !isMultiple
          ? "pr-3.5"
          : null;

  const popupStyle = React.useMemo<React.CSSProperties | undefined>(
    () => (minPopupWidth !== undefined ? { minWidth: minPopupWidth } : undefined),
    [minPopupWidth]
  );

  const emptyContent = loading ? loadingText : noOptionsText;
  const hideWhenEmpty = emptyContent === null || emptyContent === undefined || isFreeSolo;

  const chipHeight = small ? "h-6" : "h-8";

  return (
    <BaseCombobox.Root<unknown, boolean, unknown>
      items={items}
      filteredItems={filteredItems}
      filter={filter}
      limit={limit}
      multiple={isMultiple}
      value={isMultiple ? values : single}
      onValueChange={handleValueChange}
      inputValue={controlsInput ? inputValue : undefined}
      onInputValueChange={handleInputValueChange}
      open={open}
      onOpenChange={handleOpenChange}
      onItemHighlighted={handleItemHighlighted}
      autoHighlight={autoHighlight}
      isItemEqualToValue={isEqual}
      itemToStringLabel={labelOf}
      disabled={disabled}
      required={required}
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
        shrink={Boolean(placeholder) || (isMultiple && hasValue)}
        disableUnderline={disableUnderline}
        autoHeight={isMultiple}
        htmlFor={id}
        helperTextId={helperTextId}
        boxAs={BaseCombobox.InputGroup}
        className={className}
        boxClassName={cn(
          reserve,
          isMultiple &&
            (outlined
              ? small
                ? "flex-wrap gap-[3px] py-1.5 pl-[9px]"
                : "flex-wrap gap-[3px] py-[9px] pl-[9px]"
              : "flex-wrap gap-[3px] pb-px")
        )}
        style={style}
        rootRef={ref}
      >
        {isMultiple ? (
          <BaseCombobox.Chips className="contents">
            {values.map((picked) => {
              const text = labelOf(picked);
              return (
                <BaseCombobox.Chip
                  key={keyOf(picked)}
                  aria-label={text}
                  className={cn(
                    "box-border inline-flex max-w-full cursor-default select-none items-center rounded-2xl bg-fg-alpha-8 font-sans text-[0.8125rem] leading-normal text-fg outline-none focus-within:bg-fg-alpha-20 data-[highlighted]:bg-fg-alpha-20",
                    chipHeight
                  )}
                >
                  <span className={cn("truncate", small ? "px-2" : "px-3")}>
                    {getTagLabel && typeof picked !== "string"
                      ? getTagLabel(picked as T)
                      : text}
                  </span>
                  {disabled ? null : (
                    <BaseCombobox.ChipRemove
                      aria-label={`Remove ${text}`}
                      className={cn(
                        "flex shrink-0 cursor-pointer items-center justify-center rounded-full border-0 bg-fg-alpha-26 p-0 text-paper outline-none transition-colors hover:bg-fg-alpha-40",
                        small ? "-ml-1 mr-1 size-4" : "-ml-1.5 mr-[5px] size-[22px]"
                      )}
                    >
                      <X size={small ? 12 : 14} strokeWidth={3} />
                    </BaseCombobox.ChipRemove>
                  )}
                </BaseCombobox.Chip>
              );
            })}
            {input}
          </BaseCombobox.Chips>
        ) : (
          input
        )}
        {buttons}
      </FieldShell>

      <BaseCombobox.Portal>
        <BaseCombobox.Positioner
          side="bottom"
          align="start"
          sideOffset={2}
          className="z-[1400] outline-none"
        >
          <BaseCombobox.Popup
            style={popupStyle}
            className={cn(
              POPUP_SURFACE,
              "w-(--anchor-width) max-w-(--available-width)",
              hideWhenEmpty && "data-[empty]:hidden",
              popupClassName
            )}
          >
            {hideWhenEmpty ? null : (
              <BaseCombobox.Empty>
                <div className="px-4 py-3.5 text-body1 text-muted">{emptyContent}</div>
              </BaseCombobox.Empty>
            )}
            <BaseCombobox.List className={cn(POPUP_LIST, "outline-none data-[empty]:hidden")}>
              {grouped ? renderGroup : renderItem}
            </BaseCombobox.List>
          </BaseCombobox.Popup>
        </BaseCombobox.Positioner>
      </BaseCombobox.Portal>
    </BaseCombobox.Root>
  );
}
