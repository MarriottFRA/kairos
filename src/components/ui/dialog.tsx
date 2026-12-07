import * as React from "react";
import { Dialog as BaseDialog } from "@base-ui/react/dialog";
import { cn } from "./cn";
import { Button, type ButtonColor } from "./button";

export type DialogCloseReason = "backdropClick" | "escapeKeyDown";
export type DialogMaxWidth = "xs" | "sm" | "md" | "lg" | "xl" | false;

export interface DialogProps
  extends Omit<React.HTMLAttributes<HTMLDivElement>, "title"> {
  open: boolean;
  /**
   * Called when the user presses Escape or clicks the backdrop. The dialog is
   * controlled: it stays open until `open` turns false, so ignoring a reason
   * here (or passing no handler) keeps it open.
   */
  onClose?: (event?: Event, reason?: DialogCloseReason) => void;
  maxWidth?: DialogMaxWidth;
  /** Stretch to `maxWidth` instead of hugging the content. */
  fullWidth?: boolean;
  fullScreen?: boolean;
  /** Classes for the paper. `className` is the same thing; both are merged. */
  paperClassName?: string;
  /** Keep the content in the DOM while closed. */
  keepMounted?: boolean;
  ref?: React.Ref<HTMLDivElement>;
}

const MAX_WIDTH: Record<Exclude<DialogMaxWidth, false>, string> = {
  xs: "max-w-[444px]",
  sm: "max-w-[600px]",
  md: "max-w-[900px]",
  lg: "max-w-[1200px]",
  xl: "max-w-[1536px]",
};

export function Dialog({
  open,
  onClose,
  maxWidth = "sm",
  fullWidth = false,
  fullScreen = false,
  paperClassName,
  keepMounted = false,
  className,
  children,
  ref,
  ...rest
}: DialogProps) {
  // MUI focuses the paper, not the first button inside it. An `autoFocus`
  // field in the content still wins: focus already inside is left alone.
  const popupRef = React.useRef<HTMLDivElement | null>(null);
  const setPopupRef = React.useCallback(
    (node: HTMLDivElement | null) => {
      popupRef.current = node;
      if (typeof ref === "function") ref(node);
      else if (ref) (ref as React.RefObject<HTMLDivElement | null>).current = node;
    },
    [ref]
  );

  const handleOpenChange = React.useCallback(
    (nextOpen: boolean, details: BaseDialog.Root.ChangeEventDetails) => {
      if (nextOpen) return;
      const reason: DialogCloseReason | undefined =
        details.reason === "escape-key"
          ? "escapeKeyDown"
          : details.reason === "outside-press"
            ? "backdropClick"
            : undefined;
      onClose?.(details.event, reason);
    },
    [onClose]
  );

  return (
    <BaseDialog.Root open={open} onOpenChange={handleOpenChange}>
      <BaseDialog.Portal keepMounted={keepMounted}>
        <BaseDialog.Backdrop className="fixed inset-0 z-[1300] bg-backdrop transition-opacity duration-200 data-[ending-style]:opacity-0 data-[starting-style]:opacity-0" />
        <BaseDialog.Viewport
          className={cn(
            "fixed inset-0 z-[1300] flex items-center justify-center outline-none",
            keepMounted && "data-[closed]:pointer-events-none"
          )}
        >
          <BaseDialog.Popup
            ref={setPopupRef}
            initialFocus={popupRef}
            className={cn(
              "relative flex flex-col overflow-y-auto bg-paper text-fg outline-none transition-opacity duration-200 data-[ending-style]:opacity-0 data-[starting-style]:opacity-0",
              fullScreen
                ? "m-0 h-full max-h-none w-full max-w-none rounded-none"
                : [
                    "m-8 max-h-[calc(100%-64px)] rounded shadow-e24",
                    maxWidth ? MAX_WIDTH[maxWidth] : "max-w-[calc(100%-64px)]",
                    fullWidth && "w-[calc(100%-64px)]",
                  ],
              paperClassName,
              className
            )}
            {...rest}
          >
            {children}
          </BaseDialog.Popup>
        </BaseDialog.Viewport>
      </BaseDialog.Portal>
    </BaseDialog.Root>
  );
}

/* ── Parts ──────────────────────────────────────────────────────────────── */

export interface DialogTitleProps extends React.HTMLAttributes<HTMLHeadingElement> {
  ref?: React.Ref<HTMLHeadingElement>;
}

export function DialogTitle({ className, ref, ...rest }: DialogTitleProps) {
  return (
    <BaseDialog.Title
      ref={ref}
      data-dialog-title=""
      className={cn("m-0 flex-none px-6 py-4 text-h6", className)}
      {...rest}
    />
  );
}

export interface DialogContentProps extends React.HTMLAttributes<HTMLDivElement> {
  /** Hairlines above and below, as a scrolling body between title and actions. */
  dividers?: boolean;
  ref?: React.Ref<HTMLDivElement>;
}

export function DialogContent({
  dividers = false,
  className,
  ref,
  ...rest
}: DialogContentProps) {
  return (
    <div
      ref={ref}
      className={cn(
        "flex-auto overflow-y-auto px-6",
        dividers
          ? "border-y border-solid border-line py-4"
          : "py-5 [[data-dialog-title]+&]:pt-0",
        className
      )}
      {...rest}
    />
  );
}

export interface DialogContentTextProps
  extends React.HTMLAttributes<HTMLParagraphElement> {
  ref?: React.Ref<HTMLParagraphElement>;
}

export function DialogContentText({ className, ref, ...rest }: DialogContentTextProps) {
  return <p ref={ref} className={cn("m-0 text-body1 text-muted", className)} {...rest} />;
}

export interface DialogActionsProps extends React.HTMLAttributes<HTMLDivElement> {
  ref?: React.Ref<HTMLDivElement>;
}

export function DialogActions({ className, ref, ...rest }: DialogActionsProps) {
  return (
    <div
      ref={ref}
      className={cn("flex flex-none items-center justify-end gap-2 p-2", className)}
      {...rest}
    />
  );
}

/* ── ConfirmDialog ──────────────────────────────────────────────────────── */

export interface ConfirmDialogProps {
  open: boolean;
  title: React.ReactNode;
  /** The body. Strings are wrapped in DialogContentText. */
  children?: React.ReactNode;
  confirmLabel?: React.ReactNode;
  cancelLabel?: React.ReactNode;
  confirmColor?: ButtonColor;
  onConfirm: () => void;
  onCancel: () => void;
  /** Spinner on the confirm button; both buttons disabled; Escape ignored. */
  loading?: boolean;
  maxWidth?: DialogMaxWidth;
  className?: string;
}

export function ConfirmDialog({
  open,
  title,
  children,
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  confirmColor = "primary",
  onConfirm,
  onCancel,
  loading = false,
  maxWidth = "xs",
  className,
}: ConfirmDialogProps) {
  const handleClose = React.useCallback(() => {
    if (!loading) onCancel();
  }, [loading, onCancel]);

  return (
    <Dialog
      open={open}
      onClose={handleClose}
      maxWidth={maxWidth}
      fullWidth
      className={className}
    >
      <DialogTitle>{title}</DialogTitle>
      {children !== undefined && children !== null && children !== false ? (
        <DialogContent>
          {typeof children === "string" ? (
            <DialogContentText>{children}</DialogContentText>
          ) : (
            children
          )}
        </DialogContent>
      ) : null}
      <DialogActions>
        <Button onClick={onCancel} disabled={loading}>
          {cancelLabel}
        </Button>
        <Button
          onClick={onConfirm}
          loading={loading}
          color={confirmColor}
          variant="contained"
        >
          {confirmLabel}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
