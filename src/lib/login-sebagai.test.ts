import { test } from "node:test";
import assert from "node:assert/strict";
import { tolakLoginSebagai as t } from "./login-sebagai";

const staf = { id: "s1", isActive: true, roles: ["SALES"] };
const boss = { id: "b1", isActive: true, roles: ["BOSS"] };

test("aturan login sebagai", () => {
  assert.equal(t({ id: "b1", activeRole: "BOSS", sedangMenyamar: false }, staf), null);
  assert.equal(t({ id: "a1", activeRole: "ADMIN", sedangMenyamar: false }, staf), null);
  assert.ok(t({ id: "a1", activeRole: "ADMIN", sedangMenyamar: false }, boss)); // admin → boss ditolak
  assert.equal(t({ id: "b2", activeRole: "BOSS", sedangMenyamar: false }, boss), null);
  assert.ok(t({ id: "h1", activeRole: "HR", sedangMenyamar: false }, staf)); // bukan boss/admin
  assert.ok(t({ id: "s1", activeRole: "BOSS", sedangMenyamar: false }, staf)); // diri sendiri
  assert.ok(t({ id: "b1", activeRole: "BOSS", sedangMenyamar: false }, { ...staf, isActive: false }));
  assert.ok(t({ id: "b1", activeRole: "BOSS", sedangMenyamar: true }, staf)); // tak bertumpuk
  assert.ok(t({ id: "b1", activeRole: "BOSS", sedangMenyamar: false }, null));
});
