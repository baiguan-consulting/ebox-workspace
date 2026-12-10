import { canChooseIntake, type IntakePurpose } from "./fileIntake";
import type { Role } from "./workflow";

export type IntakeDelivery = {
  id: string;
  entryId: string;
  role: Role;
  purpose: "knowledge" | "employee";
  file: File;
  snapshot: { name: string; size: number; lastModified: number };
};
export type IntakeReceipt = { id: string; entryId: string; accepted: boolean };
export type IntakeDeliveryProps = {
  intakeDelivery?: IntakeDelivery;
  onIntakeReceipt?: (receipt: IntakeReceipt) => void;
  onIntakeReading?: (reading: boolean) => void;
};

export function createIntakeDelivery(
  role: Role,
  purpose: IntakePurpose,
  entryId: string,
  file: File,
): IntakeDelivery | null {
  if (
    (purpose !== "knowledge" && purpose !== "employee") ||
    !canChooseIntake(role, purpose) ||
    !entryId
  )
    return null;
  return {
    id: crypto.randomUUID(),
    entryId,
    role,
    purpose,
    file,
    snapshot: {
      name: file.name,
      size: file.size,
      lastModified: file.lastModified,
    },
  };
}

export function claimIntakeDelivery(
  delivery: IntakeDelivery,
  role: Role,
  purpose: IntakePurpose,
  consumed: Set<string>,
) {
  if (
    !delivery ||
    !delivery.id ||
    !delivery.entryId ||
    delivery.role !== role ||
    delivery.purpose !== purpose ||
    !canChooseIntake(role, purpose) ||
    consumed.has(delivery.id) ||
    !(delivery.file instanceof File) ||
    !delivery.snapshot
  )
    return false;
  const { file, snapshot } = delivery;
  if (
    file.name !== snapshot.name ||
    file.size !== snapshot.size ||
    file.lastModified !== snapshot.lastModified
  )
    return false;
  consumed.add(delivery.id);
  return true;
}
