import type { MaterialArchive, MaterialState } from "./employeeMaterials";
import type { Role } from "./workflow";

// UTC calendar days avoid local timezone and daylight-saving offsets.
function calendarDay(value: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const time = Date.parse(value);
  if (
    !Number.isFinite(time) ||
    new Date(time).toISOString().slice(0, 10) !== value
  )
    return null;
  return time / 86400000;
}

function savedDate(value: string | undefined) {
  if (value === undefined) return { state: "missing" as const };
  const day = calendarDay(value);
  return day === null
    ? { state: "invalid" as const }
    : { state: "valid" as const, value, day };
}

// Only pass the original controller's full authorized projection, before list filters.
export function reviewContractDates(
  role: Role,
  status: "ready" | "loading" | "blocked",
  busy: boolean,
  archives: readonly MaterialArchive[],
  withdrawals: MaterialState["withdrawals"],
  archiveId: string,
  reference: string,
) {
  if (role !== "hr" || status !== "ready" || busy) return null;
  const matches = archives.filter((a) => a.id === archiveId);
  if (matches.length !== 1) return null;
  const archive = matches[0];
  if (
    archive.kind !== "contract" ||
    withdrawals.some((w) => w.archiveId === archiveId) ||
    archives.some((a) => a.supersedes === archiveId)
  )
    return null;
  const start = savedDate(archive.proposed.contractStart);
  const end = savedDate(archive.proposed.contractEnd);
  const referenceDay = calendarDay(reference);
  const issue:
    | "invalid"
    | "missing"
    | "order"
    | "reference-missing"
    | "reference-invalid"
    | null =
    start.state === "invalid" || end.state === "invalid"
      ? "invalid"
      : start.state === "missing" || end.state === "missing"
        ? "missing"
        : start.day! > end.day!
          ? "order"
          : reference === ""
            ? "reference-missing"
            : referenceDay === null
              ? "reference-invalid"
              : null;
  return {
    archiveId,
    start,
    end,
    issue,
    // Missing dates are not an indefinite-term contract or zero remaining days.
    difference:
      issue === null
        ? { start: start.day! - referenceDay!, end: end.day! - referenceDay! }
        : null,
  };
}
