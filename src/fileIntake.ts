import { canMaintain } from "./knowledge";
import type { Role } from "./workflow";

export type IntakePurpose = "knowledge" | "employee" | "roster";
export function canChooseIntake(role: Role, purpose: IntakePurpose) {
  if (purpose === "knowledge") return canMaintain(role);
  if (purpose === "employee" || purpose === "roster") return role === "hr";
  return false;
}

// This only changes mounted UI. It never reads files or moves saved records.
export function changeIntake(options: {
  role: Role;
  current: IntakePurpose | null;
  next: IntakePurpose | null;
  busy: boolean;
  confirmLeave: () => boolean;
  apply: (purpose: IntakePurpose | null) => void;
  openRoster: () => void;
}) {
  const { role, current, next, busy, confirmLeave, apply, openRoster } =
    options;
  if (busy || (next !== null && !canChooseIntake(role, next))) return false;
  if (next === current) {
    if (next === "roster") openRoster();
    return true;
  }
  if (!confirmLeave()) return false;
  apply(next);
  if (next === "roster") openRoster();
  return true;
}
