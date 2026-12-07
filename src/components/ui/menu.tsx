import * as React from "react";
import { Menu as BaseMenu } from "@base-ui/react/menu";
import { Popover as BasePopover } from "@base-ui/react/popover";
import { Select as BaseSelect } from "@base-ui/react/select";
import { cn } from "./cn";

/* ── Shared contexts ────────────────────────────────────────────────────── */

/**
 * What a `MenuItem` is sitting in. A Select's options and a Menu's actions are
 * written with the same component (as in MUI); this picks the Base UI part.
 */
export const MenuKindContext = React.createContext<"menu" | "select" | null>(null);

/** Set by `List dense`, `MenuItem dense`, …; read by `ListItemText`. */
export const DenseContext = React.createContext(false);

/* ── Placement ──────────────────────────────────────────────────────────── */

export interface PopoverOrigin {
  vertical: "top" | "center" | "bottom";
  horizontal: "left" | "center" | "right";
}

type Side = "top" | "bottom" | "left" | "right";
type Align = "start" | "center" | "end";

const H_ALIGN = { left: "start", center: "center", right: "end" } as const;
const V_ALIGN = { top: "start", center: "center", bottom: "end" } as const;

/**
 * MUI places a popover by naming a point on the anchor and the point of the
 * popup that should meet it. Base UI names a side and an alignment. The common
 * pairs map exactly; anything exotic lands on the nearest side.
 */
function resolvePlacement(
  anchorOrigin: PopoverOrigin | undefined,
  transformOrigin: PopoverOrigin | undefined
): readonly [Side, Align] {
  const av = anchorOrigin?.vertical ?? "bottom";
  const ah = anchorOrigin?.horizontal ?? "left";
  const tv = transformOrigin?.vertical ?? (av === "top" ? "bottom" : "top");
  const th = transformOrigin?.horizontal ?? ah;

  if (av === "bottom" && tv === "top") return ["bottom", H_ALIGN[th]];
  if (av === "top" && tv === "bottom") return ["top", H_ALIGN[th]];
  if (ah === "right" && th === "left") return ["right", V_ALIGN[tv]];
  if (ah === "left" && th === "right") return ["left", V_ALIGN[tv]];
  return [av === "top" ? "top" : "bottom", H_ALIGN[th]];
}

interface AnchorPosition {
  top: number;
  left: number;
}

interface VirtualAnchor {
  getBoundingClientRect: () => DOMRect;
}

/**
 * The element or point the popup hangs from. Callers usually clear their anchor
 * in the same breath as closing (`open={!!anchorEl}`), so the last real anchor
 * is kept for the exit animation — otherwise the popup would jump to a corner
 * while it fades.
 */
function useAnchor(
  anchorEl: Element | null | undefined,
  anchorPosition: AnchorPosition | undefined,
  usePosition: boolean
): Element | VirtualAnchor | null {
  const top = anchorPosition?.top;
  const left = anchorPosition?.left;
  const virtual = React.useMemo<VirtualAnchor | null>(
    () =>
      top === undefined || left === undefined
        ? null
        : { getBoundingClientRect: () => new DOMRect(left, top, 0, 0) },
    [top, left]
  );
  const current = usePosition ? virtual : anchorEl ?? null;
  const lastRef = React.useRef<Element | VirtualAnchor | null>(current);
  if (current) lastRef.current = current;
  return current ?? lastRef.current;
}

export const POPUP_SURFACE =
  "box-border origin-(--transform-origin) rounded bg-paper text-fg shadow-e8 outline-none transition-[opacity,scale] duration-150 data-[ending-style]:opacity-0 data-[starting-style]:scale-95 data-[starting-style]:opacity-0";

export const POPUP_LIST = "max-h-[min(60vh,400px)] overflow-auto py-2";

/* ── Menu ───────────────────────────────────────────────────────────────── */

export type MenuCloseReason = "backdropClick" | "escapeKeyDown" | "tabKeyDown" | "itemClick";

export interface MenuProps
  extends Omit<React.HTMLAttributes<HTMLDivElement>, "onClose"> {
  open: boolean;
  /** Called on Escape, an outside press, or a click on any enabled item. */
  onClose?: (event?: Event, reason?: MenuCloseReason) => void;
  anchorEl?: Element | null;
  /** `"anchorPosition"` opens at a viewport point: a context menu. */
  anchorReference?: "anchorEl" | "anchorPosition";
  anchorPosition?: AnchorPosition;
  anchorOrigin?: PopoverOrigin;
  transformOrigin?: PopoverOrigin;
  /** Classes for the popup surface. `className` is the same thing. */
  paperClassName?: string;
  /** Smaller rows, for every item inside. */
  dense?: boolean;
  keepMounted?: boolean;
  ref?: React.Ref<HTMLDivElement>;
}

export function Menu({
  open,
  onClose,
  anchorEl,
  anchorReference = "anchorEl",
  anchorPosition,
  anchorOrigin,
  transformOrigin,
  paperClassName,
  dense = false,
  keepMounted = false,
  className,
  children,
  ref,
  ...rest
}: MenuProps) {
  const anchor = useAnchor(anchorEl, anchorPosition, anchorReference === "anchorPosition");
  const [side, align] = resolvePlacement(anchorOrigin, transformOrigin);

  const handleOpenChange = React.useCallback(
    (nextOpen: boolean, details: BaseMenu.Root.ChangeEventDetails) => {
      if (nextOpen) return;
      const reason: MenuCloseReason | undefined =
        details.reason === "escape-key"
          ? "escapeKeyDown"
          : details.reason === "outside-press"
            ? "backdropClick"
            : details.reason === "focus-out"
              ? "tabKeyDown"
              : details.reason === "item-press"
                ? "itemClick"
                : undefined;
      onClose?.(details.event, reason);
    },
    [onClose]
  );

  return (
    <BaseMenu.Root open={open} onOpenChange={handleOpenChange}>
      <BaseMenu.Portal keepMounted={keepMounted}>
        <BaseMenu.Positioner
          anchor={anchor}
          side={side}
          align={align}
          className="z-[1400] outline-none"
        >
          <BaseMenu.Popup
            ref={ref}
            className={cn(POPUP_SURFACE, POPUP_LIST, "min-w-28", paperClassName, className)}
            {...rest}
          >
            <MenuKindContext.Provider value="menu">
              <DenseContext.Provider value={dense}>{children}</DenseContext.Provider>
            </MenuKindContext.Provider>
          </BaseMenu.Popup>
        </BaseMenu.Positioner>
      </BaseMenu.Portal>
    </BaseMenu.Root>
  );
}

/* ── MenuItem ───────────────────────────────────────────────────────────── */

export interface MenuItemProps
  extends Omit<React.HTMLAttributes<HTMLElement>, "onClick" | "value"> {
  onClick?: (event: React.MouseEvent<HTMLElement>) => void;
  disabled?: boolean;
  /** Menu only: paint the item as the current choice. */
  selected?: boolean;
  dense?: boolean;
  /** Select only: the option's value. */
  value?: string | number | readonly string[] | null;
  /** Hairline under the item. */
  divider?: boolean;
  /** Menu only: leave the menu open after a click. */
  keepOpen?: boolean;
  ref?: React.Ref<HTMLElement>;
}

const ITEM_BASE =
  "relative box-border flex w-full cursor-pointer select-none items-center justify-start whitespace-nowrap px-4 text-left font-sans text-fg no-underline outline-none data-[disabled]:pointer-events-none data-[disabled]:cursor-default data-[disabled]:opacity-38 data-[highlighted]:bg-hover";

export function MenuItem({
  onClick,
  disabled = false,
  selected = false,
  dense: denseProp,
  value,
  divider = false,
  keepOpen = false,
  className,
  children,
  ref,
  ...rest
}: MenuItemProps) {
  const kind = React.useContext(MenuKindContext);
  const inheritedDense = React.useContext(DenseContext);
  const dense = denseProp ?? inheritedDense;

  const classes = cn(
    ITEM_BASE,
    dense ? "min-h-8 py-1 text-body2" : "min-h-9 py-1.5 text-body1",
    divider && "border-0 border-b border-solid border-line",
    className
  );

  const content =
    denseProp !== undefined && denseProp !== inheritedDense ? (
      <DenseContext.Provider value={dense}>{children}</DenseContext.Provider>
    ) : (
      children
    );

  if (kind === "select") {
    return (
      <BaseSelect.Item
        ref={ref as React.Ref<HTMLDivElement>}
        value={value}
        disabled={disabled}
        onClick={onClick}
        className={cn(
          classes,
          "data-[selected]:bg-primary/8 data-[selected]:data-[highlighted]:bg-primary/12 dark:data-[selected]:bg-primary/16 dark:data-[selected]:data-[highlighted]:bg-primary/24"
        )}
        {...(rest as React.HTMLAttributes<HTMLDivElement>)}
      >
        <BaseSelect.ItemText className="flex min-w-0 flex-auto items-center">
          {content}
        </BaseSelect.ItemText>
      </BaseSelect.Item>
    );
  }

  const selectedClass = selected
    ? "bg-primary/8 data-[highlighted]:bg-primary/12 dark:bg-primary/16 dark:data-[highlighted]:bg-primary/24"
    : null;

  if (kind === "menu") {
    return (
      <BaseMenu.Item
        ref={ref as React.Ref<HTMLDivElement>}
        disabled={disabled}
        closeOnClick={!keepOpen}
        onClick={onClick}
        aria-current={selected || undefined}
        className={cn(classes, selectedClass)}
        {...(rest as React.HTMLAttributes<HTMLDivElement>)}
      >
        {content}
      </BaseMenu.Item>
    );
  }

  // Outside a Menu or Select: a plain row with the same look.
  return (
    <div
      ref={ref as React.Ref<HTMLDivElement>}
      role="menuitem"
      tabIndex={disabled ? -1 : 0}
      aria-disabled={disabled || undefined}
      data-disabled={disabled ? "" : undefined}
      onClick={disabled ? undefined : onClick}
      className={cn(classes, "hover:bg-hover focus-visible:bg-hover", selectedClass)}
      {...(rest as React.HTMLAttributes<HTMLDivElement>)}
    >
      {content}
    </div>
  );
}

/* ── List parts (shared by menus and lists) ─────────────────────────────── */

export interface ListItemIconProps extends React.HTMLAttributes<HTMLDivElement> {
  ref?: React.Ref<HTMLDivElement>;
}

export function ListItemIcon({ className, ref, ...rest }: ListItemIconProps) {
  return (
    <div
      ref={ref}
      className={cn(
        "inline-flex min-w-9 shrink-0 items-center fg-alpha-54 dark:text-fg",
        className
      )}
      {...rest}
    />
  );
}

export interface ListItemTextProps
  extends Omit<React.HTMLAttributes<HTMLDivElement>, "children"> {
  primary?: React.ReactNode;
  secondary?: React.ReactNode;
  primaryClassName?: string;
  secondaryClassName?: string;
  /** Used as `primary` when that is not given. */
  children?: React.ReactNode;
  /** Indent as if an icon preceded it. */
  inset?: boolean;
  ref?: React.Ref<HTMLDivElement>;
}

export function ListItemText({
  primary,
  secondary,
  primaryClassName,
  secondaryClassName,
  children,
  inset = false,
  className,
  ref,
  ...rest
}: ListItemTextProps) {
  const dense = React.useContext(DenseContext);
  const main = primary ?? children;
  const hasSecondary = secondary !== undefined && secondary !== null && secondary !== false;
  return (
    <div
      ref={ref}
      className={cn(
        "min-w-0 flex-auto",
        hasSecondary ? "my-1.5" : "my-1",
        inset && "pl-9",
        className
      )}
      {...rest}
    >
      {main !== undefined && main !== null && main !== false ? (
        <span
          className={cn("block", dense ? "text-body2" : "text-body1", primaryClassName)}
        >
          {main}
        </span>
      ) : null}
      {hasSecondary ? (
        <span className={cn("block text-body2 text-muted", secondaryClassName)}>
          {secondary}
        </span>
      ) : null}
    </div>
  );
}

export interface ListSubheaderProps extends React.HTMLAttributes<HTMLDivElement> {
  /** No horizontal padding. */
  disableGutters?: boolean;
  /** Accepted for MUI compatibility; subheaders here do not stick. */
  disableSticky?: boolean;
  ref?: React.Ref<HTMLDivElement>;
}

/** A group heading inside a Menu, Select or List. */
export function ListSubheader({
  disableGutters = false,
  disableSticky: _disableSticky,
  className,
  ref,
  ...rest
}: ListSubheaderProps) {
  return (
    <div
      ref={ref}
      role="presentation"
      className={cn(
        "box-border block select-none font-sans text-body2 font-medium leading-[48px] text-muted",
        !disableGutters && "px-4",
        className
      )}
      {...rest}
    />
  );
}

export interface MenuDividerProps extends React.HTMLAttributes<HTMLHRElement> {
  ref?: React.Ref<HTMLHRElement>;
}

/** A hairline between groups of menu items. */
export function MenuDivider({ className, ref, ...rest }: MenuDividerProps) {
  return (
    <hr
      ref={ref}
      className={cn("mx-0 my-2 h-px shrink-0 border-0 bg-line", className)}
      {...rest}
    />
  );
}

/* ── Popover ────────────────────────────────────────────────────────────── */

export type PopoverCloseReason = "backdropClick" | "escapeKeyDown";

export interface PopoverProps
  extends Omit<React.HTMLAttributes<HTMLDivElement>, "onClose"> {
  open: boolean;
  anchorEl?: Element | null;
  anchorReference?: "anchorEl" | "anchorPosition";
  anchorPosition?: AnchorPosition;
  onClose?: (event?: Event, reason?: PopoverCloseReason) => void;
  /** Default: below the anchor, left edges aligned. */
  anchorOrigin?: PopoverOrigin;
  transformOrigin?: PopoverOrigin;
  /** Classes for the popup surface. `className` is the same thing. */
  paperClassName?: string;
  /** Gap between anchor and popup, in pixels. */
  offset?: number;
  keepMounted?: boolean;
  ref?: React.Ref<HTMLDivElement>;
}

export function Popover({
  open,
  anchorEl,
  anchorReference = "anchorEl",
  anchorPosition,
  onClose,
  anchorOrigin,
  transformOrigin,
  paperClassName,
  offset = 0,
  keepMounted = false,
  className,
  children,
  ref,
  ...rest
}: PopoverProps) {
  const anchor = useAnchor(anchorEl, anchorPosition, anchorReference === "anchorPosition");
  const [side, align] = resolvePlacement(anchorOrigin, transformOrigin);

  const handleOpenChange = React.useCallback(
    (nextOpen: boolean, details: BasePopover.Root.ChangeEventDetails) => {
      if (nextOpen) return;
      onClose?.(
        details.event,
        details.reason === "escape-key"
          ? "escapeKeyDown"
          : details.reason === "outside-press"
            ? "backdropClick"
            : undefined
      );
    },
    [onClose]
  );

  return (
    <BasePopover.Root open={open} onOpenChange={handleOpenChange}>
      <BasePopover.Portal keepMounted={keepMounted}>
        <BasePopover.Positioner
          anchor={anchor}
          side={side}
          align={align}
          sideOffset={offset}
          className="z-[1400] outline-none"
        >
          <BasePopover.Popup
            ref={ref}
            className={cn(
              POPUP_SURFACE,
              "max-h-(--available-height) max-w-(--available-width) overflow-auto",
              paperClassName,
              className
            )}
            {...rest}
          >
            {children}
          </BasePopover.Popup>
        </BasePopover.Positioner>
      </BasePopover.Portal>
    </BasePopover.Root>
  );
}
