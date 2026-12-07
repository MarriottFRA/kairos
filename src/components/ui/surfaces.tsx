import * as React from "react";
import { Dialog as BaseDialog } from "@base-ui/react/dialog";
import { cn } from "./cn";
import { colorVars, type PaletteColor } from "./colors";
import { DenseContext } from "./menu";

/* ── Paper ──────────────────────────────────────────────────────────────── */

export interface PaperProps extends React.HTMLAttributes<HTMLDivElement> {
  variant?: "elevation" | "outlined";
  /** 0, 1, 2, 4, 8 (other values snap to the nearest). Default 1. */
  elevation?: number;
  /** No rounded corners. */
  square?: boolean;
  component?: React.ElementType;
  ref?: React.Ref<HTMLDivElement>;
}

function shadowFor(elevation: number): string | null {
  if (elevation <= 0) return null;
  if (elevation <= 1) return "shadow-e1";
  if (elevation <= 3) return "shadow-e2";
  if (elevation <= 6) return "shadow-e4";
  if (elevation <= 16) return "shadow-e8";
  return "shadow-e24";
}

export function Paper({
  variant = "elevation",
  elevation = 1,
  square = false,
  component,
  className,
  ref,
  ...rest
}: PaperProps) {
  const Comp: React.ElementType = component ?? "div";
  return (
    <Comp
      ref={ref}
      className={cn(
        "box-border bg-paper text-fg",
        !square && "rounded",
        variant === "outlined" ? "border border-solid border-line" : shadowFor(elevation),
        className
      )}
      {...rest}
    />
  );
}

/* ── Card ───────────────────────────────────────────────────────────────── */

export type CardProps = PaperProps;

export function Card({ className, ...rest }: CardProps) {
  return <Paper className={cn("overflow-hidden", className)} {...rest} />;
}

export interface CardContentProps extends React.HTMLAttributes<HTMLDivElement> {
  ref?: React.Ref<HTMLDivElement>;
}

export function CardContent({ className, ref, ...rest }: CardContentProps) {
  return <div ref={ref} className={cn("p-4 last:pb-6", className)} {...rest} />;
}

export interface CardHeaderProps
  extends Omit<React.HTMLAttributes<HTMLDivElement>, "title"> {
  title?: React.ReactNode;
  subheader?: React.ReactNode;
  action?: React.ReactNode;
  avatar?: React.ReactNode;
  titleClassName?: string;
  subheaderClassName?: string;
  ref?: React.Ref<HTMLDivElement>;
}

export function CardHeader({
  title,
  subheader,
  action,
  avatar,
  titleClassName,
  subheaderClassName,
  className,
  ref,
  ...rest
}: CardHeaderProps) {
  return (
    <div ref={ref} className={cn("flex items-center p-4", className)} {...rest}>
      {avatar ? <div className="mr-4 flex shrink-0">{avatar}</div> : null}
      <div className="min-w-0 flex-auto">
        {title !== undefined && title !== null ? (
          <span className={cn("block", avatar ? "text-body2" : "text-h5", titleClassName)}>
            {title}
          </span>
        ) : null}
        {subheader !== undefined && subheader !== null ? (
          <span
            className={cn(
              "block text-muted",
              avatar ? "text-body2" : "text-body1",
              subheaderClassName
            )}
          >
            {subheader}
          </span>
        ) : null}
      </div>
      {action ? <div className="-my-1 -mr-2 shrink-0 self-start">{action}</div> : null}
    </div>
  );
}

export interface CardActionsProps extends React.HTMLAttributes<HTMLDivElement> {
  /** No gap between the actions. */
  disableSpacing?: boolean;
  ref?: React.Ref<HTMLDivElement>;
}

export function CardActions({
  disableSpacing = false,
  className,
  ref,
  ...rest
}: CardActionsProps) {
  return (
    <div
      ref={ref}
      className={cn("flex items-center p-2", !disableSpacing && "gap-2", className)}
      {...rest}
    />
  );
}

/* ── Divider ────────────────────────────────────────────────────────────── */

export interface DividerProps extends React.HTMLAttributes<HTMLElement> {
  orientation?: "horizontal" | "vertical";
  /** In a flex row/column: stretch to the container's cross size. */
  flexItem?: boolean;
  /** Fainter line. */
  light?: boolean;
  variant?: "fullWidth" | "inset" | "middle";
  /** With `children`: where the text sits. */
  textAlign?: "center" | "left" | "right";
  component?: React.ElementType;
  ref?: React.Ref<HTMLElement>;
}

export function Divider({
  orientation = "horizontal",
  flexItem = false,
  light = false,
  variant = "fullWidth",
  textAlign = "center",
  component,
  className,
  children,
  ref,
  ...rest
}: DividerProps) {
  const vertical = orientation === "vertical";
  const hasChildren = children !== undefined && children !== null && children !== false;

  if (hasChildren) {
    return (
      <div
        ref={ref as React.Ref<HTMLDivElement>}
        role="separator"
        aria-orientation={orientation}
        className={cn(
          "m-0 flex shrink-0 items-center whitespace-nowrap border-0 text-center before:border-0 before:border-solid before:border-line before:content-[''] after:border-0 after:border-solid after:border-line after:content-['']",
          vertical
            ? "flex-col before:h-full before:border-l after:h-full after:border-l"
            : "before:border-t after:border-t",
          !vertical &&
            (textAlign === "left"
              ? "before:w-[10%] after:w-[90%]"
              : textAlign === "right"
                ? "before:w-[90%] after:w-[10%]"
                : "before:w-full after:w-full"),
          flexItem && "self-stretch",
          light && "opacity-60",
          className
        )}
        {...rest}
      >
        <span className={cn("inline-block", vertical ? "py-2" : "px-2")}>{children}</span>
      </div>
    );
  }

  const Comp: React.ElementType = component ?? (vertical ? "div" : "hr");
  return (
    <Comp
      ref={ref}
      role={Comp === "hr" ? undefined : "separator"}
      aria-orientation={Comp === "hr" ? undefined : orientation}
      className={cn(
        "m-0 box-border shrink-0 border-0 border-solid border-line",
        vertical ? "h-full border-r" : "border-b",
        flexItem && (vertical ? "h-auto self-stretch" : "self-stretch"),
        variant === "middle" && (vertical ? "my-2" : "mx-4"),
        variant === "inset" && "ml-[72px]",
        light && "opacity-60",
        className
      )}
      {...rest}
    />
  );
}

/* ── Table ──────────────────────────────────────────────────────────────── */

interface TableContextValue {
  size: "small" | "medium";
  stickyHeader: boolean;
}

const TableContext = React.createContext<TableContextValue>({
  size: "medium",
  stickyHeader: false,
});
const TableSectionContext = React.createContext<"head" | "body" | "footer">("body");

export interface TableContainerProps extends React.HTMLAttributes<HTMLDivElement> {
  component?: React.ElementType;
  ref?: React.Ref<HTMLDivElement>;
}

export function TableContainer({ component, className, ref, ...rest }: TableContainerProps) {
  const Comp: React.ElementType = component ?? "div";
  return <Comp ref={ref} className={cn("w-full overflow-x-auto", className)} {...rest} />;
}

export interface TableProps extends React.TableHTMLAttributes<HTMLTableElement> {
  size?: "small" | "medium";
  stickyHeader?: boolean;
  ref?: React.Ref<HTMLTableElement>;
}

export function Table({
  size = "medium",
  stickyHeader = false,
  className,
  ref,
  ...rest
}: TableProps) {
  const context = React.useMemo<TableContextValue>(
    () => ({ size, stickyHeader }),
    [size, stickyHeader]
  );
  return (
    <TableContext.Provider value={context}>
      <table
        ref={ref}
        className={cn(
          "table w-full border-spacing-0 text-fg",
          stickyHeader ? "border-separate" : "border-collapse",
          className
        )}
        {...rest}
      />
    </TableContext.Provider>
  );
}

export interface TableSectionProps extends React.HTMLAttributes<HTMLTableSectionElement> {
  ref?: React.Ref<HTMLTableSectionElement>;
}

export function TableHead({ className, ref, ...rest }: TableSectionProps) {
  return (
    <TableSectionContext.Provider value="head">
      <thead ref={ref} className={cn("table-header-group", className)} {...rest} />
    </TableSectionContext.Provider>
  );
}

export function TableBody({ className, ref, ...rest }: TableSectionProps) {
  return (
    <TableSectionContext.Provider value="body">
      <tbody ref={ref} className={cn("table-row-group", className)} {...rest} />
    </TableSectionContext.Provider>
  );
}

export function TableFooter({ className, ref, ...rest }: TableSectionProps) {
  return (
    <TableSectionContext.Provider value="footer">
      <tfoot ref={ref} className={cn("table-footer-group", className)} {...rest} />
    </TableSectionContext.Provider>
  );
}

export interface TableRowProps extends React.HTMLAttributes<HTMLTableRowElement> {
  /** Highlight on hover. */
  hover?: boolean;
  selected?: boolean;
  ref?: React.Ref<HTMLTableRowElement>;
}

export function TableRow({
  hover = false,
  selected = false,
  className,
  ref,
  ...rest
}: TableRowProps) {
  return (
    <tr
      ref={ref}
      aria-selected={selected || undefined}
      className={cn(
        "table-row align-middle outline-none",
        hover && "hover:bg-hover",
        selected && "bg-primary/8 hover:bg-primary/12 dark:bg-primary/16",
        className
      )}
      {...rest}
    />
  );
}

export interface TableCellProps
  extends Omit<React.TdHTMLAttributes<HTMLTableCellElement>, "align"> {
  align?: "left" | "center" | "right" | "justify" | "inherit";
  padding?: "normal" | "checkbox" | "none";
  size?: "small" | "medium";
  /** Force header or body styling regardless of the section it sits in. */
  variant?: "head" | "body" | "footer";
  component?: React.ElementType;
  scope?: string;
  ref?: React.Ref<HTMLTableCellElement>;
}

const CELL_ALIGN: Record<NonNullable<TableCellProps["align"]>, string | null> = {
  left: "text-left",
  center: "text-center",
  right: "flex-row-reverse text-right",
  justify: "text-justify",
  inherit: null,
};

export function TableCell({
  align = "inherit",
  padding = "normal",
  size: sizeProp,
  variant: variantProp,
  component,
  className,
  ref,
  ...rest
}: TableCellProps) {
  const table = React.useContext(TableContext);
  const section = React.useContext(TableSectionContext);
  const variant = variantProp ?? section;
  const size = sizeProp ?? table.size;
  const head = variant === "head";
  const Comp: React.ElementType = component ?? (section === "head" ? "th" : "td");
  return (
    <Comp
      ref={ref}
      className={cn(
        "table-cell border-0 border-b border-solid border-line text-left align-[inherit] font-sans text-body2",
        head ? "font-medium leading-6 text-fg" : "font-normal text-fg",
        variant === "footer" && "text-xs leading-[1.3125rem] text-muted",
        padding === "normal" && (size === "small" ? "px-4 py-1.5" : "p-4"),
        padding === "checkbox" && "w-12 py-0 pl-1 pr-0",
        padding === "none" && "p-0",
        CELL_ALIGN[align],
        head && table.stickyHeader && "sticky top-0 z-2 bg-paper",
        className
      )}
      {...rest}
    />
  );
}

/* ── List ───────────────────────────────────────────────────────────────── */

export interface ListProps extends React.HTMLAttributes<HTMLUListElement> {
  dense?: boolean;
  disablePadding?: boolean;
  /** A heading rendered above the items (usually a ListSubheader). */
  subheader?: React.ReactNode;
  component?: React.ElementType;
  ref?: React.Ref<HTMLUListElement>;
}

export function List({
  dense = false,
  disablePadding = false,
  subheader,
  component,
  className,
  children,
  ref,
  ...rest
}: ListProps) {
  const Comp: React.ElementType = component ?? "ul";
  return (
    <DenseContext.Provider value={dense}>
      <Comp
        ref={ref}
        className={cn(
          "relative m-0 list-none p-0",
          !disablePadding && "py-2",
          subheader ? "pt-0" : null,
          className
        )}
        {...rest}
      >
        {subheader}
        {children}
      </Comp>
    </DenseContext.Provider>
  );
}

export interface ListItemProps extends React.LiHTMLAttributes<HTMLLIElement> {
  /** Content pinned to the right edge, vertically centred. */
  secondaryAction?: React.ReactNode;
  disablePadding?: boolean;
  disableGutters?: boolean;
  /** Hairline under the item. */
  divider?: boolean;
  dense?: boolean;
  alignItems?: "center" | "flex-start";
  component?: React.ElementType;
  ref?: React.Ref<HTMLLIElement>;
}

export function ListItem({
  secondaryAction,
  disablePadding = false,
  disableGutters = false,
  divider = false,
  dense: denseProp,
  alignItems = "center",
  component,
  className,
  children,
  ref,
  ...rest
}: ListItemProps) {
  const inherited = React.useContext(DenseContext);
  const dense = denseProp ?? inherited;
  const Comp: React.ElementType = component ?? "li";
  const item = (
    <Comp
      ref={ref}
      className={cn(
        "relative box-border flex w-full justify-start text-left no-underline",
        alignItems === "flex-start" ? "items-start" : "items-center",
        disablePadding ? "p-0" : dense ? "py-1" : "py-2",
        !disablePadding && !disableGutters && "px-4",
        secondaryAction ? (disablePadding ? "[&>[role=button]]:pr-12" : "pr-12") : null,
        divider && "border-0 border-b border-solid border-line bg-clip-padding",
        className
      )}
      {...rest}
    >
      {children}
      {secondaryAction ? (
        <div className="absolute right-4 top-1/2 -translate-y-1/2">{secondaryAction}</div>
      ) : null}
    </Comp>
  );
  return denseProp !== undefined && denseProp !== inherited ? (
    <DenseContext.Provider value={dense}>{item}</DenseContext.Provider>
  ) : (
    item
  );
}

export interface ListItemButtonProps extends React.HTMLAttributes<HTMLDivElement> {
  selected?: boolean;
  disabled?: boolean;
  dense?: boolean;
  disableGutters?: boolean;
  divider?: boolean;
  alignItems?: "center" | "flex-start";
  /** e.g. `"a"`, together with `href`. */
  component?: React.ElementType;
  href?: string;
  autoFocus?: boolean;
  ref?: React.Ref<HTMLDivElement>;
}

export function ListItemButton({
  selected = false,
  disabled = false,
  dense: denseProp,
  disableGutters = false,
  divider = false,
  alignItems = "center",
  component,
  className,
  onClick,
  onKeyDown,
  ref,
  ...rest
}: ListItemButtonProps) {
  const inherited = React.useContext(DenseContext);
  const dense = denseProp ?? inherited;
  const Comp: React.ElementType = component ?? "div";
  const native = Comp === "a" || Comp === "button";

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    onKeyDown?.(event);
    if (native || event.defaultPrevented || event.target !== event.currentTarget) return;
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      event.currentTarget.click();
    }
  };

  const button = (
    <Comp
      ref={ref}
      role={native ? undefined : "button"}
      tabIndex={disabled ? -1 : 0}
      aria-disabled={disabled || undefined}
      aria-current={selected || undefined}
      onClick={disabled ? undefined : onClick}
      onKeyDown={disabled ? undefined : handleKeyDown}
      className={cn(
        "relative box-border flex min-w-0 grow cursor-pointer select-none justify-start border-0 bg-transparent text-left text-inherit no-underline outline-none transition-colors duration-150 [-webkit-tap-highlight-color:transparent] hover:bg-hover focus-visible:bg-selected",
        alignItems === "flex-start" ? "items-start" : "items-center",
        dense ? "py-1" : "py-2",
        !disableGutters && "px-4",
        divider && "border-b border-solid border-line bg-clip-padding",
        selected &&
          "bg-primary/8 hover:bg-primary/12 focus-visible:bg-primary/20 dark:bg-primary/16 dark:hover:bg-primary/24",
        disabled && "pointer-events-none cursor-default opacity-38",
        className
      )}
      {...rest}
    />
  );
  return denseProp !== undefined && denseProp !== inherited ? (
    <DenseContext.Provider value={dense}>{button}</DenseContext.Provider>
  ) : (
    button
  );
}

/* ── Transitions ────────────────────────────────────────────────────────── */

/**
 * Two flags for an enter/exit transition: `mounted` (in the DOM at all) and
 * `shown` (in its "entered" style). Entering mounts first and flips `shown` on
 * the next frame so the browser has a start style to transition from; exiting
 * flips `shown` at once and unmounts after `duration`.
 */
function useTransitionFlags(inProp: boolean, duration: number, unmountOnExit: boolean) {
  const [mounted, setMounted] = React.useState(inProp || !unmountOnExit);
  const [shown, setShown] = React.useState(inProp);

  React.useEffect(() => {
    if (inProp) {
      setMounted(true);
      let second = 0;
      const first = requestAnimationFrame(() => {
        second = requestAnimationFrame(() => setShown(true));
      });
      return () => {
        cancelAnimationFrame(first);
        cancelAnimationFrame(second);
      };
    }
    setShown(false);
    if (!unmountOnExit) return undefined;
    const timer = window.setTimeout(() => setMounted(false), duration);
    return () => window.clearTimeout(timer);
  }, [inProp, duration, unmountOnExit]);

  return { mounted: mounted || inProp, shown: shown && inProp };
}

export interface CollapseProps extends React.HTMLAttributes<HTMLDivElement> {
  in: boolean;
  /** Remove the content from the DOM once collapsed. */
  unmountOnExit?: boolean;
  /** Milliseconds. Default 300. */
  timeout?: number | "auto";
  ref?: React.Ref<HTMLDivElement>;
}

/** Animated height, via the grid `0fr → 1fr` trick: nothing is measured. */
export function Collapse({
  in: inProp,
  unmountOnExit = false,
  timeout,
  className,
  style,
  children,
  ref,
  ...rest
}: CollapseProps) {
  const duration = typeof timeout === "number" ? timeout : 300;
  const { mounted, shown } = useTransitionFlags(inProp, duration, unmountOnExit);
  if (!mounted) return null;
  const merged: React.CSSProperties | undefined =
    typeof timeout === "number" || style
      ? { ...(typeof timeout === "number" ? { transitionDuration: `${timeout}ms` } : null), ...style }
      : undefined;
  return (
    <div
      ref={ref}
      data-open={shown ? "" : undefined}
      className={cn(
        "grid min-h-0 transition-[grid-template-rows] duration-300 ease-in-out",
        shown ? "grid-rows-[1fr]" : "grid-rows-[0fr]",
        className
      )}
      style={merged}
      {...rest}
    >
      <div
        className={cn(
          "min-h-0 overflow-hidden",
          // Hidden content must not be reachable by Tab once collapsed.
          shown ? "visible" : "invisible [transition:visibility_0s_linear_300ms]"
        )}
      >
        {children}
      </div>
    </div>
  );
}

export interface FadeProps {
  in: boolean;
  unmountOnExit?: boolean;
  /** Accepted for MUI compatibility. */
  appear?: boolean;
  /** Milliseconds. Default 225. */
  timeout?: number;
  /** One element that accepts `className`; the fade is applied to it directly. */
  children: React.ReactElement<{ className?: string }>;
}

export function Fade({ in: inProp, unmountOnExit = false, timeout = 225, children }: FadeProps) {
  const { mounted, shown } = useTransitionFlags(inProp, timeout, unmountOnExit);
  if (!mounted) return null;
  return React.cloneElement(children, {
    className: cn(
      children.props.className,
      "transition-opacity duration-200 ease-in-out",
      shown ? "opacity-100" : "pointer-events-none invisible opacity-0 [transition:opacity_200ms_ease-in-out,visibility_0s_linear_200ms]"
    ),
  });
}

/* ── Accordion ──────────────────────────────────────────────────────────── */

interface AccordionContextValue {
  expanded: boolean;
  disabled: boolean;
  disableGutters: boolean;
  toggle: (event: React.SyntheticEvent) => void;
  panelId: string;
  headerId: string;
}

const AccordionContext = React.createContext<AccordionContextValue | null>(null);

export interface AccordionProps
  extends Omit<React.HTMLAttributes<HTMLDivElement>, "onChange"> {
  expanded?: boolean;
  defaultExpanded?: boolean;
  onChange?: (event: React.SyntheticEvent, expanded: boolean) => void;
  /** No extra margin around the panel while it is expanded. */
  disableGutters?: boolean;
  variant?: "elevation" | "outlined";
  elevation?: number;
  square?: boolean;
  disabled?: boolean;
  /** Drop the details from the DOM while collapsed. */
  unmountOnExit?: boolean;
  /** The AccordionSummary first, then the AccordionDetails. */
  children: React.ReactNode;
  ref?: React.Ref<HTMLDivElement>;
}

export function Accordion({
  expanded: expandedProp,
  defaultExpanded = false,
  onChange,
  disableGutters = false,
  variant = "elevation",
  elevation = 1,
  square = false,
  disabled = false,
  unmountOnExit = false,
  className,
  children,
  ref,
  ...rest
}: AccordionProps) {
  const [own, setOwn] = React.useState(defaultExpanded);
  const expanded = expandedProp ?? own;
  const id = React.useId();

  const toggle = React.useCallback(
    (event: React.SyntheticEvent) => {
      if (expandedProp === undefined) setOwn(!expanded);
      onChange?.(event, !expanded);
    },
    [expandedProp, expanded, onChange]
  );

  const context = React.useMemo<AccordionContextValue>(
    () => ({
      expanded,
      disabled,
      disableGutters,
      toggle,
      panelId: `${id}-panel`,
      headerId: `${id}-header`,
    }),
    [expanded, disabled, disableGutters, toggle, id]
  );

  const [summary, ...details] = React.Children.toArray(children);

  return (
    <AccordionContext.Provider value={context}>
      <div
        ref={ref}
        data-expanded={expanded ? "" : undefined}
        className={cn(
          "relative box-border bg-paper text-fg transition-[margin] duration-150 before:absolute before:inset-x-0 before:-top-px before:h-px before:bg-line before:content-[''] first:before:hidden",
          !square && "first:rounded-t last:rounded-b",
          variant === "outlined"
            ? "border border-solid border-line before:hidden [&+&]:border-t-0"
            : shadowFor(elevation),
          expanded && !disableGutters && "my-4 before:hidden first:mt-0 last:mb-0",
          disabled && "bg-disabled-bg",
          className
        )}
        {...rest}
      >
        {summary}
        <Collapse in={expanded} unmountOnExit={unmountOnExit} timeout={200}>
          <div id={context.panelId} role="region" aria-labelledby={context.headerId}>
            {details}
          </div>
        </Collapse>
      </div>
    </AccordionContext.Provider>
  );
}

export interface AccordionSummaryProps extends React.HTMLAttributes<HTMLDivElement> {
  /** Rotates 180° while expanded. */
  expandIcon?: React.ReactNode;
  /** Accepted for MUI compatibility; the summary is always a div button. */
  component?: React.ElementType;
  /** Classes for the content wrapper (left of the icon). */
  contentClassName?: string;
  ref?: React.Ref<HTMLDivElement>;
}

export function AccordionSummary({
  expandIcon,
  component: _component,
  contentClassName,
  className,
  children,
  onClick,
  onKeyDown,
  ref,
  ...rest
}: AccordionSummaryProps) {
  const accordion = React.useContext(AccordionContext);
  const expanded = accordion?.expanded ?? false;
  const disabled = accordion?.disabled ?? false;
  const gutters = !(accordion?.disableGutters ?? false);

  const handleClick = (event: React.MouseEvent<HTMLDivElement>) => {
    onClick?.(event);
    if (!event.defaultPrevented) accordion?.toggle(event);
  };
  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    onKeyDown?.(event);
    if (event.defaultPrevented || event.target !== event.currentTarget) return;
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      accordion?.toggle(event);
    }
  };

  return (
    <div
      ref={ref}
      id={accordion?.headerId}
      role="button"
      tabIndex={disabled ? -1 : 0}
      aria-expanded={expanded}
      aria-controls={accordion?.panelId}
      aria-disabled={disabled || undefined}
      onClick={disabled ? undefined : handleClick}
      onKeyDown={disabled ? undefined : handleKeyDown}
      className={cn(
        "box-border flex min-h-12 cursor-pointer select-none items-center px-4 outline-none transition-[min-height,background-color] duration-150 [-webkit-tap-highlight-color:transparent] focus-visible:bg-selected",
        expanded && gutters && "min-h-16",
        disabled && "pointer-events-none cursor-default opacity-38",
        className
      )}
      {...rest}
    >
      <div
        className={cn(
          "flex min-w-0 grow transition-[margin] duration-150",
          expanded && gutters ? "my-5" : "my-3",
          contentClassName
        )}
      >
        {children}
      </div>
      {expandIcon ? (
        <div
          className={cn(
            "flex shrink-0 fg-alpha-54 transition-transform duration-150 dark:text-fg",
            expanded && "rotate-180"
          )}
        >
          {expandIcon}
        </div>
      ) : null}
    </div>
  );
}

export interface AccordionDetailsProps extends React.HTMLAttributes<HTMLDivElement> {
  ref?: React.Ref<HTMLDivElement>;
}

export function AccordionDetails({ className, ref, ...rest }: AccordionDetailsProps) {
  return <div ref={ref} className={cn("px-4 pb-4 pt-2", className)} {...rest} />;
}

/* ── Link ───────────────────────────────────────────────────────────────── */

export type LinkColor =
  | PaletteColor
  | "inherit"
  | "textPrimary"
  | "textSecondary"
  | "text.primary"
  | "text.secondary";

export interface LinkProps
  extends Omit<React.AnchorHTMLAttributes<HTMLAnchorElement>, "color" | "type"> {
  underline?: "hover" | "always" | "none";
  color?: LinkColor;
  /** `"button"` renders a `<button>` that looks like a link. */
  component?: "a" | "button" | React.ElementType;
  /** For `component="button"`. */
  type?: "button" | "submit" | "reset";
  disabled?: boolean;
  ref?: React.Ref<HTMLAnchorElement>;
}

const LINK_COLOR: Record<LinkColor, string> = {
  primary: "text-primary",
  secondary: "text-secondary",
  error: "text-error",
  warning: "text-warning",
  info: "text-info",
  success: "text-success",
  inherit: "text-inherit",
  textPrimary: "text-fg",
  "text.primary": "text-fg",
  textSecondary: "text-muted",
  "text.secondary": "text-muted",
};

export function Link({
  underline = "always",
  color = "primary",
  component,
  type,
  disabled,
  className,
  ref,
  ...rest
}: LinkProps) {
  const Comp: React.ElementType = component ?? "a";
  const isButton = Comp === "button";
  return (
    <Comp
      ref={ref}
      type={isButton ? type ?? "button" : undefined}
      disabled={isButton ? disabled : undefined}
      className={cn(
        "m-0 cursor-pointer rounded-xs outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-current",
        LINK_COLOR[color],
        underline === "always" &&
          "underline decoration-[color-mix(in_srgb,currentColor_40%,transparent)] hover:decoration-current",
        underline === "hover" && "no-underline hover:underline",
        underline === "none" && "no-underline",
        isButton &&
          "inline border-0 bg-transparent p-0 align-baseline font-[inherit] text-[length:inherit] leading-[inherit] tracking-[inherit] disabled:pointer-events-none disabled:cursor-default disabled:text-disabled",
        className
      )}
      {...rest}
    />
  );
}

/* ── Avatar ─────────────────────────────────────────────────────────────── */

export interface AvatarProps extends React.HTMLAttributes<HTMLDivElement> {
  src?: string;
  alt?: string;
  variant?: "circular" | "rounded" | "square";
  /** Classes for the `<img>`. */
  imgClassName?: string;
  ref?: React.Ref<HTMLDivElement>;
}

/** 40px round by default; size it with `className` (`size-8`, `size-6 text-xs`). */
export function Avatar({
  src,
  alt,
  variant = "circular",
  imgClassName,
  className,
  children,
  ref,
  ...rest
}: AvatarProps) {
  const [failed, setFailed] = React.useState(false);
  React.useEffect(() => setFailed(false), [src]);
  const showImage = Boolean(src) && !failed;
  return (
    <div
      ref={ref}
      className={cn(
        "relative box-border flex size-10 shrink-0 select-none items-center justify-center overflow-hidden font-sans text-[1.25rem] leading-none",
        variant === "circular" && "rounded-full",
        variant === "rounded" && "rounded",
        !showImage && "bg-[#bdbdbd] text-paper dark:bg-[#757575]",
        className
      )}
      {...rest}
    >
      {showImage ? (
        <img
          src={src}
          alt={alt}
          onError={() => setFailed(true)}
          className={cn("size-full object-cover text-transparent", imgClassName)}
        />
      ) : (
        children ?? (alt ? alt.charAt(0).toUpperCase() : null)
      )}
    </div>
  );
}

/* ── Badge ──────────────────────────────────────────────────────────────── */

export interface BadgeProps
  extends Omit<React.HTMLAttributes<HTMLSpanElement>, "color"> {
  badgeContent?: React.ReactNode;
  variant?: "standard" | "dot";
  color?: PaletteColor | "default";
  /** Hide the badge (it scales away). */
  invisible?: boolean;
  /** `"circular"` tucks the badge onto the corner of a round child. */
  overlap?: "rectangular" | "circular";
  anchorOrigin?: { vertical: "top" | "bottom"; horizontal: "left" | "right" };
  /** Numbers above this show as `max+`. Default 99. */
  max?: number;
  /** Show a `0` count instead of hiding it. */
  showZero?: boolean;
  /** Classes for the badge bubble itself. */
  badgeClassName?: string;
  ref?: React.Ref<HTMLSpanElement>;
}

export function Badge({
  badgeContent,
  variant = "standard",
  color = "default",
  invisible: invisibleProp,
  overlap = "rectangular",
  anchorOrigin,
  max = 99,
  showZero = false,
  badgeClassName,
  className,
  children,
  ref,
  ...rest
}: BadgeProps) {
  const dot = variant === "dot";
  const empty =
    badgeContent === undefined ||
    badgeContent === null ||
    badgeContent === false ||
    badgeContent === "" ||
    (badgeContent === 0 && !showZero);
  const invisible = invisibleProp ?? (!dot && empty);
  const content =
    typeof badgeContent === "number" && badgeContent > max ? `${max}+` : badgeContent;

  const top = (anchorOrigin?.vertical ?? "top") === "top";
  const right = (anchorOrigin?.horizontal ?? "right") === "right";
  const circular = overlap === "circular";

  return (
    <span
      ref={ref}
      className={cn("relative inline-flex shrink-0 align-middle", className)}
      {...rest}
    >
      {children}
      <span
        className={cn(
          "absolute z-1 box-border flex flex-wrap place-content-center items-center whitespace-nowrap rounded-[10px] font-sans text-xs font-medium leading-none transition-[scale] duration-200",
          colorVars[color],
          color === "default" ? "bg-transparent text-fg" : "bg-(--c) text-(color:--c-fg)",
          dot ? "size-2 min-w-2 rounded-full p-0" : "h-5 min-w-5 px-1.5",
          top
            ? circular
              ? "top-[14%] -translate-y-1/2"
              : "top-0 -translate-y-1/2"
            : circular
              ? "bottom-[14%] translate-y-1/2"
              : "bottom-0 translate-y-1/2",
          right
            ? circular
              ? "right-[14%] translate-x-1/2"
              : "right-0 translate-x-1/2"
            : circular
              ? "left-[14%] -translate-x-1/2"
              : "left-0 -translate-x-1/2",
          invisible ? "scale-0" : "scale-100",
          badgeClassName
        )}
      >
        {dot ? null : content}
      </span>
    </span>
  );
}

/* ── Sheet ──────────────────────────────────────────────────────────────── */

export interface SheetProps
  extends Omit<React.HTMLAttributes<HTMLDivElement>, "title"> {
  open: boolean;
  /** Escape, or (when modal) a click on the backdrop. */
  onClose?: (event?: Event, reason?: "backdropClick" | "escapeKeyDown") => void;
  anchor?: "right" | "left";
  /**
   * Default true. `false` = a side panel beside a live page: no backdrop, no
   * focus trap, no scroll lock, focus is not moved into it, and clicks outside
   * do not close it.
   */
  modal?: boolean;
  /** Keep the content in the DOM while closed. */
  keepMounted?: boolean;
  /** Numbers are pixels. */
  width?: number | string;
  /** Classes for the panel. `className` is the same thing. */
  paperClassName?: string;
  ref?: React.Ref<HTMLDivElement>;
}

/** A panel that slides in from the side; replaces MUI's temporary Drawer. */
export function Sheet({
  open,
  onClose,
  anchor = "right",
  modal = true,
  keepMounted = false,
  width,
  paperClassName,
  className,
  style,
  children,
  ref,
  ...rest
}: SheetProps) {
  const handleOpenChange = React.useCallback(
    (nextOpen: boolean, details: BaseDialog.Root.ChangeEventDetails) => {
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

  const merged = React.useMemo<React.CSSProperties | undefined>(
    () => (width !== undefined || style ? { width, ...style } : undefined),
    [width, style]
  );

  const right = anchor === "right";

  return (
    <BaseDialog.Root
      open={open}
      onOpenChange={handleOpenChange}
      modal={modal}
      disablePointerDismissal={!modal}
    >
      <BaseDialog.Portal keepMounted={keepMounted}>
        {modal ? (
          <BaseDialog.Backdrop className="fixed inset-0 z-[1200] bg-backdrop transition-opacity duration-200 data-[ending-style]:opacity-0 data-[starting-style]:opacity-0" />
        ) : null}
        <BaseDialog.Popup
          ref={ref}
          initialFocus={modal ? undefined : false}
          finalFocus={modal ? undefined : false}
          className={cn(
            "fixed bottom-0 top-0 z-[1200] box-border flex max-w-full flex-col overflow-y-auto bg-paper text-fg shadow-e8 outline-none transition-[translate] duration-200 ease-out",
            right
              ? "right-0 data-[closed]:translate-x-full data-[ending-style]:translate-x-full data-[starting-style]:translate-x-full"
              : "left-0 data-[closed]:-translate-x-full data-[ending-style]:-translate-x-full data-[starting-style]:-translate-x-full",
            paperClassName,
            className
          )}
          style={merged}
          {...rest}
        >
          {children}
        </BaseDialog.Popup>
      </BaseDialog.Portal>
    </BaseDialog.Root>
  );
}
