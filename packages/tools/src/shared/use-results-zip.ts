"use client";

import { useEffect, useState } from "react";
import { errorMessage } from "./format";
import { zipResults } from "./zip";

/**
 * Keeps a ZIP of two or more results ready to download. `results` must be the same array until they change; give null while
 * they are still being made.
 */
export function useResultsZip(results: readonly { name: string; blob: Blob }[] | null): { zip: Blob | null; problem: string | null } {
  const [state, setState] = useState<{ zip: Blob | null; problem: string | null }>({ zip: null, problem: null });
  useEffect(() => {
    setState({ zip: null, problem: null });
    if (!results || results.length < 2) return;
    let cancelled = false;
    zipResults(results).then(
      (zip) => !cancelled && setState({ zip, problem: null }),
      (err) => !cancelled && setState({ zip: null, problem: errorMessage(err, "The ZIP could not be made. Download the files one by one.") }),
    );
    return () => {
      cancelled = true;
    };
  }, [results]);
  return state;
}
