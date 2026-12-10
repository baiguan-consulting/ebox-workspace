import {
  matchMaterial,
  materialConflict,
  materialFields,
  previousMaterialValue,
  type EmployeeSnapshot,
  type Evidence,
  type MaterialField,
  type MaterialSource,
} from "./employeeMaterials";
import type { Role } from "./workflow";

export type BatchDocument = {
  id: string;
  name: string;
  source?: MaterialSource;
  error: string;
  archived?: boolean;
};
export type BatchField = {
  field: MaterialField;
  previous: string;
  conflict: boolean;
  options: {
    value: string;
    references: { id: string; name: string; evidence: Evidence }[];
  }[];
};
export type BatchReview = {
  documents: (BatchDocument & { evidence: Evidence[] })[];
  fields: BatchField[];
};
export type BatchChoices = Partial<Record<MaterialField, string>>;

export function compareMaterialBatch(
  role: Role,
  ready: boolean,
  employee: EmployeeSnapshot | undefined,
  documents: BatchDocument[],
): BatchReview | null {
  if (role !== "hr" || !ready || !employee) return null;
  const matched = documents.map((document) => {
    try {
      if (document.error || !document.source)
        throw Error(document.error || "未读取 / Chưa đọc");
      return {
        ...document,
        evidence: matchMaterial(document.source, employee),
      };
    } catch (error) {
      return { ...document, error: (error as Error).message, evidence: [] };
    }
  });
  const fields: BatchField[] = [];
  for (const field of Object.keys(materialFields) as MaterialField[]) {
    const previous = previousMaterialValue(employee, field) || "";
    const options: BatchField["options"] = [];
    const canonical = (value: string) =>
      previous && !materialConflict(employee, field, value)
        ? "@main"
        : `value:${value.trim().normalize("NFC")}`;
    for (const document of matched) {
      const evidence = document.evidence.find((e) => e.field === field);
      if (!evidence) continue;
      let option = options.find(
        (o) => canonical(o.value) === canonical(evidence.value),
      );
      if (!option) {
        option = { value: evidence.value, references: [] };
        options.push(option);
      }
      option.references.push({
        id: document.id,
        name: document.name,
        evidence,
      });
    }
    if (!options.length) continue;
    // Only the original domain's equivalences (including department/job labels) are reused.
    const conflict =
      options.length > 1 ||
      options.some((o) => materialConflict(employee, field, o.value));
    if (
      conflict &&
      previous &&
      !options.some((o) => canonical(o.value) === "@main")
    ) {
      const value =
        field === "department" || field === "job" ? employee[field] : previous;
      options.push({ value, references: [] });
    }
    fields.push({ field, previous, conflict, options });
  }
  return { documents: matched, fields };
}

export function prepareBatchFile(
  review: BatchReview,
  id: string,
  choices: BatchChoices,
  note: string,
  lang: "zh" | "vi",
) {
  const document = review.documents.find((d) => d.id === id);
  if (!document?.source || document.error || document.archived)
    throw Error("这份材料不能带入核对 / Không thể chuyển tài liệu này");
  if (
    !note.trim() ||
    note.length > 400 ||
    /[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffd]/.test(note)
  )
    throw Error(
      "请填写有效的核对依据（最多 400 字符） / Nhập căn cứ hợp lệ (tối đa 400 ký tự)",
    );
  const conflicts = review.fields.filter((f) => f.conflict);
  for (const row of conflicts) {
    const choice = choices[row.field];
    if (
      choice !== "source" &&
      !row.options.some((_, i) => choice === String(i))
    )
      throw Error("请明确每项差异的处理方式 / Chọn cách xử lý từng khác biệt");
  }
  const proposed = Object.fromEntries(
    document.evidence.map((e) => [e.field, e.value]),
  ) as Partial<Record<MaterialField, string>>;
  const details = conflicts.map((row) => {
    const choice = choices[row.field]!;
    const value =
      choice === "source" ? null : row.options[Number(choice)].value;
    if (value !== null && Object.hasOwn(proposed, row.field))
      proposed[row.field] = value;
    const references = row.options
      .map(
        (option) =>
          `${option.value} ← ${option.references.length ? option.references.map((r) => `${r.name}#${r.evidence.location}`).join(", ") : lang === "zh" ? "员工主记录（仅对照）" : "Bản chính (chỉ đối chiếu)"}`,
      )
      .join("; ");
    return `${materialFields[row.field][lang === "zh" ? 0 : 1]}: ${choice === "source" ? (lang === "zh" ? "各份保留来源值，差异待核实" : "Giữ giá trị từng nguồn, chờ xác minh") : value}\n${references}`;
  });
  const reason = [
    lang === "zh"
      ? "多材料人工核对：仅归档建议，不采用主档。"
      : "Kiểm tra nhiều tài liệu: chỉ lưu đề xuất, không đổi bản chính.",
    note.trim(),
    ...details,
  ].join("\n");
  if (reason.length > 2000)
    throw Error(
      "来源说明超过原归档上限，请缩小核对范围或使用原逐份核对 / Căn cứ vượt giới hạn lưu; giảm phạm vi hoặc kiểm tra từng bản",
    );
  return { proposed, reason };
}
