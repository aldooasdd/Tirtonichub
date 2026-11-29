import { test } from "node:test";
import assert from "node:assert/strict";
import { childrenOf, insideRoot, pathFrom, type FolderDoc } from "./share-view";

const F = new Map<string, FolderDoc>([
  ["c1", { custom: true, name: "Proyek" }],
  ["c2", { custom: true, name: "Sub", parent: "c1" }],
  ["i2", { parent: "c1" }],
  ["c9", { custom: true, name: "Lain" }],
]);
const cat = new Map([["i1", "sepatu"], ["i2", "raket"]]);

test("tautan hanya membuka folder di dalam folder yang dibagikan", () => {
  assert.ok(insideRoot("c2", "c1", F, cat));
  assert.ok(insideRoot("i2", "c1", F, cat));
  assert.ok(!insideRoot("c9", "c1", F, cat));
  assert.ok(!insideRoot("i1", "c1", F, cat));
  assert.ok(insideRoot("i1", "cat:sepatu", F, cat));
});
test("subfolder & jalur", () => {
  assert.deepEqual(childrenOf("c1", F, cat).sort(), ["c2", "i2"]);
  assert.deepEqual(childrenOf("cat:sepatu", F, cat), ["i1"]);
  assert.deepEqual(pathFrom("c1", "c2", F, cat), ["c1", "c2"]);
});
