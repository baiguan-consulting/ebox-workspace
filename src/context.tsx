import {
  createContext,
  useContext,
  useEffect,
  useId,
  useState,
  type Dispatch,
  type SetStateAction,
} from "react";
import type { Employee, Page, Task } from "./data";
import type { Role, FlowState, FlowCommand } from "./workflow";
import type { HomeEntry } from "./workspaceQueue";
import type { KnowledgeVersionTarget } from "./knowledgeQueueNavigation";
import type { KnowledgeSourceTarget } from "./knowledgeSourceNavigation";
import type { RosterReviewTarget } from "./rosterQueueNavigation";
import type {
  MaterialReviewDestination,
  MaterialReviewTarget,
} from "./materialBridge";
export type Language = "zh" | "vi";
export type Detail =
  | { kind: "employee"; id: string }
  | { kind: "task"; id: string }
  | { kind: "document"; id: string }
  | null;
export type Workspace = {
  pageMemory: Map<string, unknown>;
  registerUnsaved: (id: string, dirty: boolean) => void;
  confirmLeave: () => boolean;
  role: Role;
  setRole: (role: Role) => void;
  flow: FlowState;
  flowReadFailed?: boolean;
  act: (command: FlowCommand) => boolean;
  resetWorkspace: () => void;
  focusedBatch: string;
  setFocusedBatch: (id: string) => void;
  lang: Language;
  setLanguage: (language: Language) => void;
  t: (zh: string, vi: string) => string;
  page: Page;
  navigate: (page: Page) => void;
  openKnowledgeVersion?: (revisionId: string) => boolean;
  openKnowledgeSourceVersion?: (
    sourceId: string,
    revisionId: string,
  ) => boolean;
  knowledgeVersionTarget?: KnowledgeVersionTarget;
  openKnowledgeSource?: (assetId: string) => boolean;
  knowledgeSourceTarget?: KnowledgeSourceTarget;
  openRosterReview?: (id: string, version: number) => boolean;
  openWorkbenchEntry?: (entry: HomeEntry) => boolean;
  rosterReviewTarget?: RosterReviewTarget;
  openMaterialReview?: (target: MaterialReviewDestination) => boolean;
  materialReviewTarget?: MaterialReviewTarget;
  employees: Employee[];
  setEmployees: (value: Employee[] | ((old: Employee[]) => Employee[])) => void;
  tasks: Task[];
  setTasks: (value: Task[] | ((old: Task[]) => Task[])) => void;
  detail: Detail;
  setDetail: (detail: Detail) => void;
  setImportOpen: (value: boolean) => void;
  setAssistantOpen: (value: boolean) => void;
  notify: (message: string) => void;
};
export const WorkspaceContext = createContext<Workspace>(null!);
export const useWorkspace = () => useContext(WorkspaceContext);

// UI-only session memory; never a second store of business facts.
export function usePageMemory<T>(
  key: string,
  initial: T,
): [T, Dispatch<SetStateAction<T>>] {
  const { pageMemory, role } = useWorkspace();
  const id = `${role}:${key}`;
  const [value, setValue] = useState<T>(() =>
    pageMemory.has(id) ? (pageMemory.get(id) as T) : initial,
  );
  return [
    value,
    (next) =>
      setValue((old) => {
        const updated =
          typeof next === "function" ? (next as (value: T) => T)(old) : next;
        pageMemory.set(id, updated);
        return updated;
      }),
  ];
}

export function useUnsavedChanges(dirty: boolean) {
  const { registerUnsaved } = useWorkspace();
  const id = useId();
  useEffect(() => {
    registerUnsaved(id, dirty);
    return () => registerUnsaved(id, false);
  }, [id, dirty, registerUnsaved]);
}
