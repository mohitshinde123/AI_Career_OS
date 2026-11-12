import test from "node:test";
import assert from "node:assert/strict";
import {
  FULL_STACK_GLOBAL_V1_STAGE_NODE_IDS,
} from "@talentbridge/contracts/roadmap-stages";
import {
  deriveStageProgression,
  validateRoadmapStageMapping,
} from "../src/modules/roadmaps/roadmap-stage-gating.js";

const allNodeIds = FULL_STACK_GLOBAL_V1_STAGE_NODE_IDS.flat();
const nodes = allNodeIds.map((nodeId) => ({ nodeId }));

function makeProgress(overrides = {}) {
  return allNodeIds.map((nodeId) => ({
    nodeId,
    state: overrides[nodeId] || "locked",
  }));
}

test("approved stage mapping covers every graph node exactly once", () => {
  assert.deepEqual(validateRoadmapStageMapping(nodes), {
    valid: true,
    errors: [],
  });
});

test("stage one is open and later stages remain locked by default", () => {
  const { stateByNode } = deriveStageProgression(nodes, makeProgress());

  for (const nodeId of FULL_STACK_GLOBAL_V1_STAGE_NODE_IDS[0]) {
    assert.equal(stateByNode.get(nodeId).stageUnlocked, true);
    assert.equal(stateByNode.get(nodeId).state, "locked");
  }

  for (const nodeId of FULL_STACK_GLOBAL_V1_STAGE_NODE_IDS[1]) {
    assert.equal(stateByNode.get(nodeId).stageUnlocked, false);
    assert.equal(stateByNode.get(nodeId).state, "locked");
  }
});

test("next stage opens only when every activity in the previous stage is completed", () => {
  const firstStage = FULL_STACK_GLOBAL_V1_STAGE_NODE_IDS[0];
  const completedRows = makeProgress(
    Object.fromEntries(firstStage.map((nodeId) => [nodeId, "completed"])),
  );

  const { stateByNode } = deriveStageProgression(nodes, completedRows);
  for (const nodeId of FULL_STACK_GLOBAL_V1_STAGE_NODE_IDS[1]) {
    assert.equal(stateByNode.get(nodeId).stageUnlocked, true);
  }
});

test("verified does not substitute for completed in the approved stage rule", () => {
  const firstStage = FULL_STACK_GLOBAL_V1_STAGE_NODE_IDS[0];
  const overrides = Object.fromEntries(firstStage.map((nodeId) => [nodeId, "completed"]));
  overrides[firstStage[0]] = "verified";

  const { stateByNode } = deriveStageProgression(nodes, makeProgress(overrides));
  assert.equal(stateByNode.get(FULL_STACK_GLOBAL_V1_STAGE_NODE_IDS[1][0]).stageUnlocked, false);
});

test("existing in-progress and completed work is preserved in a locked future stage", () => {
  const futureStage = FULL_STACK_GLOBAL_V1_STAGE_NODE_IDS[2];
  const overrides = {
    [futureStage[0]]: "in_progress",
    [futureStage[1]]: "completed",
    [futureStage[2]]: "unlocked",
  };

  const { stateByNode } = deriveStageProgression(nodes, makeProgress(overrides));
  assert.equal(stateByNode.get(futureStage[0]).state, "in_progress");
  assert.equal(stateByNode.get(futureStage[1]).state, "completed");
  assert.equal(stateByNode.get(futureStage[2]).state, "locked");
  assert.equal(stateByNode.get(futureStage[0]).stageUnlocked, false);
});

test("mapping validation rejects missing, unassigned and duplicate nodes", () => {
  const invalidNodes = [...nodes, { nodeId: "NODE_UNASSIGNED_EXTRA" }];
  const invalidMapping = FULL_STACK_GLOBAL_V1_STAGE_NODE_IDS.map((ids) => [...ids]);
  invalidMapping[0].push(invalidMapping[0][0]);

  const result = validateRoadmapStageMapping(invalidNodes, invalidMapping);
  assert.equal(result.valid, false);
  assert.ok(result.errors.some((message) => message.includes("appears 2 times")));
  assert.ok(result.errors.some((message) => message.includes("no stage assignment")));
});
