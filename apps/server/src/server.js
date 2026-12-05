import { createApp } from "./app.js";
import { connectDatabase, disconnectDatabase } from "./config/database.js";
import { env } from "./config/env.js";
import "./models/ExternalCacheEntry.js";
import "./models/RateLimitBucket.js";
import "./models/InterviewSession.js";
import "./models/InterviewTurn.js";
import "./models/InterviewEvaluation.js";
import "./models/CoachMemoryEntry.js";
import "./models/CoachMessage.js";
import "./models/ApplicationOutcome.js";
import "./models/InstitutionOrganization.js";
import "./models/InstitutionMembership.js";
import "./models/EmployerOrganization.js";
import "./models/EmployerMembership.js";
import "./models/EmployerJobPosting.js";
import "./models/EmployerShortlist.js";
import "./models/InterviewSchedule.js";
import "./models/AuditEvent.js";
import "./models/ProofDossier.js";
import "./models/VerifiedJobApplication.js";
import "./models/JobMatchHistory.js";
import "./models/CompanyPrepPlan.js";
import { ensureCatalogReady } from "./scripts/publish-all-industries-catalog.js";
import { ensureCompaniesSeeded } from "./modules/companies/companies.seed.js";

let server;
let shuttingDown = false;
const wait = (milliseconds) =>
  new Promise((resolve) => setTimeout(resolve, milliseconds));

async function keepDatabaseConnected() {
  if (!env.MONGODB_URI) {
    console.warn("MONGODB_URI not set — TalentBridge API started without a MongoDB connection.");
    return;
  }
  while (!shuttingDown) {
    try {
      const connected = await connectDatabase();
      if (connected) {
        console.log("TalentBridge MongoDB connection established.");
        await ensureCatalogReady({ logger: console });
        await ensureCompaniesSeeded().catch((seedErr) => {
          console.warn("Company seed/backfill warning:", seedErr?.message || seedErr);
        });
      }
      return;
    } catch (error) {
      console.warn("MongoDB not connected — some API features may be unavailable:", error?.message || error);
      await wait(15000);
    }
  }
}

async function start() {
  const app = createApp();
  server = app.listen(env.PORT, "0.0.0.0", () => {
    console.log(`TalentBridge API listening on http://0.0.0.0:${env.PORT}`);
  });
  void keepDatabaseConnected();
}

async function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`Received ${signal}; shutting down TalentBridge API.`);
  if (server) await new Promise((resolve) => server.close(resolve));
  await disconnectDatabase().catch(() => undefined);
  process.exit(0);
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));

await start();
