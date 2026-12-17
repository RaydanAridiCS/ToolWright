"use client";

import { CrashMessage } from "../components/crash-message";

export default function PageError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <CrashMessage error={error} reset={reset} />;
}
