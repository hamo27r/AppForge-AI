import assert from "node:assert/strict";
import test from "node:test";
import { getInteractionImplementationContract, interactionPatternCatalog } from "./interaction-patterns.ts";

test("catalog contains all ten interaction patterns", () => {
  assert.equal(interactionPatternCatalog.length, 10);
});

test("implementation contract includes only selected patterns", () => {
  const contract = getInteractionImplementationContract(
    "Implement these AppForge interaction patterns: Toggle squash, Search expand, and Liquid heart.",
    "Web"
  );
  assert.match(contract, /Toggle squash/);
  assert.match(contract, /Search expand/);
  assert.match(contract, /Liquid heart/);
  assert.doesNotMatch(contract, /Magnetic button/);
  assert.match(contract, /React\/web target/);
});

test("implementation contract is omitted when no library pattern was selected", () => {
  assert.equal(getInteractionImplementationContract("Create a notes app", "Android"), "");
});

test("non-web targets are instructed to use their existing framework", () => {
  const contract = getInteractionImplementationContract("Add Hold to confirm", "Android");
  assert.match(contract, /existing framework and conventions/);
  assert.match(contract, /Hold to confirm/);
  assert.doesNotMatch(contract, /React\/web target/);
});

test("all ten catalog patterns have unique ids and acceptance criteria", () => {
  const ids = interactionPatternCatalog.map(item => item.id);
  assert.equal(new Set(ids).size, 10);
  assert.ok(interactionPatternCatalog.every(item => item.acceptance.length > 40));
});
