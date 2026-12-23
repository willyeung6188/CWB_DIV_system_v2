/**
 * Firestore Security Rules "Dirty Dozen" Red-Team Test Suite (from security_spec.md)
 *
 * NOTE: Excluded from default `npm test` (vitest) because running Firestore Emulator
 * requires Java + firebase-tools. Run in CI / a host with Java installed:
 *   1. npm i -D @firebase/rules-unit-testing
 *   2. firebase emulators:exec --only firestore "npx vitest run tests/firestore-rules.spec.ts"
 */
import fs from "fs";
import path from "path";
import { afterAll, beforeAll, describe, it } from "vitest";

// Dynamically imported only when executed under the Firestore Emulator.
type RulesEnv = any;

const RULES_PATH = path.resolve(process.cwd(), "firestore.rules");
const EMULATOR_HOST = process.env.FIRESTORE_EMULATOR_HOST;

describe.skipIf(!EMULATOR_HOST)("firestore.rules — Dirty Dozen security spec", () => {
  let testEnv: RulesEnv;
  let rulesLib: any;

  beforeAll(async () => {
    const rulesPkg: string = "@firebase/rules-unit-testing";
    rulesLib = await import(/* @vite-ignore */ rulesPkg);
    testEnv = await rulesLib.initializeTestEnvironment({
      projectId: "cwb-div-rules-test",
      firestore: {
        rules: fs.readFileSync(RULES_PATH, "utf8"),
      },
    });
  });

  afterAll(async () => {
    if (testEnv) await testEnv.cleanup();
  });

  it("1. Identity Spoofing: blocks User A from updating User B's profile", async () => {
    const dbA = testEnv.authenticatedContext("userA").firestore();
    await rulesLib.assertFails(dbA.doc("users/userB").update({ displayName: "Spoofed" }));
  });

  it("2. Privilege Escalation: blocks User A from changing own role to admin", async () => {
    const dbA = testEnv.authenticatedContext("userA").firestore();
    await rulesLib.assertFails(dbA.doc("users/userA").update({ role: "admin" }));
  });

  it("3. Illegal Status Transition: blocks setting equipment status to 'stolen'", async () => {
    const dbA = testEnv.authenticatedContext("userA").firestore();
    await rulesLib.assertFails(dbA.doc("equipment/eq1").update({ status: "stolen" }));
  });

  it("4. Shadow Field Injection: blocks adding hidden_admin field to equipment", async () => {
    const dbA = testEnv.authenticatedContext("userA").firestore();
    await rulesLib.assertFails(dbA.doc("equipment/eq1").update({ hidden_admin: true }));
  });

  it("5. Relational Orphan: blocks creating borrow record for non-existent equipment", async () => {
    const dbA = testEnv.authenticatedContext("userA").firestore();
    await rulesLib.assertFails(
      dbA.doc("records/orphan1").set({
        equipmentId: "missing-eq",
        borrowerId: "userA",
        borrowDate: new Date(),
        status: "borrowed",
      }),
    );
  });

  it("6. Admin Bypass: blocks non-admin from deleting equipment", async () => {
    const dbA = testEnv.authenticatedContext("userA").firestore();
    await rulesLib.assertFails(dbA.doc("equipment/eq1").delete());
  });

  it("7. Uniform Stock Tampering: blocks non-admin from editing uniform_inventory", async () => {
    const dbA = testEnv.authenticatedContext("userA").firestore();
    await rulesLib.assertFails(dbA.doc("uniform_inventory/item1").update({ stock: 0 }));
  });

  it("8. Audit Log Erasure: blocks deleting an audit log", async () => {
    const dbA = testEnv.authenticatedContext("userA").firestore();
    await rulesLib.assertFails(dbA.doc("audit_logs/log1").delete());
  });

  it("9. Timestamp Spoofing: blocks arbitrary past timestamp on equipment update", async () => {
    const dbA = testEnv.authenticatedContext("userA").firestore();
    await rulesLib.assertFails(
      dbA.doc("equipment/eq1").update({ lastUpdated: new Date("2000-01-01") }),
    );
  });

  it("10. Bulk User Scraping: blocks unauthenticated list of users", async () => {
    const anonDb = testEnv.unauthenticatedContext().firestore();
    await rulesLib.assertFails(anonDb.collection("users").get());
  });

  it("11. ID Poisoning: blocks document IDs exceeding 128 characters", async () => {
    const dbA = testEnv.authenticatedContext("userA").firestore();
    const giantId = "a".repeat(200);
    await rulesLib.assertFails(dbA.doc(`audit_logs/${giantId}`).set({ action: "x" }));
  });

  it("12. Record Alteration: blocks changing borrowerId on an existing record", async () => {
    const dbB = testEnv.authenticatedContext("userB").firestore();
    await rulesLib.assertFails(dbB.doc("records/rec1").update({ borrowerId: "userB" }));
  });
});
