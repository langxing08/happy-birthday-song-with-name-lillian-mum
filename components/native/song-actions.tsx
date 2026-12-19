"use client";

// The song tools' shared actions: the lyric text file, the file download and
// the share control. Presentational and side-effect helpers only — the tools
// own their audio. Every word comes from lib/ui-strings.ts.

import { useEffect, useRef, useState } from "react";
import type { UiStrings } from "../../lib/ui-strings";
import { formatMessage } from "../../lib/ui-strings";
import { track } from "../../lib/shipsite-events";

/** The lyric sheet as a plain text file: the dedication, the lines, the footer. */
export function lyricText(t: UiStrings, lines: readonly string[], dedication?: string): string {
  const body = dedication ? [dedication, "", ...lines] : [...lines];
  return [...body, "", t.lyricsFooter].join("\n");
}

/** Hand a blob to the visitor as a download of the given name. */
export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}

/**
 * Share the song: the Web Share sheet when the browser has one, a copied
 * link otherwise. The link carries the name only because the visitor chose
 * to share it — the tool itself never sends the name anywhere.
 */
export async function shareSong(t: UiStrings, name: string, extra: Record<string, string>): Promise<"shared" | "copied" | null> {
  const params = new URLSearchParams({ name, ...extra });
  const url = `${window.location.origin}${window.location.pathname}?${params.toString()}`;
  const text = formatMessage(t.shareText, { name });
  try {
    if (typeof navigator.share === "function") {
      await navigator.share({ title: document.title, text, url });
      return "shared";
    }
  } catch {
    // The visitor dismissed the sheet, or the browser refused it — fall through to the copy.
  }
  try {
    await navigator.clipboard.writeText(`${text} ${url}`);
    return "copied";
  } catch {
    return null;
  }
}

/** The share control: label flips to the copied words for a moment. */
export function ShareButton({ t, name, extra, className }: { t: UiStrings; name: string; extra?: Record<string, string>; className?: string }) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<number | null>(null);
  useEffect(() => () => { if (timer.current) window.clearTimeout(timer.current); }, []);
  const share = async () => {
    const via = await shareSong(t, name, extra ?? {});
    if (via === "copied" || via === "shared") {
      setCopied(true);
      track("share", { capability: extra?.capability ?? "song" });
      if (timer.current) window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setCopied(false), 2200);
    }
  };
  return (
    <button type="button" className={`ss-secondary${className ? ` ${className}` : ""}`} onClick={() => void share()}>
      {copied ? t.shareCopied : t.share}
    </button>
  );
}
