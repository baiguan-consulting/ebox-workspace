import test from "node:test";
import assert from "node:assert/strict";
import { readStoredValue, writeStoredValue } from "../src/storage";
import { createFlow, validFlow } from "../src/workflow";

test("B2 storage reads a legacy key without writing it; first write uses the new key", () => {
  const map = new Map([["v4", JSON.stringify(createFlow())]]);
  const io = {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      map.set(key, value);
    },
  };
  const old = map.get("v4");
  const loaded = readStoredValue(io, "b2", createFlow(), validFlow, ["v4"]);
  assert.equal(loaded.blocked, false);
  assert.equal(map.has("b2"), false);
  assert.equal(
    writeStoredValue(io, "b2", { ...loaded.value, imports: [] }),
    true,
  );
  assert.equal(map.get("v4"), old);
  assert.equal(JSON.parse(map.get("b2")!).imports.length, 0);
});
test("B2 malformed primary or legacy storage blocks use instead of silently replacing records", () => {
  const initial = createFlow();
  for (const entries of [
    [
      ["b2", "{bad"],
      ["v4", JSON.stringify(initial)],
    ],
    [["v4", JSON.stringify({ schema: 1 })]],
  ]) {
    const map = new Map(entries as [string, string][]);
    const before = [...map];
    const loaded = readStoredValue(
      { getItem: (key) => map.get(key) ?? null },
      "b2",
      initial,
      validFlow,
      ["v4"],
    );
    assert.equal(loaded.blocked, true);
    assert.deepEqual([...map], before);
  }
});
test("B2 failed persistence returns failure and leaves the previous record intact", () => {
  const map = new Map([["b2", "previous"]]);
  assert.equal(
    writeStoredValue(
      {
        setItem: () => {
          throw new Error("quota");
        },
      },
      "b2",
      createFlow(),
    ),
    false,
  );
  assert.equal(map.get("b2"), "previous");
});
