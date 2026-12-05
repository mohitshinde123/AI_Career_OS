/**
 * Phase 12 Expansion — Campus / Institution TPO Dashboard Service.
 *
 * Strict DPDP Consent Boundary:
 * - Queries CareerProfile strictly with `{ cohortInviteCode: org.cohortCode, 'granularConsents.collegeShare': true }`.
 * - Students with `collegeShare !== true` are NEVER counted, NEVER queried for readiness,
 *   and NEVER surfaced in cohort analytics or CSV exports.
 */

import { CareerProfile } from '../../models/CareerProfile.js';
import { SkillGapSnapshot } from '../../models/SkillGapSnapshot.js';
import { PortfolioReadinessSnapshot } from '../../models/PortfolioReadinessSnapshot.js';
import { EvidenceItem } from '../../models/EvidenceItem.js';
import { resolveActiveInstitutionContext } from '../../middleware/require-role.js';
import { PUBLIC_VERIFIED_TIERS } from '../public-profile/public-profile.service.js';

export const CAMPUS_CONSENT_DISCLAIMER =
  'Cohort metrics strictly include students who entered your institution cohort invite code AND opted into Institution & Placement Cell Sharing (DPDP). Unconsented students remain completely private.';

function runQuery(query) {
  if (!query) return Promise.resolve([]);
  return typeof query.lean === 'function' ? query.lean() : Promise.resolve(query);
}

function escapeCsvCell(value) {
  const raw = String(value ?? '');
  // Mitigate spreadsheet formula injection (=, +, -, @, tab, CR).
  const neutralized = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  if (/[",\n\r]/.test(neutralized)) {
    return `"${neutralized.replace(/"/g, '""')}"`;
  }
  return neutralized;
}

function averageOrNull(values) {
  const valid = values.filter((v) => Number.isFinite(v));
  if (valid.length === 0) return null;
  return Math.round(valid.reduce((sum, v) => sum + v, 0) / valid.length);
}

export async function getCampusOverview(user, { models: overrides = {} } = {}) {
  const { membership, organization } = await resolveActiveInstitutionContext(user, { models: overrides });

  const ProfileModel = overrides.CareerProfile || CareerProfile;
  const SkillGapModel = overrides.SkillGapSnapshot || SkillGapSnapshot;
  const PortfolioModel = overrides.PortfolioReadinessSnapshot || PortfolioReadinessSnapshot;
  const EvidenceModel = overrides.EvidenceItem || EvidenceItem;

  // Database-layer DPDP consent filter: MUST match BOTH cohortCode AND collegeShare === true.
  const rawProfiles = await runQuery(
    ProfileModel.find({
      cohortInviteCode: organization.cohortCode,
      'granularConsents.collegeShare': true,
    }),
  );

  // Defensive JS-layer enforcement in case stubbed queries return broader sets.
  const consentedProfiles = (Array.isArray(rawProfiles) ? rawProfiles : []).filter(
    (profile) => (
      profile
      && String(profile.cohortInviteCode || '').toUpperCase() === organization.cohortCode
      && profile.granularConsents?.collegeShare === true
    ),
  );

  const consentedOwnerIds = consentedProfiles.map((p) => p.ownerUserId).filter(Boolean);

  let skillGaps = [];
  let portfolios = [];
  let verifiedEvidence = [];

  if (consentedOwnerIds.length > 0) {
    const [sgDocs, prDocs, evDocs] = await Promise.all([
      runQuery(SkillGapModel.find({ ownerUserId: { $in: consentedOwnerIds } })),
      runQuery(PortfolioModel.find({ ownerUserId: { $in: consentedOwnerIds } })),
      runQuery(
        EvidenceModel.find({
          ownerUserId: { $in: consentedOwnerIds },
          status: 'active',
          'verification.tier': { $in: PUBLIC_VERIFIED_TIERS },
        }),
      ),
    ]);
    skillGaps = Array.isArray(sgDocs) ? sgDocs : [];
    portfolios = Array.isArray(prDocs) ? prDocs : [];
    verifiedEvidence = Array.isArray(evDocs) ? evDocs : [];
  }

  const skillGapByOwner = new Map(skillGaps.map((doc) => [String(doc.ownerUserId), doc]));
  const portfolioByOwner = new Map(portfolios.map((doc) => [String(doc.ownerUserId), doc]));
  const verifiedCountByOwner = new Map();
  for (const item of verifiedEvidence) {
    if (item?.status === 'archived') continue;
    if (!PUBLIC_VERIFIED_TIERS.includes(item?.verification?.tier)) continue;
    const key = String(item.ownerUserId);
    verifiedCountByOwner.set(key, (verifiedCountByOwner.get(key) || 0) + 1);
  }

  // Aggregate skill gap heatmap strictly across consented students.
  const gapFrequency = new Map();
  for (const profile of consentedProfiles) {
    const sg = skillGapByOwner.get(String(profile.ownerUserId));
    const gaps = Array.isArray(sg?.gaps) ? sg.gaps : [];
    for (const gap of gaps) {
      const skillId = String(gap?.skillId || '').trim();
      if (!skillId) continue;
      const existing = gapFrequency.get(skillId) || {
        skillId,
        skillName: String(gap.skillName || skillId),
        affectedCount: 0,
      };
      existing.affectedCount += 1;
      gapFrequency.set(skillId, existing);
    }
  }

  const totalConsented = consentedProfiles.length;
  const skillGapHeatmap = [...gapFrequency.values()]
    .sort((a, b) => b.affectedCount - a.affectedCount)
    .slice(0, 12)
    .map((entry) => ({
      ...entry,
      affectedPercent: totalConsented > 0 ? Math.round((entry.affectedCount / totalConsented) * 100) : 0,
    }));

  const students = consentedProfiles.map((profile) => {
    const ownerKey = String(profile.ownerUserId);
    const sg = skillGapByOwner.get(ownerKey);
    const pr = portfolioByOwner.get(ownerKey);
    const verifiedProofCount = verifiedCountByOwner.get(ownerKey) || 0;

    const skillReadinessScore = Number.isFinite(Number(sg?.summary?.readinessScore))
      ? Math.round(Number(sg.summary.readinessScore))
      : null;
    const verifiedReadinessScore = Number.isFinite(Number(sg?.summary?.verifiedReadinessScore))
      ? Math.round(Number(sg.summary.verifiedReadinessScore))
      : null;
    const portfolioScore = Number.isFinite(Number(pr?.overallScore))
      ? Math.round(Number(pr.overallScore))
      : null;

    return {
      studentId: ownerKey,
      displayName: String(profile.preferredName || '').trim() || (profile.handle ? `@${profile.handle}` : 'Consented Student'),
      handle: profile.isPublicProfileEnabled && profile.handle ? String(profile.handle).toLowerCase() : '',
      targetRole: String(sg?.roleTitle || pr?.roleTitle || profile.targetRole || '').trim(),
      skillReadinessScore,
      verifiedReadinessScore,
      portfolioScore,
      portfolioBand: String(pr?.bandLabel || pr?.band || 'In Progress'),
      verifiedProofCount,
      updatedAt: profile.updatedAt || null,
    };
  });

  const interviewReadyCount = students.filter(
    (s) => (s.portfolioScore !== null && s.portfolioScore >= 75) || (s.verifiedReadinessScore !== null && s.verifiedReadinessScore >= 70),
  ).length;

  return {
    organization: {
      id: String(organization._id),
      name: organization.name,
      slug: organization.slug,
      cohortCode: organization.cohortCode,
      city: organization.city || '',
      domain: organization.domain || '',
      status: organization.status,
    },
    membershipRole: membership.role,
    metrics: {
      consentedStudentCount: totalConsented,
      averageSkillReadiness: averageOrNull(students.map((s) => s.skillReadinessScore)),
      averageVerifiedReadiness: averageOrNull(students.map((s) => s.verifiedReadinessScore)),
      averagePortfolioScore: averageOrNull(students.map((s) => s.portfolioScore)),
      interviewReadyCount,
      totalVerifiedArtifacts: students.reduce((acc, s) => acc + s.verifiedProofCount, 0),
    },
    skillGapHeatmap,
    students,
    disclaimer: CAMPUS_CONSENT_DISCLAIMER,
  };
}

export async function exportCampusCohortCsv(user, { models: overrides = {} } = {}) {
  const overview = await getCampusOverview(user, { models: overrides });
  const header = [
    'Display Name',
    'Public Handle',
    'Target Role',
    'Skill Readiness (%)',
    'Verified Readiness (%)',
    'Portfolio Score',
    'Portfolio Band',
    'Verified Proof Count',
  ];

  const rows = overview.students.map((student) => [
    student.displayName,
    student.handle ? `@${student.handle}` : '',
    student.targetRole,
    student.skillReadinessScore ?? '',
    student.verifiedReadinessScore ?? '',
    student.portfolioScore ?? '',
    student.portfolioBand,
    student.verifiedProofCount,
  ]);

  const csvLines = [header, ...rows].map((row) => row.map(escapeCsvCell).join(','));
  const safeSlug = String(overview.organization.slug || 'cohort').replace(/[^a-z0-9-_]/gi, '-');

  return {
    filename: `talentbridge-campus-${safeSlug}-readiness.csv`,
    csv: `${csvLines.join('\r\n')}\r\n`,
    rowCount: rows.length,
  };
}
