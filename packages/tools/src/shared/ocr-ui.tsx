"use client";

import { Alert, Button } from "@toolwright/ui";
import { longOcrNote, stoppedNote } from "@toolwright/core/ocr";
import { pluralize } from "./format";
import type { OcrProgress } from "./ocr-client";

/** Under the run button of a tool that may read many pages. */
export function LongOcrNote({ pages }: { pages: number | undefined }) {
  const note = pages ? longOcrNote(pages) : null;
  return note ? <Alert tone="info">{note}</Alert> : null;
}

/** Cancel throws the run away. Once a page is finished, a second button keeps what there is. */
export function OcrStopButtons({ progress, onCancel, onFinish }: { progress: OcrProgress | null; onCancel: () => void; onFinish: () => void }) {
  if (!progress) return null;
  return (
    <>
      <Button variant="outline" onClick={onCancel}>
        Cancel
      </Button>
      {progress.finished ? (
        <Button variant="outline" onClick={onFinish}>
          Stop and keep {pluralize(progress.finished, "page")}
        </Button>
      ) : null}
    </>
  );
}

/** Over a result that does not reach the last page. */
export function StoppedNote({ done, total, problem }: { done: number; total: number; problem?: string }) {
  return done < total ? <Alert tone="warning">{stoppedNote(done, total, problem)}</Alert> : null;
}
