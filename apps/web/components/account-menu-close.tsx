"use client";

import { useEffect, useRef } from "react";

/**
 * Closes the account menu when one of its links is followed. Links in the
 * app navigate without reloading the page, so the popover would otherwise
 * stay open over the new page.
 */
export function CloseOnLink() {
  const marker = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const menu = marker.current?.closest<HTMLElement>("[popover]");
    if (!menu) return;
    const close = (event: MouseEvent) => {
      if (event.target instanceof Element && event.target.closest("a[href]"))
        menu.hidePopover();
    };
    menu.addEventListener("click", close);
    return () => menu.removeEventListener("click", close);
  }, []);
  return <span ref={marker} hidden />;
}
