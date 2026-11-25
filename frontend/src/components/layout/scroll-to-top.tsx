import { useLayoutEffect, useRef } from "react";
import { useLocation } from "react-router-dom";

/**
 * Scroll to the top for normal route changes. Switching between a token's
 * Overview, Contract & source and Catalog activity tabs keeps the current
 * scroll position so the shared token workspace does not jump or flicker.
 */
export function ScrollToTop() {
  const { pathname } = useLocation();
  const previousPathname = useRef(pathname);

  useLayoutEffect(() => {
    const tokenRoute = /^\/tokens\/([^/]+)(?:\/(?:activity|contract))?\/?$/;
    const previousMatch = previousPathname.current.match(tokenRoute);
    const currentMatch = pathname.match(tokenRoute);
    const switchingTokenTab =
      !!previousMatch &&
      !!currentMatch &&
      previousMatch[1] === currentMatch[1];

    if (!switchingTokenTab) {
      window.scrollTo({ top: 0, left: 0, behavior: "instant" });
    }

    previousPathname.current = pathname;
  }, [pathname]);

  return null;
}
