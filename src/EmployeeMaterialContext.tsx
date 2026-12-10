import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useWorkspace, useUnsavedChanges } from "./context";
import {
  archiveMaterial,
  emptyMaterials,
  visibleMaterials,
  withdrawMaterial,
  type ArchiveInput,
  type MaterialState,
} from "./employeeMaterials";
import {
  commitMaterials,
  materialDatabaseName,
  readMaterials,
} from "./employeeMaterialStore";

function useController() {
  const { role, employees, notify, t } = useWorkspace();
  const [state, setState] = useState(emptyMaterials);
  const current = useRef(state);
  const lock = useRef(false);
  const identity = useRef(role);
  identity.current = role;
  const [status, setStatus] = useState<"loading" | "ready" | "blocked">(
    "loading",
  );
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useUnsavedChanges(busy);
  const database = materialDatabaseName(
    typeof location === "undefined" ? "" : location.search,
  );
  const reload = async () => {
    if (lock.current) return;
    lock.current = true;
    setStatus("loading");
    setError("");
    try {
      const next = await readMaterials(database);
      current.current = next;
      setState(next);
      setStatus("ready");
    } catch (e) {
      setError((e as Error).message);
      setStatus("blocked");
    } finally {
      lock.current = false;
    }
  };
  useEffect(() => {
    void reload();
  }, [database]);
  useEffect(() => {
    setError("");
  }, [role]);
  const transact = async (build: (old: MaterialState) => MaterialState) => {
    if (status !== "ready" || lock.current) return false;
    lock.current = true;
    setBusy(true);
    setError("");
    const actor = role;
    try {
      if (identity.current !== actor)
        throw new Error("身份已变化 / Vai trò đã đổi");
      const before = current.current;
      const next = build(before);
      await commitMaterials(database, before.version, next);
      current.current = next;
      setState(next);
      if (identity.current === actor)
        notify(
          t(
            "档案记录已保存；员工与入职状态未改变",
            "Đã lưu hồ sơ; không đổi nhân viên hay tiếp nhận",
          ),
        );
      return true;
    } catch (e) {
      if (identity.current === actor) setError((e as Error).message);
      return false;
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };
  const archive = (employeeId: string, input: ArchiveInput) =>
    transact((old) => {
      const employee = employees.find((e) => e.id === employeeId);
      if (!employee) throw new Error("员工不存在 / Không tìm thấy nhân viên");
      return archiveMaterial(old, role, employee, input);
    });
  const withdraw = (id: string, reason: string) =>
    transact((old) => withdrawMaterial(old, role, id, reason));
  const archives = status === "ready" ? visibleMaterials(state, role) : [];
  const ids = new Set(archives.map((a) => a.id));
  return {
    status,
    error,
    busy,
    archive,
    withdraw,
    reload,
    archives,
    withdrawals:
      role === "hr"
        ? state.withdrawals.filter((w) => ids.has(w.archiveId))
        : [],
  };
}
type Controller = ReturnType<typeof useController>;
const MaterialContext = createContext<Controller | null>(null);
export function EmployeeMaterialProvider({
  children,
}: {
  children: ReactNode;
}) {
  const value = useController();
  return (
    <MaterialContext.Provider value={value}>
      {children}
    </MaterialContext.Provider>
  );
}
export const useEmployeeMaterials = () => useContext(MaterialContext);
