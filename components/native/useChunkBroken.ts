"use client";

import { useEffect, useState } from "react";

/**
 * A background update replaced the hashed files this open tab loaded (a
 * chunk error). PageRenderer's script never reloads a tab the visitor has
 * already worked in — that would throw away their file, edits and result —
 * so it announces `shipsite:chunk-failed` instead, and the tool shows a
 * visible error and lets the visitor retry in place.
 */
export function useChunkBroken(): boolean {
  const [broken, setBroken] = useState(false);
  useEffect(() => {
    const onFail = () => setBroken(true);
    window.addEventListener("shipsite:chunk-failed", onFail);
    return () => window.removeEventListener("shipsite:chunk-failed", onFail);
  }, []);
  return broken;
}
