import { useRef, useState } from "react";

export function readStoredValue<T>(
  storage: Pick<Storage, "getItem">,
  key: string,
  initial: T,
  validate: (v: unknown) => v is T,
  fallbackKeys: string[] = [],
) {
  try {
    for (const candidate of [key, ...fallbackKeys]) {
      const raw = storage.getItem(candidate);
      if (raw === null) continue;
      const parsed: unknown = JSON.parse(raw);
      return validate(parsed)
        ? { value: parsed, blocked: false }
        : { value: initial, blocked: true };
    }
    return { value: initial, blocked: false };
  } catch {
    return { value: initial, blocked: true };
  }
}
export function writeStoredValue<T>(
  storage: Pick<Storage, "setItem">,
  key: string,
  value: T,
) {
  try {
    storage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export function useStored<T>(
  key: string,
  initial: T,
  validate: (value: unknown) => value is T,
  fallbackKeys: string[] = [],
) {
  const blocked = useRef(false);
  const [value, setValue] = useState<T>(() => {
    try {
      // Copy on first successful write; never overwrite an older version's key.
      const result = readStoredValue(
        localStorage,
        key,
        initial,
        validate,
        fallbackKeys,
      );
      blocked.current = result.blocked;
      return result.value;
    } catch {
      blocked.current = true;
      return initial;
    }
  });
  const current = useRef(value);
  const save = (next: T | ((old: T) => T)) => {
    if (blocked.current) return false;
    const updated =
      typeof next === "function"
        ? (next as (old: T) => T)(current.current)
        : next;
    if (!writeStoredValue(localStorage, key, updated)) {
      queueMicrotask(() =>
        window.dispatchEvent(new Event("crossleaf-storage-error")),
      );
      return false;
    }
    current.current = updated;
    setValue(updated);
    return true;
  };
  return [value, save, blocked.current] as const;
}

export function download(
  name: string,
  content: string,
  type = "text/plain;charset=utf-8",
) {
  const link = document.createElement("a");
  const url = URL.createObjectURL(new Blob(["\ufeff", content], { type }));
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  const input = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < input.length; i++) {
    const c = input[i];
    if (c === '"') {
      if (quoted && input[i + 1] === '"') {
        field += '"';
        i++;
      } else quoted = !quoted;
    } else if (c === "," && !quoted) {
      row.push(field);
      field = "";
    } else if ((c === "\n" || c === "\r") && !quoted) {
      if (c === "\r" && input[i + 1] === "\n") i++;
      row.push(field);
      if (row.some((v) => v.trim())) rows.push(row);
      row = [];
      field = "";
    } else field += c;
  }
  if (quoted) throw new Error("CSV_QUOTE");
  row.push(field);
  if (row.some((v) => v.trim())) rows.push(row);
  return rows;
}

// Treat exported values as text, not spreadsheet formulas.
export const csvCell = (value: string) =>
  '"' +
  (/^[=+\-@\t\r]/.test(value) ? "'" + value : value).replaceAll('"', '""') +
  '"';
