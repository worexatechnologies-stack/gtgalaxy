"use client";

import * as React from "react";
import { usePathname } from "next/navigation";
import Lenis from "lenis";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

gsap.registerPlugin(ScrollTrigger);

function isInsideScrollableContainer(node: Element): boolean {
  let current: Element | null = node;
  while (current && current !== document.body && current !== document.documentElement) {
    const style = window.getComputedStyle(current);
    const overflowY = style.overflowY;
    if (
      (overflowY === "auto" || overflowY === "scroll" || overflowY === "overlay") &&
      current.scrollHeight > current.clientHeight + 2
    ) {
      return true;
    }
    current = current.parentElement;
  }
  return false;
}

export function SmoothScrollProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const lenisRef = React.useRef<Lenis | null>(null);

  React.useEffect(() => {
    const prefersReducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)"
    ).matches;
    if (prefersReducedMotion) return;

    const lenis = new Lenis({
      duration: 0.9,
      easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
      smoothWheel: true,
      autoResize: true,
      wheelMultiplier: 1.0,
      touchMultiplier: 1.1,
      prevent: (node) => {
        if (!(node instanceof Element)) return false;
        // Keep WebGL 3D OrbitControls, modals, dropdowns, tables, and inner scroll boxes native
        if (
          node.closest(
            'canvas, [role="dialog"], [data-lenis-prevent], [data-scroll-native], .gt-scroll, textarea, select, iframe'
          )
        ) {
          return true;
        }
        return isInsideScrollableContainer(node);
      },
    });
    lenisRef.current = lenis;

    const onScroll = () => ScrollTrigger.update();
    lenis.on("scroll", onScroll);

    const tick = (time: number) => {
      lenis.raf(time * 1000);
    };
    gsap.ticker.add(tick);
    gsap.ticker.lagSmoothing(0);

    // Throttle scroll-bound recalculations via rAF to prevent stutter during pagination/tab switches
    let resizeRaf = 0;
    const scheduleResize = () => {
      if (resizeRaf) return;
      resizeRaf = window.requestAnimationFrame(() => {
        resizeRaf = 0;
        lenis.resize();
        ScrollTrigger.refresh();
      });
    };
    const resizeObserver = new ResizeObserver(scheduleResize);
    resizeObserver.observe(document.body);

    // Only pause Lenis while a visible modal dialog is actually open
    const syncDialogLock = () => {
      const dialogs = document.querySelectorAll('[role="dialog"][aria-modal="true"]');
      const hasVisibleDialog = Array.from(dialogs).some(
        (el) => el instanceof HTMLElement && el.getClientRects().length > 0
      );
      if (hasVisibleDialog) {
        lenis.stop();
      } else {
        lenis.start();
        scheduleResize();
      }
    };
    const observer = new MutationObserver(syncDialogLock);
    observer.observe(document.body, { childList: true, subtree: true });

    return () => {
      if (resizeRaf) window.cancelAnimationFrame(resizeRaf);
      observer.disconnect();
      resizeObserver.disconnect();
      lenis.off("scroll", onScroll);
      gsap.ticker.remove(tick);
      lenis.destroy();
      lenisRef.current = null;
    };
  }, []);

  // Ensure scrolling is always unlocked, reset to top, and gently reveal content on route change
  React.useEffect(() => {
    const prefersReducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)"
    ).matches;
    const lenis = lenisRef.current;
    if (lenis) {
      lenis.start();
      lenis.scrollTo(0, { immediate: true });
      lenis.resize();
    } else {
      window.scrollTo(0, 0);
    }

    if (prefersReducedMotion) return;

    const target = document.querySelector("main");
    if (!target) return;
    const tween = gsap.fromTo(
      target,
      { opacity: 0.94, y: 8 },
      {
        opacity: 1,
        y: 0,
        duration: 0.3,
        ease: "power2.out",
        clearProps: "transform,opacity",
      }
    );
    const refreshTimer = window.setTimeout(() => {
      lenisRef.current?.resize();
      ScrollTrigger.refresh();
    }, 250);
    return () => {
      window.clearTimeout(refreshTimer);
      tween.kill();
    };
  }, [pathname]);

  return <>{children}</>;
}
