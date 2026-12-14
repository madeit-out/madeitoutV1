import { useEffect } from "react";

const SUFFIX = "Made It Out";

// Gives each route its own tab title, which screen readers announce on navigation.
export default function usePageTitle(title) {
  useEffect(() => {
    document.title = title ? `${title} · ${SUFFIX}` : `${SUFFIX}: group trips, planned together`;
  }, [title]);
}
