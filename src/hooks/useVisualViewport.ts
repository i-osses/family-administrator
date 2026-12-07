"use client";

import { useEffect, useState } from "react";

export interface VisualViewportState {
  height: number | null;
  offsetTop: number;
  isMobile: boolean;
}

/**
 * Tracks window.visualViewport height and offsetTop so full-screen mobile
 * modals resize cleanly above the iOS Safari / Chrome virtual keyboard without
 * letting the sticky header scroll off-screen.
 */
export function useVisualViewport(active = true): VisualViewportState {
  const [state, setState] = useState<VisualViewportState>({
    height: null,
    offsetTop: 0,
    isMobile: false,
  });

  useEffect(() => {
    if (!active || typeof window === "undefined") return;

    const update = () => {
      const vv = window.visualViewport;
      const width = vv ? vv.width : window.innerWidth;
      const height = Math.round(vv ? vv.height : window.innerHeight);
      const offsetTop = Math.round(vv ? vv.offsetTop : 0);
      const isMobile = width < 640;

      // Force iOS Safari/Chrome document scroll back to top so sticky modal headers stay pinned
      if (isMobile && (window.scrollY !== 0 || window.scrollX !== 0)) {
        window.scrollTo(0, 0);
      }

      setState((prev) =>
        prev.height === height &&
        prev.offsetTop === offsetTop &&
        prev.isMobile === isMobile
          ? prev
          : { height, offsetTop, isMobile }
      );
    };

    const initTimer = window.setTimeout(update, 0);
    const vv = window.visualViewport;

    vv?.addEventListener("resize", update);
    vv?.addEventListener("scroll", update);
    window.addEventListener("resize", update);

    return () => {
      window.clearTimeout(initTimer);
      vv?.removeEventListener("resize", update);
      vv?.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, [active]);

  return state;
}
