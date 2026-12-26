"use client";

import { useEffect } from "react";

export function useKeyboardShortcut(
  key: string,
  handler: (event: KeyboardEvent) => void,
  options?: { metaOrCtrl?: boolean }
) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const modifierOk = options?.metaOrCtrl
        ? event.metaKey || event.ctrlKey
        : true;
      if (modifierOk && event.key.toLowerCase() === key.toLowerCase()) {
        handler(event);
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [key, handler, options?.metaOrCtrl]);
}
