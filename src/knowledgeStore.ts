import {
  emptyKnowledge,
  validKnowledge,
  type KnowledgeState,
} from "./knowledge";

export function knowledgeDatabaseName(search: string) {
  const id = new URLSearchParams(search).get("demo");
  return (
    "ebox.knowledge.k1" +
    (id && /^[a-zA-Z0-9-]{1,40}$/.test(id) ? `.${id}` : "")
  );
}
export const KNOWLEDGE_STORE = "state";
function openDatabase(name: string): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(name, 1);
    request.onupgradeneeded = () =>
      request.result.createObjectStore(KNOWLEDGE_STORE);
    request.onerror = () =>
      reject(
        new Error("本地资料库不可用 / Kho tài liệu cục bộ không khả dụng"),
      );
    request.onblocked = () =>
      reject(
        new Error(
          "资料库升级被其他标签页阻止 / Tab khác đang chặn kho dữ liệu",
        ),
      );
    request.onsuccess = () => resolve(request.result);
  });
}
export async function readKnowledge(name: string): Promise<KnowledgeState> {
  const db = await openDatabase(name);
  return new Promise((resolve, reject) => {
    const tx = db.transaction(KNOWLEDGE_STORE, "readonly");
    const req = tx.objectStore(KNOWLEDGE_STORE).get("current");
    let value: KnowledgeState;
    req.onsuccess = () => {
      if (req.result === undefined) value = emptyKnowledge();
      else if (validKnowledge(req.result)) value = req.result;
      else tx.abort();
    };
    tx.oncomplete = () => {
      db.close();
      resolve(value);
    };
    tx.onabort = tx.onerror = () => {
      db.close();
      reject(
        new Error(
          "资料库读取失败或结构损坏；未覆盖原记录 / Không đọc được hoặc dữ liệu lỗi; giữ nguyên bản gốc",
        ),
      );
    };
  });
}
export async function commitKnowledge(
  name: string,
  expected: number,
  next: KnowledgeState,
) {
  if (!validKnowledge(next) || next.version !== expected + 1)
    throw new Error("资料版本不合法 / Phiên bản không hợp lệ");
  const db = await openDatabase(name);
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction(KNOWLEDGE_STORE, "readwrite");
    const store = tx.objectStore(KNOWLEDGE_STORE);
    const request = store.get("current");
    let message =
      "保存失败，输入保留，业务未推进 / Lưu thất bại, giữ nội dung, chưa chuyển trạng thái";
    request.onsuccess = () => {
      const previous = request.result;
      if (
        (previous !== undefined && !validKnowledge(previous)) ||
        (previous?.version ?? 0) !== expected
      ) {
        message =
          "资料已变化或损坏；请保留输入并重新读取后核对 / Dữ liệu đã đổi hoặc lỗi; đọc lại và kiểm tra";
        tx.abort();
      } else {
        try {
          store.put(next, "current");
        } catch {
          tx.abort();
        }
      }
    };
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onabort = tx.onerror = () => {
      db.close();
      reject(new Error(message));
    };
  });
}
