import test from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { randomUUID } from "node:crypto";

import { env } from "../../src/config/env.js";
import { Industry } from "../../src/models/Industry.js";
import { Role } from "../../src/models/Role.js";
import { RolePathVersion } from "../../src/models/RolePathVersion.js";
import { CareerGoal } from "../../src/models/CareerGoal.js";
import { CareerProfile } from "../../src/models/CareerProfile.js";
import {
  getCurrentCareerGoal,
  saveCareerGoal,
} from "../../src/modules/career-goals/career-goal.service.js";

function confirmTestDatabase() {
  if (env.NODE_ENV !== "development") {
    throw new Error("CareerGoal integration tests are permitted only in development mode.");
  }
  if (!env.TB_TEST_MONGODB_URI) {
    throw new Error("TB_TEST_MONGODB_URI must point to the dedicated isolated test database.");
  }
  if (process.env.TB_ALLOW_DEV_DB_LIFECYCLE_TESTS !== "YES_I_ACCEPT_SCOPED_WRITES") {
    throw new Error("Explicit development database test permission is missing.");
  }
  if (process.env.TB_EXPECTED_DB_NAME?.trim() !== "test") {
    throw new Error("Expected development database name must be exactly test.");
  }
}

function sourceReference() {
  return {
    title: "TalentBridge CareerGoal integration test fixture",
    publisher: "TalentBridge automated test",
    url: "https://example.org/talentbridge-career-goal-test",
    checkedAt: new Date(),
  };
}

test(
  "CareerGoal create, idempotent selection, superseding history and owner isolation",
  { timeout: 90000 },
  async () => {
    confirmTestDatabase();

    const runId = randomUUID().replaceAll("-", "").toLowerCase();
    const runMarker = `tb-career-goal-test-${runId}`;
    const industryId = `test-industry-${runId}`;
    const roleId = `test-role-${runId}`;
    const slug = `test-role-${runId}`;
    const ownerUserId = new mongoose.Types.ObjectId();
    const user = { _id: ownerUserId, clerkUserId: runMarker };
    let connected = false;

    try {
      await mongoose.connect(env.TB_TEST_MONGODB_URI, {
        serverSelectionTimeoutMS: 10000,
        autoIndex: false,
        autoCreate: false,
      });
      connected = true;

      const databaseName = mongoose.connection.db?.databaseName;
      if (databaseName !== "test") {
        throw new Error(`Database safety check failed. Expected test, connected to ${databaseName}.`);
      }

      await Promise.all([
        Industry.init(),
        Role.init(),
        RolePathVersion.init(),
        CareerGoal.init(),
        CareerProfile.init(),
      ]);

      await Industry.create({
        industryId,
        slug: industryId,
        name: "CareerGoal Test Industry",
        summary: "Temporary industry for lifecycle tests.",
        iconKey: "code",
        lifecycle: "published",
      });

      const [path] = await RolePathVersion.create([{
        roleId,
        version: 1,
        status: "published",
        reviewStatus: "approved",
        reviewedAt: new Date(),
        publishedAt: new Date(),
        sourceReferences: [sourceReference()],
      }]);

      await Role.create({
        roleId,
        slug,
        title: "CareerGoal Test Role",
        industryIds: [industryId],
        summary: "Temporary role for CareerGoal lifecycle tests.",
        lifecycle: "published",
        publishedPathVersion: 1,
        reviewedAt: new Date(),
        sourceReferences: [sourceReference()],
      });

      const firstInput = {
        industryId,
        roleId,
        rolePathVersionId: String(path._id),
        goalType: "next_opportunity",
        targetTimeline: "6 months",
        selectionSource: "career_directory",
        workPreferences: ["Remote"],
      };

      const firstGoal = await saveCareerGoal(user, firstInput);
      assert.ok(firstGoal.id);
      assert.equal(firstGoal.status, "active");

      const firstSaved = await CareerGoal.findOne({
        _id: firstGoal.id,
        ownerUserId,
        clerkUserId: runMarker,
        status: "active",
      }).lean();
      assert.ok(firstSaved);

      const repeatedGoal = await saveCareerGoal(user, {
        ...firstInput,
        workPreferences: ["Hybrid"],
      });
      assert.equal(repeatedGoal.id, firstGoal.id);

      const savedProfile = await CareerProfile.findOne({
        ownerUserId,
        clerkUserId: runMarker,
      }).lean();
      assert.deepEqual(savedProfile.workPreferences, ["Hybrid"]);

      const secondGoal = await saveCareerGoal(user, {
        ...firstInput,
        goalType: "career_direction",
        targetTimeline: "12 months",
      });
      assert.notEqual(secondGoal.id, firstGoal.id);
      assert.equal(secondGoal.status, "active");

      const history = await CareerGoal.find({ ownerUserId, clerkUserId: runMarker })
        .sort({ createdAt: 1 })
        .lean();
      assert.equal(history.length, 2);
      assert.equal(history[0].status, "superseded");
      assert.equal(history[1].status, "active");

      const otherUser = {
        _id: new mongoose.Types.ObjectId(),
        clerkUserId: `${runMarker}-other`,
      };
      const otherGoal = await getCurrentCareerGoal(otherUser);
      assert.equal(otherGoal.goal, null);

      console.log("CareerGoal lifecycle assertions passed.");
    } finally {
      if (connected) {
        await CareerGoal.deleteMany({ clerkUserId: runMarker });
        await CareerProfile.deleteMany({ clerkUserId: runMarker });
        await Role.deleteOne({ roleId, slug });
        await RolePathVersion.deleteMany({ roleId });
        await Industry.deleteOne({ industryId });
        await mongoose.disconnect();
        console.log(`Temporary CareerGoal fixtures cleaned up: ${runMarker}`);
      }
    }
  },
);
