import {
  emptyMaterials,
  validMaterials,
  materialSuccessor,
  type MaterialState,
} from "./employeeMaterials";

export function materialDatabaseName(search: string) {
  const id = new URLSearchParams(search).get("demo");
  return (
    "ebox.employee-materials.k2" +
    (id && /^[a-zA-Z0-9-]{1,40}$/.test(id) ? `.${id}` : "")
  );
}
export const MATERIAL_STORE = "state";
function openDatabase(name: string): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(name, 1);
    request.onupgradeneeded = () =>
      request.result.createObjectStore(MATERIAL_STORE);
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
export async function readMaterials(name: string): Promise<MaterialState> {
  const db = await openDatabase(name);
  return new Promise((resolve, reject) => {
    const tx = db.transaction(MATERIAL_STORE, "readonly");
    const req = tx.objectStore(MATERIAL_STORE).get("current");
    let value: MaterialState;
    req.onsuccess = () => {
      if (req.result === undefined) value = emptyMaterials();
      else if (validMaterials(req.result)) value = req.result;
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
export async function commitMaterials(
  name: string,
  expected: number,
  next: MaterialState,
) {
  if (!validMaterials(next) || next.version !== expected + 1)
    throw new Error("资料版本不合法 / Phiên bản không hợp lệ");
  const db = await openDatabase(name);
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction(MATERIAL_STORE, "readwrite");
    const store = tx.objectStore(MATERIAL_STORE);
    const request = store.get("current");
    let message =
      "保存失败，输入保留，业务未推进 / Lưu thất bại, giữ nội dung, chưa chuyển trạng thái";
    request.onsuccess = () => {
      const previous = request.result;
      if (
        (previous !== undefined && !validMaterials(previous)) ||
        (previous?.version ?? 0) !== expected ||
        !materialSuccessor(previous ?? emptyMaterials(), next)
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
