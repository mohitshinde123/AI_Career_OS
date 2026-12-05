import { CareerProfile } from '../../models/CareerProfile.js';
import {
  inferCareerTrack,
  mapBandToDefaultYears,
  mapBandToExperienceLevel,
  mapExperienceLevelToBand,
} from '../companies/experience-band.js';
import { buildConsentAuditEntries, toPublicProfile } from './profile.schemas.js';

function prepareProfileUpdateOps(validatedData, existingProfile = null) {
  const { granularConsents, handle, ...rest } = validatedData || {};
  const setPayload = { ...rest };
  const unsetPayload = {};

  if (setPayload.experienceBand && !setPayload.experienceLevel) {
    const mappedLevel = mapBandToExperienceLevel(setPayload.experienceBand);
    if (mappedLevel) setPayload.experienceLevel = mappedLevel;
  } else if (setPayload.experienceLevel && !setPayload.experienceBand) {
    const mappedBand = mapExperienceLevelToBand(setPayload.experienceLevel);
    if (mappedBand) setPayload.experienceBand = mappedBand;
  }

  if (setPayload.experienceBand && setPayload.yearsOfExperience === undefined) {
    setPayload.yearsOfExperience = mapBandToDefaultYears(setPayload.experienceBand);
  }

  if (!setPayload.careerTrack && (setPayload.experienceBand || setPayload.currentStatus)) {
    const nextBand = setPayload.experienceBand || existingProfile?.experienceBand || '0-1';
    const nextStatus = setPayload.currentStatus || existingProfile?.currentStatus || '';
    if (!existingProfile?.careerTrack) {
      setPayload.careerTrack = inferCareerTrack({
        experienceBand: nextBand,
        currentStatus: nextStatus,
        mainGoal: setPayload.mainGoal || existingProfile?.mainGoal,
      });
    }
  }

  if (granularConsents && typeof granularConsents === 'object') {
    for (const key of ['aiProcessing', 'collegeShare', 'employerShare']) {
      if (typeof granularConsents[key] === 'boolean') {
        setPayload[`granularConsents.${key}`] = granularConsents[key];
      }
    }
  }

  let effectiveHandle = existingProfile?.handle || '';
  if (handle !== undefined) {
    if (handle === '' || handle === null) {
      unsetPayload.handle = 1;
      effectiveHandle = '';
      // Automatically keep profile private if the user clears their public handle.
      if (setPayload.isPublicProfileEnabled !== true) {
        setPayload.isPublicProfileEnabled = false;
      }
    } else {
      setPayload.handle = handle;
      effectiveHandle = handle;
    }
  }

  if (setPayload.isPublicProfileEnabled === true && !effectiveHandle) {
    const error = new Error('Choose a public handle before enabling your shareable verified profile.');
    error.statusCode = 400;
    error.code = 'HANDLE_REQUIRED_FOR_PUBLIC_PROFILE';
    throw error;
  }

  return { setPayload, unsetPayload };
}

function mapHandleDuplicateError(error) {
  if (error?.code === 11000 && (error?.keyPattern?.handle || /handle/i.test(String(error?.message || '')))) {
    const conflict = new Error('That public handle is already taken. Please try another handle.');
    conflict.statusCode = 409;
    conflict.code = 'HANDLE_TAKEN';
    return conflict;
  }
  return error;
}

export async function getProfileForUser(user) {
  const profile = await CareerProfile.findOne({ ownerUserId: user._id, clerkUserId: user.clerkUserId }).lean();
  return toPublicProfile(profile);
}

export async function upsertOnboardingForUser(user, validatedData) {
  const filter = { ownerUserId: user._id, clerkUserId: user.clerkUserId };
  const existing = await CareerProfile.findOne(filter)
    .select('profilePersonalizationConsent granularConsents handle')
    .lean();

  const auditEntries = buildConsentAuditEntries(existing, validatedData, { source: 'onboarding' });
  const { setPayload, unsetPayload } = prepareProfileUpdateOps(validatedData, existing);
  const finalSet = {
    ...setPayload,
    ownerUserId: user._id,
    clerkUserId: user.clerkUserId,
    onboardingCompletedAt: new Date(),
  };

  const updateDoc = { $set: finalSet };
  if (Object.keys(unsetPayload).length > 0) {
    updateDoc.$unset = unsetPayload;
  }
  if (auditEntries.length > 0) {
    updateDoc.$push = { consentAuditLog: { $each: auditEntries } };
  }

  try {
    const profile = await CareerProfile.findOneAndUpdate(
      filter,
      updateDoc,
      { returnDocument: 'after', upsert: true, runValidators: true, setDefaultsOnInsert: true },
    );
    return toPublicProfile(profile);
  } catch (error) {
    throw mapHandleDuplicateError(error);
  }
}

export async function updateProfileForUser(user, validatedData) {
  const filter = { ownerUserId: user._id, clerkUserId: user.clerkUserId };
  const existing = await CareerProfile.findOne(filter)
    .select('profilePersonalizationConsent granularConsents handle')
    .lean();

  const auditEntries = buildConsentAuditEntries(existing, validatedData, { source: 'profile_update' });
  const { setPayload, unsetPayload } = prepareProfileUpdateOps(validatedData, existing);

  const updateDoc = {
    $setOnInsert: { ownerUserId: user._id, clerkUserId: user.clerkUserId },
  };
  if (Object.keys(setPayload).length > 0) {
    updateDoc.$set = setPayload;
  }
  if (Object.keys(unsetPayload).length > 0) {
    updateDoc.$unset = unsetPayload;
  }
  if (auditEntries.length > 0) {
    updateDoc.$push = { consentAuditLog: { $each: auditEntries } };
  }

  try {
    const profile = await CareerProfile.findOneAndUpdate(
      filter,
      updateDoc,
      { returnDocument: 'after', upsert: true, runValidators: true, setDefaultsOnInsert: true },
    );
    return toPublicProfile(profile);
  } catch (error) {
    throw mapHandleDuplicateError(error);
  }
}

export async function updateProfileAvatarForUser(user, validatedData) {
  const filter = { ownerUserId: user._id, clerkUserId: user.clerkUserId };
  const nextAvatarUrl = validatedData?.avatarUrl || '';
  const profile = await CareerProfile.findOneAndUpdate(
    filter,
    {
      $set: { avatarUrl: nextAvatarUrl },
      $setOnInsert: { ownerUserId: user._id, clerkUserId: user.clerkUserId },
    },
    { returnDocument: 'after', upsert: true, runValidators: true, setDefaultsOnInsert: true },
  );
  return toPublicProfile(profile);
}