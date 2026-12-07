// lib/article-review.ts — FILE BARU
// Helper tampilan untuk alur review. Aturan sebenarnya dipaksa di database
// (trigger articles_workflow + job pg_cron auto-publish-articles).

import { useEffect, useState } from "react";

export const AUTO_PUBLISH_HOURS = 6;

export function autoPublishAt(submittedAt: string | null): number | null {
  if (!submittedAt) return null;
  return new Date(submittedAt).getTime() + AUTO_PUBLISH_HOURS * 60 * 60 * 1000;
}

/** Job berjalan tiap 10 menit, jadi terbit bisa tertunda hingga ±10 menit. */
export function formatAutoPublishLabel(
  submittedAt: string | null,
  now: number,
): string {
  const at = autoPublishAt(submittedAt);
  if (at === null) return "Menunggu review";
  const remaining = at - now;
  if (remaining <= 0) return "Segera terbit otomatis";
  const totalMinutes = Math.ceil(remaining / 60000);
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  return `Terbit otomatis ±${h}j ${String(m).padStart(2, "0")}m lagi`;
}

export function useNow(intervalMs = 30000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return now;
}
