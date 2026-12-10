export type ServiceState =
  "prepared" | "running" | "needs_review" | "blocked" | "failed" | "completed";
export type ServiceFrame<I> = {
  actor: string;
  workspace: string;
  object: { kind: string; id: string };
  sourceVersion: string;
  permissionVersion: string;
  input: I;
};
export type ServiceResult = {
  text: string;
  evidence: { ref: string; field: string; value: string }[];
};
export type ServiceAdapter<I> = {
  goal: string;
  version: string;
  mode: "local-rules";
  objectKinds: readonly string[];
  validate: (input: I) => string | null;
  process: (input: I) => ServiceResult | Promise<ServiceResult>;
};
export type ServiceSnapshot = {
  state: ServiceState;
  goal: string;
  ruleVersion: string;
  mode: "local-rules";
  attempt: number;
  reason: string;
  result?: ServiceResult;
  review?: { actor: string; note: string };
  delivered: boolean;
};

// Only the domain projection crosses this boundary. No store, flow or write callback.
export function createServiceTask<I>(
  adapter: ServiceAdapter<I>,
  current: () => ServiceFrame<I> | null,
) {
  let frame: ServiceFrame<I> | undefined;
  let stamp = "";
  let generation = 0;
  let disposed = false;
  let snapshot: ServiceSnapshot = {
    state: "prepared",
    goal: adapter.goal,
    ruleVersion: adapter.version,
    mode: adapter.mode,
    attempt: 0,
    reason: "not-prepared",
    delivered: false,
  };
  const clear = (state: ServiceState, reason: string) => {
    generation++;
    snapshot = { ...snapshot, state, reason, delivered: false };
    delete snapshot.result;
    delete snapshot.review;
  };
  const fresh = () => {
    if (disposed || !frame) return false;
    let now: ServiceFrame<I> | null = null;
    try {
      now = current();
    } catch {
      // Never expose raw adapter/read errors, which may contain source text.
    }
    if (
      !now ||
      JSON.stringify([
        adapter.goal,
        adapter.version,
        adapter.mode,
        adapter.objectKinds,
        now,
      ]) !== stamp
    ) {
      clear("blocked", "context-changed");
      frame = undefined;
      return false;
    }
    return true;
  };
  const read = (): ServiceSnapshot => {
    if (frame) fresh();
    return structuredClone(snapshot);
  };
  return {
    read,
    prepare() {
      if (disposed || snapshot.state === "running") return false;
      clear("prepared", "");
      frame = undefined;
      try {
        const now = current();
        if (
          !now ||
          !Array.isArray(adapter.objectKinds) ||
          !adapter.objectKinds.length ||
          !now.object ||
          !adapter.objectKinds.includes(now.object.kind) ||
          typeof now.actor !== "string" ||
          !now.actor.trim() ||
          typeof now.workspace !== "string" ||
          !now.workspace.trim() ||
          typeof now.object.id !== "string" ||
          !now.object.id.trim() ||
          typeof now.sourceVersion !== "string" ||
          !now.sourceVersion.trim() ||
          typeof now.permissionVersion !== "string" ||
          !now.permissionVersion.trim() ||
          !now.input ||
          typeof now.input !== "object" ||
          Array.isArray(now.input)
        ) {
          clear("blocked", "not-authorized");
          return false;
        }
        frame = structuredClone(now);
        stamp = JSON.stringify([
          adapter.goal,
          adapter.version,
          adapter.mode,
          adapter.objectKinds,
          now,
        ]);
        snapshot = {
          ...snapshot,
          goal: adapter.goal,
          ruleVersion: adapter.version,
          mode: adapter.mode,
        };
        const reason = adapter.validate(frame.input);
        if (reason) {
          clear("blocked", reason);
          return false;
        }
        return true;
      } catch {
        frame = undefined;
        clear("failed", "prepare-failed");
        return false;
      }
    },
    async run() {
      if (snapshot.state !== "prepared" || snapshot.reason || !fresh())
        return false;
      snapshot = {
        ...snapshot,
        state: "running",
        attempt: snapshot.attempt + 1,
      };
      const token = ++generation;
      try {
        const result = await adapter.process(structuredClone(frame!.input));
        if (token !== generation || !fresh()) return false;
        if (
          !result ||
          typeof result.text !== "string" ||
          !result.text.trim() ||
          result.text.length > 4000 ||
          !Array.isArray(result.evidence) ||
          !result.evidence.length ||
          result.evidence.some(
            (e) =>
              !e ||
              [e.ref, e.field, e.value].some(
                (v) => typeof v !== "string" || !v.trim(),
              ),
          )
        ) {
          clear("failed", "invalid-result");
          return false;
        }
        snapshot = {
          ...snapshot,
          state: "needs_review",
          result: {
            text: result.text,
            evidence: result.evidence.map((e) => ({
              ref: e.ref,
              field: e.field,
              value: e.value,
            })),
          },
        };
        return true;
      } catch {
        if (token === generation && fresh())
          clear("failed", "processing-failed");
        return false;
      }
    },
    reject() {
      if (snapshot.state !== "needs_review" || !fresh()) return false;
      clear("prepared", "");
      return true;
    },
    review(note: string) {
      if (
        snapshot.state !== "needs_review" ||
        !fresh() ||
        !note.trim() ||
        note.length > 1000
      )
        return false;
      snapshot = {
        ...snapshot,
        state: "completed",
        review: { actor: frame!.actor, note: note.trim() },
      };
      return true;
    },
    deliver(): ServiceResult | null {
      if (snapshot.state !== "completed" || snapshot.delivered || !fresh())
        return null;
      const result = structuredClone(snapshot.result!);
      snapshot = { ...snapshot, delivered: true, reason: "delivered" };
      delete snapshot.result;
      delete snapshot.review;
      frame = undefined;
      return result;
    },
    dispose() {
      disposed = true;
      frame = undefined;
      clear("blocked", "closed");
    },
  };
}
