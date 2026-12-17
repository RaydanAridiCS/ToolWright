"use client";

import { useEffect, useRef } from "react";
import { Alert } from "./display";
import { Button } from "./button";

/**
 * Asks before a big file is read into memory. The text comes from `checkOpenSize` in core, which also decides when to ask.
 * "Choose another file" opens the picker of the nearest drop zone, so it sits next to the zone it belongs to.
 */
export function BigFileWarning({ message, onContinue, onCancel }: { message: string; onContinue: () => void; onCancel: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  // On a phone the drop zone can fill the screen, and the question would open below it.
  useEffect(() => {
    box.current?.scrollIntoView?.({ block: "nearest" }); // in braces: newer browsers return a Promise, which React would take for a cleanup
  }, []);
  const chooseAnother = () => {
    const inputs = [...document.querySelectorAll<HTMLInputElement>('input[type="file"]:not(:disabled)')];
    const before = inputs.filter((input) => box.current && input.compareDocumentPosition(box.current) & Node.DOCUMENT_POSITION_FOLLOWING);
    onCancel();
    (before.at(-1) ?? inputs[0])?.click();
  };
  return (
    <div ref={box}>
      <Alert tone="warning">
        <p>{message}</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button size="sm" variant="outline" onClick={onContinue}>
            Continue anyway
          </Button>
          <Button size="sm" variant="outline" onClick={chooseAnother}>
            Choose another file
          </Button>
        </div>
      </Alert>
    </div>
  );
}
