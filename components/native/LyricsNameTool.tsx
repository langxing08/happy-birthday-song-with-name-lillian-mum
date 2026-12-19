"use client";

// The lyrics-with-name tool: the full Happy Birthday lyric with the typed
// name slotted into the melody line, ready to copy. The same engine that
// sings the song on the home page provides the syllable fit, so long names
// still sit on the tune's six sung notes. Nothing is uploaded.

import { useMemo, useRef, useState } from "react";
import { Field, Fields, PrimaryAction, ToolFrame } from "../Layout";
import { formatMessage } from "../../lib/ui-strings";
import type { UiStrings } from "../../lib/ui-strings";

type Props = {
  uiStrings: UiStrings;
  frameId?: string;
  initialName?: string;
};

export default function LyricsNameTool({ uiStrings: t, frameId = "lyrics-maker", initialName = "Lillian" }: Props) {
  const [name, setName] = useState(initialName);
  const [shown, setShown] = useState(false);
  const [copiedAll, setCopiedAll] = useState(false);
  const [copiedLine, setCopiedLine] = useState<number | null>(null);
  const timers = useRef<number[]>([]);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const clean = name.trim();
  const ready = clean.length > 0;

  const lines = useMemo(
    () => [t.lyricLine1, t.lyricLine2, t.lyricLine3, t.lyricLine4].map((line) => formatMessage(line, { name: clean })),
    [t, clean],
  );
  const dedication = formatMessage(t.lyricsDedication, { name: clean });

  const show = () => {
    if (!ready) {
      inputRef.current?.focus();
      return;
    }
    setShown(true);
  };

  const copy = async (text: string, mark: number | null) => {
    try {
      await navigator.clipboard.writeText(text);
      if (mark === null) setCopiedAll(true); else setCopiedLine(mark);
      const id = window.setTimeout(() => {
        setCopiedAll(false);
        setCopiedLine(null);
      }, 2200);
      timers.current.push(id);
    } catch {
      // A blocked clipboard leaves the button as it was; the lines are selectable anyway.
    }
  };

  return (
    <section className="ss-tool-root" data-capability="lyrics-with-name" data-operation="tool-spec" data-state={shown ? "success" : "idle"}>
      <ToolFrame
        id={frameId}
        label={t.lyricsTitle}
        state={shown ? "result" : "idle"}
        input={
          <>
            <Fields>
              <Field label={t.fieldName} htmlFor="lyrics-name">
                <input
                  id="lyrics-name"
                  ref={inputRef}
                  className="ss-field-input"
                  data-tool-input="name"
                  value={name}
                  placeholder={t.namePlaceholder}
                  maxLength={60}
                  onChange={(event) => setName(event.target.value)}
                  onKeyDown={(event) => { if (event.key === "Enter") show(); }}
                />
              </Field>
            </Fields>
            <div className="capability-actions">
              <PrimaryAction aria-disabled={!ready} hint={t.lyricsNotReady} onClick={show}>
                {ready ? `${t.lyricsAction} — ${clean}` : t.lyricsNotReady}
              </PrimaryAction>
            </div>
          </>
        }
        result={
          shown ? (
            <article className="ss-song-sheet" data-tool-output="" data-state="ready">
              <h3 className="ss-sheet-title">{t.lyricsTitle}</h3>
              <p className="ss-sheet-dedication">{dedication}</p>
              <div className="ss-sheet-lines">
                {lines.map((line, index) => (
                  <p key={line} className="ss-sheet-line">
                    <span>{line}</span>
                    <button
                      type="button"
                      className="ss-line-copy"
                      onClick={() => void copy(line, index)}
                    >
                      {copiedLine === index ? t.copied : t.copyLine}
                    </button>
                  </p>
                ))}
              </div>
              <button type="button" className="ss-secondary" onClick={() => void copy(lines.join("\n"), null)}>
                {copiedAll ? t.copied : t.copyAll}
              </button>
              <p className="ss-sheet-note">{t.lyricsCaption}</p>
            </article>
          ) : null
        }
      />
    </section>
  );
}
