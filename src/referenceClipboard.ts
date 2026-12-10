export type ReferenceCopyResult = "copied" | "manual";

// The caller supplies only the exact, already-visible reference, never a raw record.
export async function copyReferenceText(
  text: string,
  write?: (text: string) => Promise<void>,
): Promise<ReferenceCopyResult> {
  if (!text.trim() || !write) return "manual";
  try {
    await write(text);
    return "copied";
  } catch {
    // Clipboard errors can contain browser details; do not render them as content.
    return "manual";
  }
}
