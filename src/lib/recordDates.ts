import { formatDateTime } from "@/lib/dates";

// Every table shows when a row was created and last changed (user, 4 Dec
// 2026). One wording and one date style everywhere, India time.
export const CREATED_LABEL = "Created";
export const UPDATED_LABEL = "Last updated";

type Stamp = string | null | undefined;

// A record's two stamps, e.g. looked up by id for rows that don't carry them.
export interface RecordStamps {
  created_at: Stamp;
  updated_at: Stamp;
}

// A row never changed since it was made has no separate update time.
export function lastUpdated(created: Stamp, updated: Stamp): Stamp {
  return updated ?? created;
}

// For report / Excel / PDF rows: { Created: "04-12-2026, 5:16 PM IST", "Last updated": ... }.
export function recordDateColumns(created: Stamp, updated: Stamp): Record<string, string> {
  return {
    [CREATED_LABEL]: formatDateTime(created),
    [UPDATED_LABEL]: formatDateTime(lastUpdated(created, updated)),
  };
}
