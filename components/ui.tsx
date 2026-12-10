"use client";

import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ButtonHTMLAttributes,
  type ComponentProps,
  type ReactNode,
} from "react";
import Link from "next/link";
import { X } from "lucide-react";

const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");
export { cx };

/* ---------------------------------------------------------------- Button */

type Variant = "primary" | "secondary" | "ghost" | "danger";
type Size = "sm" | "md" | "lg";

const VARIANTS: Record<Variant, string> = {
  primary:
    "bg-pen text-white hover:bg-pen-dark active:translate-y-px shadow-[inset_0_-1px_0_rgb(0_0_0/0.2)] disabled:bg-ink-3",
  secondary:
    "bg-sheet text-ink border border-rule-strong hover:border-ink-3 hover:bg-desk/40 active:translate-y-px disabled:text-ink-3",
  ghost: "text-ink-2 hover:text-ink hover:bg-ink/[0.06] disabled:text-ink-3",
  danger: "bg-red text-white hover:brightness-95 active:translate-y-px",
};
const SIZES: Record<Size, string> = {
  sm: "h-8 px-3 text-sm gap-1.5",
  md: "h-10 px-4 text-sm gap-2",
  lg: "h-12 px-5 text-base gap-2",
};

export function buttonClass(variant: Variant = "secondary", size: Size = "md", extra?: string) {
  return cx(
    "inline-flex items-center justify-center rounded-control font-semibold whitespace-nowrap select-none transition-[background-color,border-color,color,transform] duration-100",
    VARIANTS[variant],
    SIZES[size],
    extra,
  );
}

export function Button({
  variant = "secondary",
  size = "md",
  className,
  type = "button",
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: Size }) {
  return <button type={type} className={buttonClass(variant, size, className)} {...rest} />;
}

/** A link that looks like a button. Server pages use this: they can't call buttonClass, which lives in this client module. */
export function ButtonLink({
  variant = "secondary",
  size = "md",
  className,
  ...rest
}: ComponentProps<typeof Link> & { variant?: Variant; size?: Size }) {
  return <Link className={buttonClass(variant, size, className)} {...rest} />;
}

export function IconButton({
  label,
  className,
  children,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={cx(
        "inline-grid size-8 place-items-center rounded-control text-ink-2 transition-colors hover:bg-ink/[0.07] hover:text-ink",
        className,
      )}
      {...rest}
    >
      {children}
    </button>
  );
}

/* ---------------------------------------------------------------- Logo */

/**
 * The app's mark, cropped to the drawing. app/icon.svg is the same drawing, square; app/favicon.ico,
 * app/apple-icon.png and the Android icons in public/images are it as images.
 */
export function LogoMark({ className = "h-7 w-auto" }: { className?: string }) {
  return (
    <svg viewBox="90 53 836 914" fill="none" className={className} aria-hidden="true">
      <path
        d="M206.2 54.8H633.2C817.7 54.8 908.6 167.7 908.6 366C908.6 525.8 837 624.9 737.9 663.5L925.2 963.7H721.3L550.6 680H382.5V963.7H206.2ZM382.5 244.8V498.2H616.7C699.3 498.2 735.1 448.6 735.1 371.5C735.1 294.4 699.3 244.8 616.7 244.8Z"
        fill="#2055BF"
        fillRule="evenodd"
      />
      <path
        d="M153.9 338.5H374.3L506.5 470.7V903.1A44.1 44.1 0 0 1 462.4 947.2H153.9A44.1 44.1 0 0 1 109.8 903.1V382.5A44.1 44.1 0 0 1 153.9 338.5Z"
        fill="#fff"
        stroke="#2055BF"
        strokeWidth="35.8"
        strokeLinejoin="round"
      />
      <path d="M374.3 338.5V432.1A38.6 38.6 0 0 0 412.8 470.7H506.5Z" fill="#28C4E4" stroke="#2055BF" strokeWidth="35.8" strokeLinejoin="round" />
      <path d="M187 605.7H429.4M187 693.8H429.4M187 781.9H346.7" stroke="#2055BF" strokeWidth="35.8" strokeLinecap="round" />
    </svg>
  );
}

export function Logo({ className }: { className?: string }) {
  return (
    <span className={cx("inline-flex items-center gap-2 text-ink", className)}>
      <LogoMark />
      <span className="display-semi whitespace-nowrap text-lg leading-none">Resume Room</span>
    </span>
  );
}

/* ---------------------------------------------------------------- Dialog */

export function Dialog({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  width = "36rem",
  variant = "modal",
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  description?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  width?: string;
  variant?: "modal" | "drawer";
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  // Next.js keeps hidden routes mounted (Activity). Close transient dialogs when the page is hidden.
  useLayoutEffect(() => {
    const d = ref.current;
    return () => {
      if (d?.open) {
        d.close();
        onCloseRef.current();
      }
    };
  }, []);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      className={cx("modal", variant === "drawer" && "drawer")}
      style={{ ["--modal-w" as string]: width }}
      onClose={() => open && onClose()}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      {open && (
        <div className={cx("flex flex-col", variant === "drawer" ? "h-full" : "max-h-[inherit]")}>
          <div className="flex items-start gap-4 px-6 pt-5 pb-4">
            <div className="min-w-0 flex-1">
              <h2 id={titleId} className="display-semi text-xl">
                {title}
              </h2>
              {description && <p className="mt-1 text-sm text-ink-2">{description}</p>}
            </div>
            <IconButton label="Close" onClick={onClose} className="-mr-2">
              <X className="size-4.5" />
            </IconButton>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-6 pb-6">{children}</div>
          {footer && (
            <div className="flex flex-wrap items-center justify-end gap-2 border-t border-rule bg-desk/40 px-6 py-3.5 rounded-b-panel">
              {footer}
            </div>
          )}
        </div>
      )}
    </dialog>
  );
}

/* ---------------------------------------------------------------- Confirm */

/** Asks before an action that's hard to undo. The confirm button names the action. */
export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  children,
  confirmLabel,
  danger = false,
}: {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  children: ReactNode;
  confirmLabel: string;
  danger?: boolean;
}) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={title}
      width="28rem"
      footer={
        <>
          <Button onClick={onClose} autoFocus>
            Cancel
          </Button>
          <Button
            variant={danger ? "danger" : "primary"}
            onClick={() => {
              onConfirm();
              onClose();
            }}
          >
            {confirmLabel}
          </Button>
        </>
      }
    >
      <div className="text-ink-2">{children}</div>
    </Dialog>
  );
}

/* ---------------------------------------------------------------- Menu */

export type MenuItem =
  | { label: string; onSelect: () => void; icon?: ReactNode; danger?: boolean; hint?: string }
  | "divider";

export function Menu({
  trigger,
  items,
  align = "end",
  label,
}: {
  trigger: (props: { onClick: () => void; "aria-expanded": boolean; "aria-haspopup": "menu"; id: string }) => ReactNode;
  items: MenuItem[];
  align?: "start" | "end";
  label: string;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const id = useId();

  useLayoutEffect(() => () => setOpen(false), []);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        root.current?.querySelector<HTMLElement>(`[id="${id}"]`)?.focus();
      }
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    root.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, id]);

  const onListKey = (e: React.KeyboardEvent) => {
    const els = [...(root.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])];
    const i = els.indexOf(document.activeElement as HTMLElement);
    if (e.key === "ArrowDown") els[(i + 1) % els.length]?.focus();
    else if (e.key === "ArrowUp") els[(i - 1 + els.length) % els.length]?.focus();
    else if (e.key === "Tab") setOpen(false);
    else return;
    e.preventDefault();
  };

  return (
    <div ref={root} className="relative">
      {trigger({ onClick: () => setOpen((o) => !o), "aria-expanded": open, "aria-haspopup": "menu", id })}
      {open && (
        <div
          role="menu"
          aria-label={label}
          onKeyDown={onListKey}
          className={cx(
            "absolute top-full z-40 mt-1.5 min-w-52 rounded-[8px] border border-rule bg-sheet p-1 shadow-float",
            align === "end" ? "right-0" : "left-0",
          )}
        >
          {items.map((it, idx) =>
            it === "divider" ? (
              <div key={idx} className="my-1 h-px bg-rule" />
            ) : (
              <button
                key={idx}
                role="menuitem"
                tabIndex={-1}
                onClick={() => {
                  setOpen(false);
                  it.onSelect();
                }}
                className={cx(
                  "flex w-full items-center gap-2.5 rounded-[5px] px-2.5 py-2 text-left text-sm outline-none hover:bg-desk focus-visible:bg-desk",
                  it.danger ? "text-red" : "text-ink",
                )}
              >
                {it.icon && <span className="text-ink-3 [&>svg]:size-4">{it.icon}</span>}
                <span className="flex-1 whitespace-nowrap">{it.label}</span>
                {it.hint && <span className="text-xs text-ink-3">{it.hint}</span>}
              </button>
            ),
          )}
        </div>
      )}
    </div>
  );
}

/* ---------------------------------------------------------------- Toast */

type Toast = { id: number; message: string; action?: { label: string; run: () => void } };
let toasts: Toast[] = [];
const toastListeners = new Set<() => void>();
let toastSeq = 0;

export function toast(message: string, action?: Toast["action"]) {
  const t = { id: ++toastSeq, message, action };
  toasts = [...toasts.slice(-2), t];
  toastListeners.forEach((l) => l());
  setTimeout(() => dismiss(t.id), action ? 7000 : 4000);
}

function dismiss(id: number) {
  toasts = toasts.filter((t) => t.id !== id);
  toastListeners.forEach((l) => l());
}

const emptyToasts: Toast[] = [];

export function Toaster() {
  const list = useSyncExternalStore(
    (l) => {
      toastListeners.add(l);
      return () => toastListeners.delete(l);
    },
    () => toasts,
    () => emptyToasts,
  );
  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 bottom-5 z-50 flex flex-col items-center gap-2 px-4"
    >
      {list.map((t) => (
        <div
          key={t.id}
          className="pointer-events-auto flex items-center gap-4 rounded-[8px] bg-ink py-2.5 pr-2.5 pl-4 text-sm text-white shadow-float animate-[toast-in_200ms_ease-out]"
        >
          <span>{t.message}</span>
          {t.action && (
            <button
              className="rounded-[5px] px-2 py-1 font-semibold text-hl hover:bg-white/10"
              onClick={() => {
                t.action!.run();
                dismiss(t.id);
              }}
            >
              {t.action.label}
            </button>
          )}
          {!t.action && <span className="w-1" />}
        </div>
      ))}
    </div>
  );
}

/* ---------------------------------------------------------------- Field */

export function Field({
  label,
  hint,
  error,
  children,
  className,
}: {
  label: string;
  hint?: ReactNode;
  error?: string;
  children: (props: { id: string; "aria-describedby"?: string; "aria-invalid"?: boolean }) => ReactNode;
  className?: string;
}) {
  const id = useId();
  const descId = `${id}-desc`;
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1.5 block text-sm font-semibold">
        {label}
      </label>
      {children({ id, "aria-describedby": hint || error ? descId : undefined, "aria-invalid": !!error || undefined })}
      {(error || hint) && (
        <p id={descId} className={cx("mt-1.5 text-sm", error ? "text-red" : "text-ink-2")}>
          {error || hint}
        </p>
      )}
    </div>
  );
}

/* ---------------------------------------------------------------- Segmented */

/** A row of choices, one picked, like a radio group. */
export function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex items-center gap-2">
      <span className="text-ink-2">{label}</span>
      <div className="inline-flex rounded-control bg-desk-2 p-0.5">
        {options.map((o) => (
          <button
            key={o.value}
            role="radio"
            aria-checked={value === o.value}
            onClick={() => onChange(o.value)}
            className={cx(
              "rounded-[4px] px-2.5 py-1 font-semibold transition-colors",
              value === o.value ? "bg-sheet text-ink shadow-sm" : "text-ink-2 hover:text-ink",
            )}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}
