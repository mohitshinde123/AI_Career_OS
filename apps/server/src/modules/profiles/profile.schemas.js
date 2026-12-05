import { z } from 'zod';
import {
  CURRENT_STATUS_VALUES, EDUCATION_VALUES, EXPERIENCE_VALUES,
  CAREER_GOAL_VALUES, WORK_PREFERENCE_VALUES,
} from '@talentbridge/contracts';
import {
  CAREER_TRACK_VALUES,
  EXPERIENCE_BAND_VALUES,
  inferCareerTrack,
  mapBandToDefaultYears,
  mapExperienceLevelToBand,
  mapYearsToExperienceBand,
} from '../companies/experience-band.js';

export const currentStatusValues = CURRENT_STATUS_VALUES;
export const educationValues = EDUCATION_VALUES;
export const experienceValues = EXPERIENCE_VALUES;

export const PUBLIC_HANDLE_REGEX = /^[a-z0-9](?:[a-z0-9-]{1,28}[a-z0-9])?$/;

export const RESERVED_PUBLIC_HANDLES = new Set([
  'admin',
  'api',
  'assessments',
  'auth',
  'career-selection',
  'coach',
  'dashboard',
  'evidence',
  'health',
  'help',
  'industries',
  'interviews',
  'login',
  'logout',
  'onboarding',
  'outcomes',
  'privacy',
  'profile',
  'profiles',
  'public',
  'resumes',
  'roadmap',
  'roles',
  'settings',
  'sign-in',
  'sign-up',
  'support',
  'talentbridge',
  'terms',
  'user',
  'users',
]);

const optionalPublicHandle = z.preprocess(
  (value) => {
    if (value === undefined) return undefined;
    if (value === null) return '';
    return String(value).trim().toLowerCase().replace(/^@+/, '');
  },
  z
    .string()
    .max(30)
    .refine(
      (value) => value === '' || PUBLIC_HANDLE_REGEX.test(value),
      {
        message: 'Handle must be 3–30 lowercase letters, numbers, or hyphens, starting and ending with a letter or number.',
      },
    )
    .refine(
      (value) => value === '' || !RESERVED_PUBLIC_HANDLES.has(value),
      {
        message: 'This public handle is reserved. Please choose another handle.',
      },
    )
    .optional(),
);

export const COHORT_INVITE_CODE_REGEX = /^[A-Z0-9][A-Z0-9-]{2,22}[A-Z0-9]$/;

const optionalCohortInviteCode = z.preprocess(
  (value) => {
    if (value === undefined) return undefined;
    if (value === null) return '';
    return String(value).trim().toUpperCase();
  },
  z
    .string()
    .max(24)
    .refine(
      (value) => value === '' || COHORT_INVITE_CODE_REGEX.test(value),
      {
        message: 'Cohort invite code must be 4–24 uppercase letters, numbers, or hyphens.',
      },
    )
    .optional(),
);

const preferredName = z.string().trim().max(80).optional().default('');
const location = z.string().trim().max(120).optional().default('');
const targetInterest = z.string().trim().max(300).optional().default('');
const constraints = z.string().trim().max(1000).optional().default('');
const careerPreferences = z.string().trim().max(500).optional().default('');
const targetRole = z.string().trim().max(120).optional().default('');
const targetTimeline = z.string().trim().max(80).optional().default('');
const strengthsNotes = z.string().trim().max(800).optional().default('');
const mainGoal = z.preprocess((value) => value === '' ? undefined : value, z.enum(CAREER_GOAL_VALUES).optional());
const workPreferences = z.array(z.enum(WORK_PREFERENCE_VALUES)).max(4).optional().default([]);
const strengths = z.array(z.string().trim().min(1).max(60)).max(30).optional().default([]).refine(
  (items) => new Set(items.map((item) => item.toLowerCase())).size === items.length,
  { message: 'Strengths must not contain duplicates.' },
);
const onboardingStep = z.number().int().min(1).max(4).optional();
const weeklyAvailabilityHours = z.preprocess(
  (value) => value === '' || value === null || value === undefined ? undefined : Number(value),
  z.number().int().min(0).max(168).optional(),
);
const currentStatus = z.enum(currentStatusValues);
const highestEducation = z.enum(educationValues);
const experienceLevel = z.enum(experienceValues);
const optionalCurrentStatus = z.preprocess((value) => value === '' ? undefined : value, currentStatus.optional());
const optionalHighestEducation = z.preprocess((value) => value === '' ? undefined : value, highestEducation.optional());
const optionalExperienceLevel = z.preprocess((value) => value === '' ? undefined : value, experienceLevel.optional());
const optionalExperienceBand = z.preprocess(
  (value) => value === '' || value === null ? undefined : value,
  z.enum(EXPERIENCE_BAND_VALUES).optional(),
);
const optionalCareerTrack = z.preprocess(
  (value) => value === '' || value === null ? undefined : value,
  z.enum(CAREER_TRACK_VALUES).optional(),
);
const optionalYearsOfExperience = z.preprocess(
  (value) => value === '' || value === null || value === undefined ? undefined : Number(value),
  z.number().min(0).max(50).optional(),
);

const granularConsentsInputSchema = z.object({
  aiProcessing: z.boolean().optional(),
  collegeShare: z.boolean().optional(),
  employerShare: z.boolean().optional(),
}).strict().refine((data) => Object.keys(data).length > 0, {
  message: 'Provide at least one granular consent flag.',
});

export const onboardingSchema = z.object({
  preferredName,
  location,
  targetInterest,
  constraints,
  weeklyAvailabilityHours,
  careerPreferences,
  profilePersonalizationConsent: z.boolean().optional().default(false),
  granularConsents: granularConsentsInputSchema.optional(),
  currentStatus,
  highestEducation,
  experienceLevel,
  experienceBand: optionalExperienceBand,
  careerTrack: optionalCareerTrack,
  yearsOfExperience: optionalYearsOfExperience,
  mainGoal: z.enum(CAREER_GOAL_VALUES),
  targetRole: z.string().trim().min(1).max(120),
  targetTimeline,
  workPreferences,
  strengths,
  strengthsNotes,
  onboardingStep: onboardingStep.optional().default(4),
}).strict();

export const profileUpdateSchema = z.object({
  preferredName: z.string().trim().max(80).optional(),
  location: z.string().trim().max(120).optional(),
  targetInterest: z.string().trim().max(300).optional(),
  constraints: z.string().trim().max(1000).optional(),
  weeklyAvailabilityHours,
  careerPreferences: z.string().trim().max(500).optional(),
  profilePersonalizationConsent: z.boolean().optional(),
  granularConsents: granularConsentsInputSchema.optional(),
  currentStatus: optionalCurrentStatus,
  highestEducation: optionalHighestEducation,
  experienceLevel: optionalExperienceLevel,
  experienceBand: optionalExperienceBand,
  careerTrack: optionalCareerTrack,
  yearsOfExperience: optionalYearsOfExperience,
  mainGoal,
  targetRole: z.string().trim().max(120).optional(),
  targetTimeline: z.string().trim().max(80).optional(),
  workPreferences: z.array(z.enum(WORK_PREFERENCE_VALUES)).max(4).optional(),
  strengths: z.array(z.string().trim().min(1).max(60)).max(30).optional().refine(
    (items) => items === undefined || new Set(items.map((item) => item.toLowerCase())).size === items.length,
    { message: 'Strengths must not contain duplicates.' },
  ),
  strengthsNotes: z.string().trim().max(800).optional(),
  githubUsername: z
    .string()
    .trim()
    .max(39)
    .refine(
      (value) => value === '' || /^[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,37}[a-zA-Z0-9])?$/.test(value),
      { message: 'Enter a valid GitHub username (letters, numbers, single hyphens, max 39 chars).' },
    )
    .optional(),
  handle: optionalPublicHandle,
  isPublicProfileEnabled: z.boolean().optional(),
  publicProfileHeadline: z.string().trim().max(160).optional(),
  cohortInviteCode: optionalCohortInviteCode,
  onboardingStep,
}).strict().refine((data) => Object.keys(data).length > 0, {
  message: 'Provide at least one supported profile field to update.',
});

export const MAX_AVATAR_DATA_URL_BYTES = 300 * 1024;
export const AVATAR_DATA_URL_REGEX = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/;

export const profileAvatarSchema = z.object({
  avatarUrl: z
    .union([z.null(), z.string().trim()])
    .transform((value) => (value === null ? '' : value))
    .refine(
      (value) => value === '' || AVATAR_DATA_URL_REGEX.test(value),
      { message: 'Profile photo must be a valid JPEG, PNG, or WebP base64 image.' },
    )
    .refine(
      (value) => value === '' || Buffer.byteLength(value, 'utf8') <= MAX_AVATAR_DATA_URL_BYTES,
      { message: 'Profile photo exceeds the 300KB payload limit.' },
    ),
}).strict();

const GRANULAR_CONSENT_AUDIT_MAP = [
  ['aiProcessing', 'ai_processing'],
  ['collegeShare', 'college_share'],
  ['employerShare', 'employer_share'],
];

/**
 * Pure helper computing append-only DPDP consent audit entries whenever
 * `profilePersonalizationConsent` or any `granularConsents.*` flag is set or changed.
 */
export function buildConsentAuditEntries(
  existingProfile,
  incomingData,
  { source = 'profile_update', recordedAt = new Date() } = {},
) {
  const entries = [];
  const hasExisting = Boolean(existingProfile);

  if (typeof incomingData?.profilePersonalizationConsent === 'boolean') {
    const previousValue = hasExisting ? Boolean(existingProfile.profilePersonalizationConsent) : null;
    if (!hasExisting || previousValue !== incomingData.profilePersonalizationConsent) {
      entries.push({
        consentType: 'profile_personalization',
        previousValue,
        newValue: incomingData.profilePersonalizationConsent,
        source,
        recordedAt,
      });
    }
  }

  if (incomingData?.granularConsents && typeof incomingData.granularConsents === 'object') {
    const existingGranular = existingProfile?.granularConsents || {};
    for (const [fieldName, consentType] of GRANULAR_CONSENT_AUDIT_MAP) {
      if (typeof incomingData.granularConsents[fieldName] === 'boolean') {
        const nextValue = incomingData.granularConsents[fieldName];
        const previousValue = hasExisting && typeof existingGranular[fieldName] === 'boolean'
          ? existingGranular[fieldName]
          : (hasExisting ? false : null);
        if (!hasExisting || previousValue !== nextValue) {
          entries.push({
            consentType,
            previousValue,
            newValue: nextValue,
            source,
            recordedAt,
          });
        }
      }
    }
  }

  return entries;
}

export function toPublicProfile(profile) {
  if (!profile) return null;
  const granular = profile.granularConsents || {};
  const auditLog = Array.isArray(profile.consentAuditLog) ? profile.consentAuditLog : [];
  const derivedBand = profile.experienceBand
    || mapExperienceLevelToBand(profile.experienceLevel)
    || mapYearsToExperienceBand(profile.yearsOfExperience || 0);
  const derivedYears = typeof profile.yearsOfExperience === 'number' && Number.isFinite(profile.yearsOfExperience)
    ? profile.yearsOfExperience
    : mapBandToDefaultYears(derivedBand);
  const derivedTrack = inferCareerTrack({
    careerTrack: profile.careerTrack,
    experienceBand: derivedBand,
    yearsOfExperience: derivedYears,
    currentStatus: profile.currentStatus,
    mainGoal: profile.mainGoal,
  });

  return {
    preferredName: profile.preferredName || '',
    avatarUrl: profile.avatarUrl || '',
    currentStatus: profile.currentStatus || '',
    highestEducation: profile.highestEducation || '',
    experienceLevel: profile.experienceLevel || '',
    experienceBand: derivedBand,
    careerTrack: derivedTrack,
    yearsOfExperience: derivedYears,
    location: profile.location || '',
    targetInterest: profile.targetInterest || '',
    constraints: profile.constraints || '',
    weeklyAvailabilityHours: profile.weeklyAvailabilityHours ?? null,
    careerPreferences: profile.careerPreferences || '',
    profilePersonalizationConsent: Boolean(profile.profilePersonalizationConsent),
    granularConsents: {
      aiProcessing: Boolean(granular.aiProcessing),
      collegeShare: Boolean(granular.collegeShare),
      employerShare: Boolean(granular.employerShare),
    },
    consentAuditLog: auditLog.map((entry) => ({
      consentType: entry.consentType,
      previousValue: typeof entry.previousValue === 'boolean' ? entry.previousValue : null,
      newValue: Boolean(entry.newValue),
      source: entry.source || 'profile_update',
      recordedAt: entry.recordedAt || null,
    })),
    mainGoal: profile.mainGoal || '',
    targetRole: profile.targetRole || '',
    selectedIndustryId: profile.selectedIndustryId || '',
    selectedRoleId: profile.selectedRoleId || '',
    selectedRolePathVersionId: profile.selectedRolePathVersionId ? String(profile.selectedRolePathVersionId) : '',
    targetTimeline: profile.targetTimeline || '',
    workPreferences: Array.isArray(profile.workPreferences) ? profile.workPreferences : [],
    strengths: Array.isArray(profile.strengths) ? profile.strengths : [],
    strengthsNotes: profile.strengthsNotes || '',
    githubUsername: profile.githubUsername || '',
    handle: profile.handle || '',
    isPublicProfileEnabled: Boolean(profile.isPublicProfileEnabled),
    publicProfileHeadline: profile.publicProfileHeadline || '',
    cohortInviteCode: profile.cohortInviteCode || '',
    onboardingStep: profile.onboardingStep || 1,
    onboardingCompletedAt: profile.onboardingCompletedAt || null,
    createdAt: profile.createdAt,
    updatedAt: profile.updatedAt,
  };
}
