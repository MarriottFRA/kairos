import * as React from "react";
import { Tooltip as BaseTooltip } from "@base-ui/react/tooltip";
import { cn } from "./cn";

export type TooltipPlacement =
  | "top"
  | "bottom"
  | "left"
  | "right"
  | "top-start"
  | "top-end"
  | "bottom-start"
  | "bottom-end";

export interface TooltipProps {
  /** Tooltip content. Falsy → the child renders untouched, with no tooltip. */
  title: React.ReactNode;
  placement?: TooltipPlacement;
  /** Milliseconds of hover before it opens. Default 100. */
  enterDelay?: number;
  /** Accepted for MUI compatibility; adjacent tooltips already open at once. */
  enterNextDelay?: number;
  /** Milliseconds after the pointer leaves before it closes. Default 0. */
  leaveDelay?: number;
  arrow?: boolean;
  /** Close as soon as the pointer leaves the trigger, even onto the tooltip. */
  disableInteractive?: boolean;
  /** Classes for the tooltip bubble. */
  className?: string;
  /** Exactly one element. It must accept a `ref` and spread its props. */
  children: React.ReactElement;
}

type Side = "top" | "bottom" | "left" | "right";
type Align = "start" | "center" | "end";

const PLACEMENT: Record<TooltipPlacement, readonly [Side, Align]> = {
  top: ["top", "center"],
  bottom: ["bottom", "center"],
  left: ["left", "center"],
  right: ["right", "center"],
  "top-start": ["top", "start"],
  "top-end": ["top", "end"],
  "bottom-start": ["bottom", "start"],
  "bottom-end": ["bottom", "end"],
};

/**
 * Optional. Wrap a region (or the app) so that once one tooltip has shown, its
 * neighbours open without waiting. `Tooltip` works without it.
 */
export function TooltipProvider({
  children,
  delay,
  closeDelay,
  timeout,
}: {
  children: React.ReactNode;
  delay?: number;
  closeDelay?: number;
  timeout?: number;
}) {
  return (
    <BaseTooltip.Provider delay={delay} closeDelay={closeDelay} timeout={timeout}>
      {children}
    </BaseTooltip.Provider>
  );
}

export function Tooltip({
  title,
  placement = "bottom",
  enterDelay = 100,
  leaveDelay = 0,
  arrow = false,
  disableInteractive = false,
  className,
  children,
}: TooltipProps) {
  // No title, no machinery: the child is returned as it came.
  if (title === null || title === undefined || title === false || title === "") {
    return children;
  }

  const [side, align] = PLACEMENT[placement];

  /*
   * A disabled button fires no pointer events, so a tooltip attached to it
   * would never open. Only in that case is the child wrapped: the span takes
   * the events and the button underneath is made click-through.
   */
  const childProps = children.props as { disabled?: boolean } | null;
  const trigger =
    childProps && childProps.disabled === true ? (
      <span className="inline-flex cursor-default [&>*]:pointer-events-none">
        {children}
      </span>
    ) : (
      children
    );

  return (
    <BaseTooltip.Root disableHoverablePopup={disableInteractive}>
      <BaseTooltip.Trigger render={trigger} delay={enterDelay} closeDelay={leaveDelay} />
      <BaseTooltip.Portal>
        <BaseTooltip.Positioner
          side={side}
          align={align}
          sideOffset={arrow ? 10 : 14}
          className="z-[1500]"
        >
          <BaseTooltip.Popup
            className={cn(
              "max-w-[300px] origin-(--transform-origin) rounded bg-tooltip px-2 py-1 font-sans text-[0.6875rem] font-medium leading-[1.4] tracking-normal text-white break-words transition-[opacity,scale] duration-150 data-[ending-style]:scale-90 data-[ending-style]:opacity-0 data-[instant]:transition-none data-[starting-style]:scale-90 data-[starting-style]:opacity-0",
              className
            )}
          >
            {arrow ? (
              <BaseTooltip.Arrow className="size-2 rotate-45 bg-tooltip data-[side=bottom]:-top-1 data-[side=left]:-right-1 data-[side=right]:-left-1 data-[side=top]:-bottom-1" />
            ) : null}
            {title}
          </BaseTooltip.Popup>
        </BaseTooltip.Positioner>
      </BaseTooltip.Portal>
    </BaseTooltip.Root>
  );
}
