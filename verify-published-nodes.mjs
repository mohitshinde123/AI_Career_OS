import mongoose from "mongoose";
import { env } from "./apps/server/src/config/env.js";
import { RolePathVersion } from "./apps/server/src/models/RolePathVersion.js";
import { RoleRoadmapDefinition } from "./apps/server/src/models/RoleRoadmapDefinition.js";
import { RoleRoadmapNode } from "./apps/server/src/models/RoleRoadmapNode.js";
import { validateRoadmapStageMapping } from "./apps/server/src/modules/roadmaps/roadmap-stage-gating.js";

async function main() {
  if (process.env.TALENTBRIDGE_EXPECTED_DB_NAME !== "test") {
    throw new Error("Blocked: TALENTBRIDGE_EXPECTED_DB_NAME must be test.");
  }

  if (process.env.NODE_ENV === "production") {
    throw new Error("Blocked: production environment.");
  }

  if (!env.TB_TEST_MONGODB_URI) {
    throw new Error("Blocked: TB_TEST_MONGODB_URI must point to the isolated test database.");
  }

  await mongoose.connect(env.TB_TEST_MONGODB_URI, {
    serverSelectionTimeoutMS: 10000,
    autoIndex: false,
    autoCreate: false
  });

  if (mongoose.connection.name !== "test") {
    throw new Error(`Blocked: connected database is ${mongoose.connection.name}, not test.`);
  }

  const path = await RolePathVersion.findOne({
    roleId: "full-stack-developer",
    version: 1
  }).lean();

  if (!path) throw new Error("Published role path v1 not found.");

  const definition = await RoleRoadmapDefinition.findOne({
    rolePathVersionId: path._id,
    graphVersion: 1,
    geographyScope: "global",
    geographyCode: null,
    status: "published"
  }).lean();

  if (!definition) throw new Error("Published global graph v1 not found.");

  const nodes = await RoleRoadmapNode.find({
    definitionId: definition._id
  }).select({ nodeId: 1, _id: 0 }).lean();

  const ids = nodes.map(node => node.nodeId).sort();
  const duplicates = ids.filter((id, index) => ids.indexOf(id) !== index);

  const mappingCheck = validateRoadmapStageMapping(nodes);
  console.log("Published node count:", ids.length);
  console.log("Duplicate published IDs:", [...new Set(duplicates)]);
  console.log("Stage mapping:", mappingCheck.valid ? "PASS" : "FAIL");
  for (const error of mappingCheck.errors) {
    console.log("STAGE MAPPING ERROR:", error);
  }
  console.log("Published node IDs:");
  console.log(ids.join("\n"));
  if (!mappingCheck.valid) {
    throw new Error("Published graph does not match the approved stage mapping.");
  }
}

main()
  .catch(error => {
    console.error("READ-ONLY NODE AUDIT FAILED:", error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    if (mongoose.connection.readyState === 1) {
      await mongoose.disconnect();
    }
  });
