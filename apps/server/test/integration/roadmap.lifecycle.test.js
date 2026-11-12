import test from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { randomUUID } from "node:crypto";

import { env } from "../../src/config/env.js";

import { Roadmap } from "../../src/models/Roadmap.js";
import { RoadmapVersion } from "../../src/models/RoadmapVersion.js";
import { RoleRoadmapDefinition } from "../../src/models/RoleRoadmapDefinition.js";
import { RoleRoadmapNode } from "../../src/models/RoleRoadmapNode.js";
import { RoleRoadmapEdge } from "../../src/models/RoleRoadmapEdge.js";
import { RoadmapNodeProgress } from "../../src/models/RoadmapNodeProgress.js";
import { RoadmapTaskEvidence } from "../../src/models/RoadmapTaskEvidence.js";
import { RoadmapProgressEvent } from "../../src/models/RoadmapProgressEvent.js";

import {
  startRoadmapNode,
  submitRoadmapNodeEvidence,
  completeRoadmapNode,
} from "../../src/modules/roadmaps/roadmap.service.js";

const NODE_A = "NODE_LIFECYCLE_A";
const NODE_B = "NODE_LIFECYCLE_B";

function getConfirmedDatabaseName() {
  if (env.NODE_ENV !== "development") {
    throw new Error(
      "Lifecycle integration tests are permitted only in development mode.",
    );
  }

  if (!env.TB_TEST_MONGODB_URI) {
    throw new Error(
      "TB_TEST_MONGODB_URI must point to the dedicated isolated test database.",
    );
  }

  if (
    process.env.TB_ALLOW_DEV_DB_LIFECYCLE_TESTS !== "YES_I_ACCEPT_SCOPED_WRITES"
  ) {
    throw new Error(
      "Explicit development database test permission is missing.",
    );
  }

  const expectedDatabaseName = process.env.TB_EXPECTED_DB_NAME?.trim();

  if (expectedDatabaseName !== "test") {
    throw new Error("Expected development database name must be exactly test.");
  }

  return expectedDatabaseName;
}

function makeKey(runId, operation) {
  return `tb-lifecycle-${runId}-${operation}`;
}

function sourceReference() {
  return {
    title: "TalentBridge lifecycle test fixture",
    publisher: "TalentBridge automated test",
    url: "https://example.org/talentbridge-lifecycle-test",
    checkedAt: new Date(),
    usageBasis: "Isolated automated integration test",
    usageNotes: "Not part of the published learning curriculum.",
  };
}

function makeNode({
  definitionId,
  rolePathVersionId,
  nodeId,
  title,
  reviewerId,
}) {
  const now = new Date();

  return {
    definitionId,
    rolePathVersionId,
    graphVersion: 1,
    nodeId,
    nodeType: "skill",
    title,
    description: `Temporary integration test activity: ${title}.`,
    availability: "available",
    skillId: null,

    effortEstimate: {
      status: "unknown",
    },

    requiredEvidence: [
      {
        evidenceType: "self_report",
        description: "Describe the work completed for this test activity.",
        required: true,
      },
    ],

    completionValidator: {
      status: "configured",
      validatorKey: "evidence_submission",
      version: 1,
      config: {
        minimumEvidenceCount: 1,
      },
    },

    verificationPolicy: {
      status: "not_required",
    },

    sourceReferences: [sourceReference()],
    contentReviewStatus: "approved",
    reviewerClerkUserId: reviewerId,
    reviewedAt: now,
  };
}

test(
  "roadmap lifecycle persists progress, evidence, events and prerequisite eligibility",
  { timeout: 90000 },
  async () => {
    const databaseName = getConfirmedDatabaseName();

    const runId = randomUUID().replaceAll("-", "");
    const runMarker = `tb-lifecycle-test-${runId}`;

    const ownerUserId = new mongoose.Types.ObjectId();
    const careerGoalId = new mongoose.Types.ObjectId();
    const rolePathVersionId = new mongoose.Types.ObjectId();

    const definitionId = new mongoose.Types.ObjectId();
    const roadmapId = new mongoose.Types.ObjectId();
    const roadmapVersionId = new mongoose.Types.ObjectId();

    const user = {
      _id: ownerUserId,
      clerkUserId: runMarker,
    };

    let connected = false;

    console.log(
      `Running isolated lifecycle fixtures in database: ${databaseName}`,
    );
    console.log(`Temporary fixture marker: ${runMarker}`);

    try {
      await mongoose.connect(env.TB_TEST_MONGODB_URI, {
        serverSelectionTimeoutMS: 10000,
        autoIndex: false,
        autoCreate: false,
      });

      connected = true;

      const actualDatabaseName = mongoose.connection.db?.databaseName;

      if (actualDatabaseName !== databaseName) {
        throw new Error(
          `Database safety check failed. Expected ${databaseName}, connected to ${actualDatabaseName}.`,
        );
      }

      console.log("Confirmed connected database:", actualDatabaseName);

      // Ensure the unique indexes used by idempotency are available.
      await Promise.all([
        Roadmap.init(),
        RoadmapVersion.init(),
        RoleRoadmapDefinition.init(),
        RoleRoadmapNode.init(),
        RoleRoadmapEdge.init(),
        RoadmapNodeProgress.init(),
        RoadmapTaskEvidence.init(),
        RoadmapProgressEvent.init(),
      ]);

      const now = new Date();

      // Archived test definitions are accepted by the existing
      // candidate roadmap graph loader. They do not modify published data.
      await RoleRoadmapDefinition.create({
        _id: definitionId,
        roleId: "lifecycle-integration-test",
        rolePathVersionId,
        graphVersion: 1,
        geographyScope: "global",
        schemaVersion: 1,
        status: "archived",
        reviewStatus: "approved",
        validationStatus: "passed",
        sourceReferences: [sourceReference()],
        createdByClerkUserId: runMarker,
      });

      await RoleRoadmapNode.create([
        makeNode({
          definitionId,
          rolePathVersionId,
          nodeId: NODE_A,
          title: "Lifecycle test activity A",
          reviewerId: runMarker,
        }),
        makeNode({
          definitionId,
          rolePathVersionId,
          nodeId: NODE_B,
          title: "Lifecycle test activity B",
          reviewerId: runMarker,
        }),
      ]);

      await RoleRoadmapEdge.create({
        definitionId,
        rolePathVersionId,
        graphVersion: 1,
        edgeId: "EDGE_LIFECYCLE_A_B",
        sourceNodeId: NODE_A,
        targetNodeId: NODE_B,
        edgeType: "required_prerequisite",
        prerequisiteState: "completed",
        rationale: "B requires completion of A.",
        sourceReferences: [sourceReference()],
        contentReviewStatus: "approved",
        reviewerClerkUserId: runMarker,
        reviewedAt: now,
      });

      await Roadmap.create({
        _id: roadmapId,
        ownerUserId,
        clerkUserId: runMarker,
        careerGoalId,
        roleId: "lifecycle-integration-test",
        rolePathVersionId,
        definitionId,
        graphVersion: 1,
        status: "active",
      });

      await RoadmapVersion.create({
        _id: roadmapVersionId,
        roadmapId,
        ownerUserId,
        careerGoalId,
        rolePathVersionId,
        definitionId,
        graphVersion: 1,
        version: 1,
        status: "accepted",
        acceptedAt: now,
        createdByClerkUserId: runMarker,
      });

      await Roadmap.updateOne(
        {
          _id: roadmapId,
          ownerUserId,
          clerkUserId: runMarker,
        },
        {
          $set: {
            activeRoadmapVersionId: roadmapVersionId,
          },
        },
      );

      await RoadmapNodeProgress.create([
        {
          ownerUserId,
          clerkUserId: runMarker,
          roadmapId,
          roadmapVersionId,
          definitionId,
          graphVersion: 1,
          nodeId: NODE_A,
          state: "unlocked",
          blockedBy: [],
          evidenceIds: [],
        },
        {
          ownerUserId,
          clerkUserId: runMarker,
          roadmapId,
          roadmapVersionId,
          definitionId,
          graphVersion: 1,
          nodeId: NODE_B,
          state: "locked",
          blockedBy: [NODE_A],
          evidenceIds: [],
        },
      ]);

      // 1. A locked activity cannot be started.
      await assert.rejects(
        () =>
          startRoadmapNode(user, roadmapId, NODE_B, {
            idempotencyKey: makeKey(runId, "start-locked-b"),
          }),
        (error) => error.code === "ROADMAP_NODE_LOCKED",
      );

      // 2. Start the first unlocked activity.
      const startInput = {
        idempotencyKey: makeKey(runId, "start-a"),
      };

      const startResult = await startRoadmapNode(
        user,
        roadmapId,
        NODE_A,
        startInput,
      );

      assert.equal(startResult.state, "in_progress");
      assert.equal(startResult.alreadyProcessed, false);

      // 3. Replaying the same start request must not create another event.
      const duplicateStart = await startRoadmapNode(
        user,
        roadmapId,
        NODE_A,
        startInput,
      );

      assert.equal(duplicateStart.alreadyProcessed, true);
      assert.equal(duplicateStart.state, "in_progress");

      // 4. Completion without evidence must be rejected.
      const completeInput = {
        idempotencyKey: makeKey(runId, "complete-a"),
      };

      await assert.rejects(
        () => completeRoadmapNode(user, roadmapId, NODE_A, completeInput),
        (error) => error.code === "ROADMAP_EVIDENCE_INCOMPLETE",
      );

      // 5. Submit a real persisted test evidence record.
      const evidenceInput = {
        idempotencyKey: makeKey(runId, "evidence-a"),
        evidenceType: "self_report",
        description:
          "Integration test evidence: the learner completed the temporary activity and documented the work.",
      };

      const evidenceResult = await submitRoadmapNodeEvidence(
        user,
        roadmapId,
        NODE_A,
        evidenceInput,
      );

      assert.equal(evidenceResult.alreadyProcessed, false);
      assert.equal(evidenceResult.evidence.status, "submitted");

      const savedEvidence = await RoadmapTaskEvidence.findOne({
        _id: evidenceResult.evidence.id,
        ownerUserId,
        clerkUserId: runMarker,
        roadmapId,
        roadmapVersionId,
        nodeId: NODE_A,
      }).lean();

      assert.ok(savedEvidence);
      assert.equal(savedEvidence.evidenceType, "self_report");
      assert.equal(savedEvidence.status, "submitted");

      const progressWithEvidence = await RoadmapNodeProgress.findOne({
        ownerUserId,
        roadmapId,
        roadmapVersionId,
        nodeId: NODE_A,
      }).lean();

      assert.ok(
        progressWithEvidence.evidenceIds.some(
          (id) => String(id) === String(savedEvidence._id),
        ),
      );

      // 6. Replaying the evidence request must return the same record.
      const duplicateEvidence = await submitRoadmapNodeEvidence(
        user,
        roadmapId,
        NODE_A,
        evidenceInput,
      );

      assert.equal(duplicateEvidence.alreadyProcessed, true);
      assert.equal(duplicateEvidence.evidence.id, evidenceResult.evidence.id);

      // 7. Reusing an idempotency key for another node must be rejected.
      await assert.rejects(
        () => submitRoadmapNodeEvidence(user, roadmapId, NODE_B, evidenceInput),
        (error) => error.code === "IDEMPOTENCY_KEY_REUSED",
      );

      // 8. Complete A after its evidence validator passes.
      const completionResult = await completeRoadmapNode(
        user,
        roadmapId,
        NODE_A,
        completeInput,
      );

      assert.equal(completionResult.state, "completed");
      assert.equal(completionResult.verified, false);

      // 9. Replaying completion must not create another event.
      const duplicateCompletion = await completeRoadmapNode(
        user,
        roadmapId,
        NODE_A,
        completeInput,
      );

      assert.equal(duplicateCompletion.alreadyProcessed, true);
      assert.equal(duplicateCompletion.state, "completed");

      // 10. A different owner must not access this roadmap.
      const otherUser = {
        _id: new mongoose.Types.ObjectId(),
        clerkUserId: `${runMarker}-other`,
      };

      await assert.rejects(
        () =>
          startRoadmapNode(otherUser, roadmapId, NODE_A, {
            idempotencyKey: makeKey(runId, "other-owner-start"),
          }),
        (error) => error.code === "ROADMAP_NOT_FOUND",
      );

      // 11. Verify persisted states and automatic prerequisite unlocking.
      const finalA = await RoadmapNodeProgress.findOne({
        ownerUserId,
        clerkUserId: runMarker,
        roadmapId,
        roadmapVersionId,
        nodeId: NODE_A,
      }).lean();

      const finalB = await RoadmapNodeProgress.findOne({
        ownerUserId,
        clerkUserId: runMarker,
        roadmapId,
        roadmapVersionId,
        nodeId: NODE_B,
      }).lean();

      assert.equal(finalA.state, "completed");
      assert.ok(finalA.completedAt);
      assert.equal(finalA.completionValidatorVersion, 1);

      assert.equal(finalB.state, "unlocked");
      assert.deepEqual(finalB.blockedBy, []);

      // 12. Verify exactly one event for each successful lifecycle operation.
      const events = await RoadmapProgressEvent.find({
        ownerUserId,
        clerkUserId: runMarker,
        roadmapId,
        roadmapVersionId,
      }).lean();

      assert.equal(events.length, 3);

      assert.equal(
        events.filter((event) => event.eventType === "node_started").length,
        1,
      );

      assert.equal(
        events.filter((event) => event.eventType === "evidence_submitted")
          .length,
        1,
      );

      assert.equal(
        events.filter((event) => event.eventType === "node_completed").length,
        1,
      );

      console.log("Lifecycle integration assertions passed.");
    } finally {
      if (connected) {
        // Cleanup is restricted to records carrying this run's unique marker.
        // No collection or database is dropped.
        await RoadmapProgressEvent.deleteMany({
          clerkUserId: runMarker,
        });

        await RoadmapTaskEvidence.deleteMany({
          clerkUserId: runMarker,
        });

        await RoadmapNodeProgress.deleteMany({
          clerkUserId: runMarker,
        });

        await RoadmapVersion.deleteMany({
          createdByClerkUserId: runMarker,
        });

        await Roadmap.deleteMany({
          clerkUserId: runMarker,
        });

        await RoleRoadmapEdge.deleteMany({
          definitionId,
        });

        await RoleRoadmapNode.deleteMany({
          definitionId,
        });

        await RoleRoadmapDefinition.deleteOne({
          _id: definitionId,
          createdByClerkUserId: runMarker,
        });

        await mongoose.disconnect();

        console.log(`Temporary lifecycle fixtures cleaned up: ${runMarker}`);
      }
    }
  },
);
