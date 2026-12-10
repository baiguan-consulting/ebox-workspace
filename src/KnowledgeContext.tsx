import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useWorkspace } from "./context";
import { searchKnowledge, type KnowledgeSearch } from "./knowledgeSearch";
import {
  canMaintain,
  canReadAsset,
  canReadRevision,
  emptyKnowledge,
  knowledgeDay,
  publishedKnowledge,
  runKnowledge,
  type KnowledgeCommand,
  type KnowledgeState,
} from "./knowledge";
import {
  commitKnowledge,
  knowledgeDatabaseName,
  readKnowledge,
} from "./knowledgeStore";

function useKnowledgeController() {
  const { role, notify, t } = useWorkspace();
  const [state, setState] = useState(emptyKnowledge);
  const [status, setStatus] = useState<"loading" | "ready" | "blocked">(
    "loading",
  );
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [day, setDay] = useState(knowledgeDay);
  const current = useRef(state);
  const lock = useRef(false);
  const identity = useRef(role);
  identity.current = role;
  const roleRef = useRef(role);
  roleRef.current = role;
  useEffect(() => {
    setError("");
  }, [role]);
  const database = knowledgeDatabaseName(
    typeof location === "undefined" ? "" : location.search,
  );
  useEffect(() => {
    let live = true;
    readKnowledge(database)
      .then((s) => {
        if (live) {
          current.current = s;
          setState(s);
          setStatus("ready");
        }
      })
      .catch((e) => {
        if (live) {
          setError(String(e.message));
          setStatus("blocked");
        }
      });
    return () => {
      live = false;
    };
  }, [database]);
  useEffect(() => {
    const tick = () => setDay(knowledgeDay());
    const interval = setInterval(tick, 30_000);
    window.addEventListener("focus", tick);
    return () => {
      clearInterval(interval);
      window.removeEventListener("focus", tick);
    };
  }, []);
  const act = async (command: KnowledgeCommand) => {
    if (status !== "ready" || lock.current) return false;
    lock.current = true;
    setBusy(true);
    setError("");
    const actor = role;
    try {
      if (identity.current !== actor)
        throw new Error("身份已变化 / Vai trò đã đổi");
      const before = current.current;
      const next = runKnowledge(before, actor, command);
      await commitKnowledge(database, before.version, next);
      current.current = next;
      setState(next);
      if (identity.current === actor)
        notify(
          t("资料操作已保存；未执行外部发送", "Đã lưu; không gửi ra ngoài"),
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
  const reload = async () => {
    if (lock.current) return;
    setStatus("loading");
    setError("");
    try {
      const s = await readKnowledge(database);
      current.current = s;
      setState(s);
      setStatus("ready");
    } catch (e) {
      setError((e as Error).message);
      setStatus("blocked");
    }
  };
  const searchFresh = async (query: string, category = "") => {
    const actor = roleRef.current;
    try {
      const latest = await readKnowledge(database);
      if (roleRef.current !== actor)
        return {
          result: { terms: [], error: "unavailable" as const, results: [] },
          day: knowledgeDay(),
        };
      const latestDay = knowledgeDay();
      current.current = latest;
      setState(latest);
      setStatus("ready");
      setDay(latestDay);
      return {
        result: searchKnowledge(latest, actor, latestDay, query, category),
        day: latestDay,
      };
    } catch {
      if (roleRef.current === actor) setStatus("blocked");
      return {
        result: { terms: [], error: "unavailable" as const, results: [] },
        day: knowledgeDay(),
      };
    }
  };
  // Only filtered projections are exposed to views. This is not server authorization.
  const revisions = state.revisions.filter((r) =>
    canReadRevision(state, r, role),
  );
  const articles = state.articles.filter((a) =>
    revisions.some((r) => r.articleId === a.id),
  );
  const assets = state.assets.filter(
    (a) => canMaintain(role) && canReadAsset(state, a, role),
  );
  const refs = new Set([...revisions, ...articles, ...assets].map((v) => v.id));
  return {
    status,
    error,
    busy,
    day,
    act,
    reload,
    assets,
    articles,
    revisions,
    events: state.events.filter((e) => refs.has(e.ref)),
    published: publishedKnowledge(state, role, day),
    search: (query: string, category = ""): KnowledgeSearch =>
      status === "ready"
        ? searchKnowledge(state, role, day, query, category)
        : { terms: [], error: "unavailable", results: [] },
    searchFresh,
  };
}
type Controller = ReturnType<typeof useKnowledgeController>;
const KnowledgeContext = createContext<Controller | null>(null);
export function KnowledgeProvider({ children }: { children: ReactNode }) {
  const value = useKnowledgeController();
  return (
    <KnowledgeContext.Provider value={value}>
      {children}
    </KnowledgeContext.Provider>
  );
}
export function useKnowledge() {
  return useContext(KnowledgeContext);
}
