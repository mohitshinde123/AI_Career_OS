import test from "node:test";
import assert from "node:assert/strict";
import { deriveJourneyData } from "./roadmap-constants.js";

test("deriveJourneyData uses backend role-agnostic stages and derives milestones dynamically", () => {
  const tree = {
    roadmap: {
      roleId: "role-data-analyst",
      stages: [
        {
          stageId: "sql-core",
          title: "SQL Foundations",
          description: "Master relational querying.",
          outcome: "Write analytical SQL queries.",
          nodeIds: ["N_SQL_1", "N_PROJ_1"],
        },
        {
          stageId: "career-launch",
          title: "Launch Readiness",
          description: "Prepare for interviews.",
          outcome: "Present portfolio analyses.",
          nodeIds: ["N_INT_1", "N_JOB_1"],
        },
      ],
    },
    graph: {
      nodes: [
        { nodeId: "N_SQL_1", title: "SQL Basics", nodeType: "skill", state: "completed", stageNumber: 1 },
        { nodeId: "N_PROJ_1", title: "Sales Funnel Analysis", nodeType: "project", state: "in_progress", stageNumber: 1 },
        { nodeId: "N_INT_1", title: "Case Study Interview", nodeType: "interview_readiness", state: "locked", stageNumber: 2 },
        { nodeId: "N_JOB_1", title: "Portfolio Review", nodeType: "job_readiness", state: "locked", stageNumber: 2 },
      ],
    },
  };

  const result = deriveJourneyData(tree);

  assert.equal(result.stages.length, 2);
  assert.equal(result.stages[0].id, "sql-core");
  assert.equal(result.stages[0].nodes.length, 2);
  assert.equal(result.ungroupedNodes.length, 0);
  assert.deepEqual(
    result.milestones.map((m) => [m.node.nodeId, m.eyebrow]),
    [
      ["N_PROJ_1", "PROJECT MILESTONE"],
      ["N_INT_1", "CAREER MILESTONE"],
      ["N_JOB_1", "CAREER MILESTONE"],
    ],
  );
  assert.deepEqual(
    result.jobReadinessNodes.map((n) => n.nodeId),
    ["N_INT_1", "N_JOB_1"],
  );
});

test("deriveJourneyData falls back cleanly to stageNumber grouping for arbitrary roles when stages array is omitted", () => {
  const tree = {
    roadmap: { roleId: "role-ux-researcher" },
    graph: {
      nodes: [
        { nodeId: "UX_1", title: "User Interviews", nodeType: "skill", state: "unlocked", stageNumber: 1 },
        { nodeId: "UX_2", title: "Usability Audit", nodeType: "assessment", state: "locked", stageNumber: 2 },
      ],
    },
  };

  const result = deriveJourneyData(tree);

  assert.equal(result.stages.length, 2);
  assert.equal(result.stages[0].title, "Stage 1");
  assert.equal(result.stages[1].title, "Stage 2");
  assert.equal(result.milestones.length, 1);
  assert.equal(result.milestones[0].eyebrow, "ASSESSMENT CHECKPOINT");
});
