"use client";
// beui.dev/components/motion/morphing-modal
// Adapted for the native dialog top layer in WebView2 and WebKit. The
// platform owns the backdrop, nested focus containment, and cancel events.
// Keep beUI's panel spring, scroll lock and motion between keyed views.
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { type ReactNode, useLayoutEffect, useRef } from "react";
import { EASE_OUT, SPRING_PANEL } from "@/lib/ease";
import { PresenceGate } from "@/lib/presence-gate";
import { useScrollLock } from "@/lib/scroll-lock";

export interface MorphingModalProps {
  ariaLabel: string;
  onClose: () => void;
  children: ReactNode;
  className?: string;
}

export function MorphingModal({
  onClose,
  children,
  className,
  ariaLabel,
}: MorphingModalProps) {
  const reduce = useReducedMotion();
  const panelRef = useRef<HTMLDialogElement>(null);
  const backdrop = useRef(false);
  // Close before detaching the node so the browser can restore its launcher,
  // including a keyboard-selected history row or a parent settings dialog.
  useLayoutEffect(() => {
    const node = panelRef.current!;
    node.showModal();
    node
      .querySelector<HTMLElement>("[data-initial-focus]")
      ?.focus({ preventScroll: true });
    return () => node.close();
  }, []);
  useScrollLock(true);

  return (
    <dialog
      ref={panelRef}
      className={className}
      aria-label={ariaLabel}
      onCancel={(event) => {
        event.preventDefault();
        event.stopPropagation();
        onClose();
      }}
      onPointerDown={(event) => {
        backdrop.current = event.target === event.currentTarget;
      }}
      onClick={(event) => {
        if (backdrop.current && event.target === event.currentTarget) onClose();
        backdrop.current = false;
      }}
    >
      <motion.section
        initial={reduce ? false : { opacity: 0, y: 10, scale: 0.985 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={reduce ? { duration: 0 } : SPRING_PANEL}
      >
        {children}
      </motion.section>
    </dialog>
  );
}

// Only the body changes pages. The header, controls and their focus stay put.
export function MorphingModalView({
  viewId,
  children,
  className,
}: {
  viewId: string;
  className?: string;
  children: ReactNode;
}) {
  const reduce = useReducedMotion();
  return (
    <AnimatePresence mode="popLayout" initial={false}>
      {/* The motion element is the direct child so popLayout can
                        take its ref and lift the outgoing view out of flow;
                        otherwise both views stack for the exit and the panel
                        briefly grows to their combined height. */}
      <motion.div
        key={viewId}
        data-view={viewId}
        className={className}
        initial={
          reduce ? { opacity: 0 } : { opacity: 0, y: 8, filter: "blur(4px)" }
        }
        animate={
          reduce
            ? {
                opacity: 1,
                transition: {
                  duration: 0,
                  ease: EASE_OUT,
                },
              }
            : {
                opacity: 1,
                y: 0,
                filter: "blur(0px)",
                transition: {
                  duration: 0.24,
                  ease: EASE_OUT,
                },
              }
        }
        exit={
          reduce
            ? {
                opacity: 0,
                transition: {
                  duration: 0,
                  ease: EASE_OUT,
                },
              }
            : {
                opacity: 0,
                y: -8,
                filter: "blur(4px)",
                transition: {
                  duration: 0.16,
                  ease: EASE_OUT,
                },
              }
        }
      >
        <PresenceGate>
          {({ isPresent: viewPresent }) => (
            // The outgoing view stays for its exit; inert keeps
            // the trap and assistive technology on the incoming one.
            <div inert={!viewPresent}>{children}</div>
          )}
        </PresenceGate>
      </motion.div>
    </AnimatePresence>
  );
}
