import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAuth, useUser } from '@clerk/react';
import { Link, useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import {
  AlertTriangle,
  Camera,
  Copy,
  Download,
  ExternalLink,
  Globe,
  History,
  Loader2,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import {
  buildPublicProfilePath,
  sanitizePublicHandleInput,
  validatePublicHandle,
} from '../growth/growth-helpers.js';
import {
  sanitizeCohortInviteCode,
  validateCohortInviteCode,
} from '../expansion/expansion-helpers.js';
import {
  CAREER_GOAL_OPTIONS,
  CURRENT_STATUS_OPTIONS,
  EDUCATION_OPTIONS,
  EXPERIENCE_OPTIONS,
  WORK_PREFERENCE_OPTIONS,
} from '@talentbridge/contracts';
import { InlineError } from '../../components/Feedback.jsx';
import { ProfileSkeleton } from '../../components/Skeletons.jsx';
import UserAvatar from '../../components/ui/UserAvatar.jsx';
import {
  apiRequest,
  deleteAccountPermanently,
  exportAccountData,
} from '../../lib/api.js';
import { useCareerState } from '../../lib/career-state.jsx';
import { computeProfileCompleteness } from '../../lib/career-state-selectors.js';
import {
  AVATAR_ACCEPT_ATTR,
  isRenderableAvatarUrl,
  resizeAndCompressAvatarFile,
  validateAvatarFileMeta,
} from '../../utils/avatar-upload.js';
import {
  AnimatePresence,
  m,
  OVERLAY_FADE_TRANSITION,
  SPRING_SNAPPY,
} from '../../lib/motion.js';

const TIMELINE_SUGGESTIONS = [
  'Within 3 months',
  '3–6 months',
  '6–12 months',
  'Flexible / exploring',
];

const CONSENT_TYPE_LABELS = {
  profile_personalization: 'Personalized Recommendations',
  ai_processing: 'AI Processing',
  college_share: 'Institution Sharing',
  employer_share: 'Employer Visibility',
};

const GRANULAR_CONSENT_ITEMS = [
  {
    key: 'aiProcessing',
    title: 'AI Career & Resume Processing',
    description:
      'Allow AI-assisted resume structuring, bullet improvements, and cover letter drafting using your saved profile and evidence.',
  },
  {
    key: 'collegeShare',
    title: 'Institution & Placement Cell Sharing',
    description:
      'Opt in to share your readiness summary with the institution matching your Cohort Invite Code below. Off by default — turning this off immediately hides you from campus dashboards.',
  },
  {
    key: 'employerShare',
    title: 'Verified Employer Talent Visibility',
    description:
      'Opt in to surface your public verified proof portfolio (Tier 3 & Tier 4 only) to verified employers. Requires your public verified profile to be enabled. Off by default.',
  },
];

const EXPERIENCE_BAND_OPTIONS = [
  ['0-1', '0–1 yrs (Fresher)'],
  ['1-3', '1–3 yrs'],
  ['3-5', '3–5 yrs'],
  ['5+', '5+ yrs'],
];

const CAREER_TRACK_OPTIONS = [
  ['fresher', 'Fresher / Campus & Off-Campus'],
  ['switcher', 'Looking to Switch / Lateral Move'],
];

function deriveBandFromLevel(level = '') {
  if (level === 'none' || level === 'under_1_year') return '0-1';
  if (level === '1_to_3_years') return '1-3';
  if (level === '3_to_5_years') return '3-5';
  if (level === '5_plus_years') return '5+';
  return '';
}

function deriveLevelFromBand(band = '') {
  if (band === '0-1') return 'under_1_year';
  if (band === '1-3') return '1_to_3_years';
  if (band === '3-5') return '3_to_5_years';
  if (band === '5+') return '5_plus_years';
  return '';
}

function editableProfile(profile = {}) {
  const granular = profile.granularConsents || {};
  const derivedBand = profile.experienceBand || deriveBandFromLevel(profile.experienceLevel) || '0-1';
  const derivedTrack = profile.careerTrack || (derivedBand === '0-1' ? 'fresher' : 'switcher');
  return {
    preferredName: profile.preferredName || '',
    avatarUrl: profile.avatarUrl || '',
    currentStatus: profile.currentStatus || '',
    highestEducation: profile.highestEducation || '',
    experienceLevel: profile.experienceLevel || '',
    experienceBand: derivedBand,
    careerTrack: derivedTrack,
    location: profile.location || '',
    githubUsername: profile.githubUsername || '',
    handle: profile.handle || '',
    isPublicProfileEnabled: Boolean(profile.isPublicProfileEnabled),
    publicProfileHeadline: profile.publicProfileHeadline || '',
    cohortInviteCode: profile.cohortInviteCode || '',
    mainGoal: profile.mainGoal || '',
    targetRole: profile.targetRole || '',
    targetTimeline: profile.targetTimeline || '',
    workPreferences: Array.isArray(profile.workPreferences) ? profile.workPreferences : [],
    strengths: Array.isArray(profile.strengths) ? profile.strengths : [],
    strengthsNotes: profile.strengthsNotes || '',
    targetInterest: profile.targetInterest || '',
    constraints: profile.constraints || '',
    weeklyAvailabilityHours:
      profile.weeklyAvailabilityHours === null || profile.weeklyAvailabilityHours === undefined
        ? ''
        : String(profile.weeklyAvailabilityHours),
    careerPreferences: profile.careerPreferences || '',
    profilePersonalizationConsent: Boolean(profile.profilePersonalizationConsent),
    granularConsents: {
      aiProcessing: Boolean(granular.aiProcessing),
      collegeShare: Boolean(granular.collegeShare),
      employerShare: Boolean(granular.employerShare),
    },
  };
}

function formatAuditDate(value) {
  if (!value) return 'Just now';
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return 'Recently';
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(parsed);
}

const INPUT_CLASS =
  'w-full rounded-lg border border-[var(--border-color)] bg-[var(--input-bg)] px-3 py-2 text-[14px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] shadow-2xs transition focus:border-[var(--color-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--focus-ring)]';

function SelectField({ id, label, value, options, onChange, required = false }) {
  return (
    <label className="flex flex-col gap-1.5" htmlFor={id}>
      <span className="text-[13px] font-medium text-[var(--text-secondary)]">{label}</span>
      <select
        id={id}
        value={value || ''}
        required={required}
        onChange={(event) => onChange(event.target.value)}
        className={INPUT_CLASS}
      >
        <option value="">Choose an option</option>
        {options.map(([optionValue, optionLabel]) => (
          <option key={optionValue} value={optionValue}>
            {optionLabel}
          </option>
        ))}
      </select>
    </label>
  );
}

function ConsentSwitchRow({ id, title, description, checked, onChange }) {
  return (
    <div className="flex items-start justify-between gap-4 rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] p-4">
      <div className="space-y-1">
        <label
          htmlFor={id}
          className="block cursor-pointer text-[14px] font-semibold text-[var(--text-primary)]"
        >
          {title}
        </label>
        <p className="text-[13px] leading-relaxed text-[var(--text-secondary)]">
          {description}
        </p>
      </div>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`relative mt-0.5 inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--bg-surface)] ${
          checked
            ? 'border-[var(--color-primary)] bg-[var(--color-primary)]'
            : 'border-[var(--border-color)] bg-[var(--bg-surface)]'
        }`}
      >
        <span className="sr-only">{title}</span>
        <span
          aria-hidden="true"
          className={`pointer-events-none inline-block h-4 w-4 rounded-full shadow-xs transition-transform duration-200 ${
            checked
              ? 'translate-x-5 bg-[var(--color-primary-fg)]'
              : 'translate-x-1 bg-[var(--text-secondary)]'
          }`}
        />
      </button>
    </div>
  );
}

export default function ProfilePage() {
  const { getToken, signOut } = useAuth();
  const { user: clerkUser } = useUser();
  const navigate = useNavigate();
  const { account, refreshCareerState, setAccountProfile } = useCareerState();

  const [form, setForm] = useState(null);
  const [consentAuditLog, setConsentAuditLog] = useState([]);
  const [strengthDraft, setStrengthDraft] = useState('');
  const [strengthError, setStrengthError] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [avatarUploading, setAvatarUploading] = useState(false);
  const [optimisticAvatarUrl, setOptimisticAvatarUrl] = useState(null);
  const [exporting, setExporting] = useState(false);
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [deleteConfirmation, setDeleteConfirmation] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const avatarInputRef = useRef(null);

  const load = useCallback(async (signal) => {
    try {
      const token = await getToken();
      const data = await apiRequest('/profile', { token, signal });

      if (!data.onboardingCompleted) {
        navigate('/onboarding', { replace: true });
        return;
      }

      const loadedProfile = data.profile || {};
      setForm(editableProfile(loadedProfile));
      setConsentAuditLog(
        Array.isArray(loadedProfile.consentAuditLog) ? loadedProfile.consentAuditLog : [],
      );
    } catch (requestError) {
      if (requestError.name !== 'AbortError') {
        setError(requestError.message);
      }
    } finally {
      setLoading(false);
    }
  }, [getToken, navigate]);

  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal);
    return () => controller.abort();
  }, [load]);

  useEffect(() => {
    if (!deleteModalOpen) return undefined;
    function onKeyDown(event) {
      if (event.key === 'Escape' && !deleting) {
        setDeleteModalOpen(false);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [deleteModalOpen, deleting]);

  const completeness = useMemo(() => {
    if (!form) return null;
    return computeProfileCompleteness({
      ...form,
      weeklyAvailabilityHours:
        form.weeklyAvailabilityHours === '' ? null : Number(form.weeklyAvailabilityHours),
    });
  }, [form]);

  const recentAuditEntries = useMemo(() => {
    return [...consentAuditLog]
      .sort((a, b) => new Date(b.recordedAt || 0).getTime() - new Date(a.recordedAt || 0).getTime())
      .slice(0, 6);
  }, [consentAuditLog]);

  function update(key, value) {
    setForm((previous) => ({ ...previous, [key]: value }));
    setNotice('');
  }

  function updateGranularConsent(consentKey, nextValue) {
    setForm((previous) => ({
      ...previous,
      granularConsents: {
        ...(previous?.granularConsents || {}),
        [consentKey]: Boolean(nextValue),
      },
    }));
    setNotice('');
  }

  function toggleWorkPreference(optionValue) {
    setForm((previous) => {
      const current = Array.isArray(previous.workPreferences) ? previous.workPreferences : [];
      const exists = current.includes(optionValue);
      const next = exists
        ? current.filter((item) => item !== optionValue)
        : [...current, optionValue].slice(0, 4);
      return { ...previous, workPreferences: next };
    });
    setNotice('');
  }

  function addStrength() {
    const cleaned = strengthDraft.trim();
    setStrengthError('');
    if (!cleaned) return;

    if (cleaned.length > 60) {
      setStrengthError('Each skill or strength must be 60 characters or fewer.');
      return;
    }

    const current = form?.strengths || [];
    if (current.length >= 30) {
      setStrengthError('You can list up to 30 skills and strengths.');
      return;
    }

    if (current.some((item) => item.toLowerCase() === cleaned.toLowerCase())) {
      setStrengthError('That skill or strength is already listed.');
      return;
    }

    update('strengths', [...current, cleaned]);
    setStrengthDraft('');
  }

  function removeStrength(target) {
    update(
      'strengths',
      (form?.strengths || []).filter((item) => item !== target),
    );
    setStrengthError('');
  }

  function triggerAvatarPicker() {
    if (avatarUploading) return;
    avatarInputRef.current?.click();
  }

  async function handleAvatarFileChange(event) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || avatarUploading) return;

    const metaCheck = validateAvatarFileMeta(file);
    if (!metaCheck.valid) {
      toast.error(metaCheck.error);
      return;
    }

    const previousAvatarUrl = form?.avatarUrl || account?.profile?.avatarUrl || '';
    const baseProfileSnapshot = account?.profile || form || {};

    setAvatarUploading(true);
    try {
      const compressedDataUrl = await resizeAndCompressAvatarFile(file);
      setOptimisticAvatarUrl(compressedDataUrl);
      setAccountProfile({ ...baseProfileSnapshot, avatarUrl: compressedDataUrl });

      const token = await getToken();
      const result = await apiRequest('/profile/avatar', {
        token,
        method: 'PATCH',
        body: { avatarUrl: compressedDataUrl },
      });

      const savedProfile = result?.profile || { ...baseProfileSnapshot, avatarUrl: compressedDataUrl };
      setForm((previous) => (
        previous ? { ...previous, avatarUrl: savedProfile.avatarUrl || '' } : previous
      ));
      setAccountProfile(savedProfile);
      toast.success('Profile photo updated.');
    } catch (requestError) {
      setAccountProfile({ ...baseProfileSnapshot, avatarUrl: previousAvatarUrl });
      toast.error(requestError?.message || 'Could not upload profile photo.');
    } finally {
      setOptimisticAvatarUrl(null);
      setAvatarUploading(false);
    }
  }

  async function handleRemoveAvatar() {
    if (avatarUploading) return;
    const previousAvatarUrl = form?.avatarUrl || account?.profile?.avatarUrl || '';
    if (!previousAvatarUrl) return;

    const baseProfileSnapshot = account?.profile || form || {};
    setAvatarUploading(true);
    setOptimisticAvatarUrl('');
    setAccountProfile({ ...baseProfileSnapshot, avatarUrl: '' });

    try {
      const token = await getToken();
      const result = await apiRequest('/profile/avatar', {
        token,
        method: 'PATCH',
        body: { avatarUrl: '' },
      });

      const savedProfile = result?.profile || { ...baseProfileSnapshot, avatarUrl: '' };
      setForm((previous) => (
        previous ? { ...previous, avatarUrl: '' } : previous
      ));
      setAccountProfile(savedProfile);
      toast.success('Profile photo removed.');
    } catch (requestError) {
      setAccountProfile({ ...baseProfileSnapshot, avatarUrl: previousAvatarUrl });
      toast.error(requestError?.message || 'Could not remove profile photo.');
    } finally {
      setOptimisticAvatarUrl(null);
      setAvatarUploading(false);
    }
  }

  async function submit(event) {
    event.preventDefault();
    setSaving(true);
    setError('');
    setNotice('');

    try {
      const token = await getToken();
      const { avatarUrl: _omitAvatarUrl, ...profileFields } = form;
      const payload = {
        ...profileFields,
        weeklyAvailabilityHours:
          profileFields.weeklyAvailabilityHours === ''
            ? undefined
            : Number(profileFields.weeklyAvailabilityHours),
      };

      const result = await apiRequest('/profile', {
        token,
        method: 'PUT',
        body: payload,
      });

      const savedProfile = result.profile || {};
      setForm(editableProfile(savedProfile));
      setAccountProfile(savedProfile);
      setConsentAuditLog(
        Array.isArray(savedProfile.consentAuditLog) ? savedProfile.consentAuditLog : [],
      );
      setNotice('Your career profile and privacy preferences have been saved.');
      toast.success('Profile and privacy preferences saved');
      refreshCareerState().catch(() => {});
    } catch (requestError) {
      setError(requestError.message);
      toast.error(requestError.message || 'Could not save profile changes');
    } finally {
      setSaving(false);
    }
  }

  async function handleExportData() {
    setExporting(true);
    try {
      const token = await getToken();
      await exportAccountData({ token });
      toast.success('Your TalentBridge data archive (.json) has been downloaded.');
    } catch (requestError) {
      toast.error(requestError.message || 'Could not export your account data.');
    } finally {
      setExporting(false);
    }
  }

  async function handleConfirmDeleteAccount(event) {
    event.preventDefault();
    if (deleteConfirmation !== 'DELETE' || deleting) return;

    setDeleting(true);
    setDeleteError('');
    try {
      const token = await getToken();
      await deleteAccountPermanently({ token });
      toast.success('Your TalentBridge account and all associated data have been permanently deleted.');
      setDeleteModalOpen(false);
      await signOut().catch(() => {});
      navigate('/', { replace: true });
    } catch (requestError) {
      const msg = requestError.message || 'Account deletion could not be completed.';
      setDeleteError(msg);
      toast.error(msg);
    } finally {
      setDeleting(false);
    }
  }

  if (loading) {
    return <ProfileSkeleton />;
  }

  if (!form) {
    return (
      <div className="mx-auto w-full max-w-[1440px] space-y-5">
        <header className="space-y-1">
          <p className="text-[11px] font-semibold text-[var(--text-secondary)]">
            Career Identity
          </p>
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
            My profile
          </h1>
          <p className="text-sm text-[var(--text-secondary)]">
            Your profile could not be loaded. Your saved information has not been replaced.
          </p>
        </header>
        <InlineError
          message={error || 'Profile data is unavailable.'}
          onRetry={() => {
            setLoading(true);
            setError('');
            load();
          }}
        />
      </div>
    );
  }

  const completenessRatio = completeness
    ? Math.min(1, Math.max(0, completeness.percentage / 100))
    : 0;

  const displayedAvatarUrl = optimisticAvatarUrl !== null
    ? optimisticAvatarUrl
    : (form.avatarUrl || account?.profile?.avatarUrl || '');
  const hasCustomAvatar = isRenderableAvatarUrl(displayedAvatarUrl);
  const heroDisplayName =
    form.preferredName?.trim()
    || clerkUser?.fullName
    || clerkUser?.firstName
    || 'Your Career Profile';
  const clerkEmail = clerkUser?.primaryEmailAddress?.emailAddress || '';

  return (
    <div className="mx-auto w-full max-w-[1440px] space-y-5">
      {/* Page header with real completeness readout */}
      <header className="flex flex-col gap-3 border-b border-[var(--border-color)] pb-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1">
          <p className="text-[11px] font-semibold text-[var(--text-secondary)]">
            Shared Career State
          </p>
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
            My career profile
          </h1>
          <p className="max-w-2xl text-sm text-[var(--text-secondary)]">
            Everything you save here powers your Overview, roadmap readiness context, resume defaults, and DPDP privacy controls.
          </p>
        </div>

        {completeness ? (
          <div className="flex items-center gap-3 rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] px-4 py-3">
            <div className="text-right">
              <p className="text-[11px] font-medium text-[var(--text-secondary)]">
                Profile completeness
              </p>
              <p className="font-mono text-sm font-semibold tabular-nums text-[var(--text-primary)]">
                {completeness.percentage}% · {completeness.completedCount}/{completeness.totalCount} fields
              </p>
              {completeness.missingFields.length > 0 ? (
                <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                  Missing: {completeness.missingFields.slice(0, 2).join(', ')}
                  {completeness.missingFields.length > 2 ? ` +${completeness.missingFields.length - 2} more` : ''}
                </p>
              ) : (
                <p className="mt-0.5 text-[11px] font-medium text-[var(--success)]">
                  All core profile fields complete
                </p>
              )}
            </div>
            <div
              className="h-2 w-20 overflow-hidden rounded-full bg-[var(--bg-elevated)]"
              role="progressbar"
              aria-label="Profile completeness"
              aria-valuenow={completeness.percentage}
              aria-valuemin={0}
              aria-valuemax={100}
            >
              <div
                className="h-full w-full origin-left rounded-full bg-[var(--color-primary)] transition-transform duration-300"
                style={{ transform: `scaleX(${completenessRatio})` }}
              />
            </div>
          </div>
        ) : null}
      </header>

      {/* Profile Identity Hero Card with Interactive Avatar Upload */}
      <section
        aria-label="Profile photo and identity"
        className="flex flex-col gap-4 rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5"
      >
        <div className="flex items-center gap-4 sm:gap-5">
          <div className="relative shrink-0">
            <button
              type="button"
              onClick={triggerAvatarPicker}
              disabled={avatarUploading}
              aria-label={hasCustomAvatar ? 'Change profile photo' : 'Upload profile photo'}
              data-testid="profile-avatar-trigger"
              className="group relative flex rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--bg-surface)] disabled:cursor-wait"
            >
              <UserAvatar
                avatarUrl={displayedAvatarUrl}
                name={form.preferredName}
                fallbackName={clerkUser?.fullName || clerkUser?.firstName || ''}
                email={clerkEmail}
                size="xl"
                alt={heroDisplayName}
                className="ring-2 ring-[var(--border-color)] transition group-hover:ring-[var(--color-primary)]"
              />
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 flex items-center justify-center rounded-full bg-[#151C17]/45 text-white opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"
              >
                <Camera className="h-5 w-5" />
              </span>
              {avatarUploading ? (
                <span
                  aria-hidden="true"
                  className="absolute inset-0 flex items-center justify-center rounded-full bg-[#151C17]/60 text-white"
                >
                  <Loader2 className="h-5 w-5 animate-spin" />
                </span>
              ) : null}
            </button>

            <button
              type="button"
              onClick={triggerAvatarPicker}
              disabled={avatarUploading}
              aria-label={hasCustomAvatar ? 'Edit profile photo' : 'Add profile photo'}
              data-testid="profile-avatar-camera-badge"
              className="absolute right-0 bottom-0 flex h-7 w-7 items-center justify-center rounded-full border border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs transition-colors hover:border-[var(--color-soft-green)] hover:bg-[var(--bg-elevated)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] disabled:opacity-60"
            >
              <Camera className="h-3.5 w-3.5" aria-hidden="true" />
            </button>

            <input
              ref={avatarInputRef}
              type="file"
              accept={AVATAR_ACCEPT_ATTR}
              onChange={handleAvatarFileChange}
              data-testid="profile-avatar-input"
              className="hidden"
            />
          </div>

          <div className="min-w-0 space-y-1">
            <h2 className="truncate text-base font-semibold text-[var(--text-primary)] sm:text-lg">
              {heroDisplayName}
            </h2>
            <p className="truncate text-[13px] text-[var(--text-secondary)]">
              {form.targetRole?.trim() || 'Set your target role focus below'}
              {form.location?.trim() ? ` · ${form.location.trim()}` : ''}
            </p>
            <p className="text-[11px] text-[var(--text-muted)]">
              Click avatar to upload a photo · JPEG, PNG, or WebP up to 5MB (auto-cropped 1:1)
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 sm:shrink-0">
          <button
            type="button"
            onClick={triggerAvatarPicker}
            disabled={avatarUploading}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-3 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:border-[var(--color-soft-green)] hover:bg-[var(--bg-elevated)] disabled:opacity-60"
          >
            <Camera className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{hasCustomAvatar ? 'Change photo' : 'Upload photo'}</span>
          </button>

          {hasCustomAvatar ? (
            <button
              type="button"
              onClick={handleRemoveAvatar}
              disabled={avatarUploading}
              data-testid="profile-avatar-remove"
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-3 text-xs font-semibold text-[var(--text-secondary)] transition-colors hover:border-[var(--danger)]/40 hover:bg-[var(--danger)]/10 hover:text-[var(--danger)] disabled:opacity-60"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Remove</span>
            </button>
          ) : null}
        </div>
      </section>

      <form className="space-y-5" onSubmit={submit}>
        {/* Section 1: Identity & Background */}
        <section className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 sm:p-5">
          <div className="mb-4 border-b border-[var(--border-color)] pb-3.5">
            <p className="font-mono text-[11px] font-semibold text-[var(--color-primary)]">
              01 · Identity & Background
            </p>
            <h2 className="mt-1 text-base font-semibold text-[var(--text-primary)]">
              Where you are today
            </h2>
            <p className="mt-0.5 text-[13px] text-[var(--text-secondary)]">
              Keep your starting-point context accurate so guidance matches your stage.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <label className="flex flex-col gap-1.5" htmlFor="profilePreferredName">
              <span className="text-[13px] font-medium text-[var(--text-secondary)]">Preferred name</span>
              <input
                id="profilePreferredName"
                type="text"
                value={form.preferredName}
                maxLength={80}
                onChange={(event) => update('preferredName', event.target.value)}
                placeholder="Your preferred name"
                className={INPUT_CLASS}
              />
            </label>

            <label className="flex flex-col gap-1.5" htmlFor="profileLocation">
              <span className="text-[13px] font-medium text-[var(--text-secondary)]">
                Location <span className="font-normal text-[var(--text-muted)]">(optional)</span>
              </span>
              <input
                id="profileLocation"
                type="text"
                value={form.location}
                maxLength={120}
                onChange={(event) => update('location', event.target.value)}
                placeholder="City, region, or time zone"
                className={INPUT_CLASS}
              />
            </label>

            <SelectField
              id="profileStatus"
              label="Current situation"
              value={form.currentStatus}
              options={CURRENT_STATUS_OPTIONS}
              onChange={(value) => update('currentStatus', value)}
              required
            />

            <SelectField
              id="profileEducation"
              label="Highest education level"
              value={form.highestEducation}
              options={EDUCATION_OPTIONS}
              onChange={(value) => update('highestEducation', value)}
              required
            />

            <SelectField
              id="profileExperience"
              label="Professional experience"
              value={form.experienceLevel}
              options={EXPERIENCE_OPTIONS}
              onChange={(value) => {
                update('experienceLevel', value);
                const mappedBand = deriveBandFromLevel(value);
                if (mappedBand) {
                  update('experienceBand', mappedBand);
                }
              }}
              required
            />

            <SelectField
              id="profileExperienceBand"
              label="Experience Level (for role matching)"
              value={form.experienceBand}
              options={EXPERIENCE_BAND_OPTIONS}
              onChange={(value) => {
                update('experienceBand', value);
                const mappedLevel = deriveLevelFromBand(value);
                if (mappedLevel) {
                  update('experienceLevel', mappedLevel);
                }
              }}
            />

            <SelectField
              id="profileCareerTrack"
              label="Career Goal (Fresher vs Job Switch)"
              value={form.careerTrack}
              options={CAREER_TRACK_OPTIONS}
              onChange={(value) => update('careerTrack', value)}
            />

            <label className="flex flex-col gap-1.5 lg:col-span-2" htmlFor="profileGithubUsername">
              <span className="text-[13px] font-medium text-[var(--text-secondary)]">
                GitHub username <span className="font-normal text-[var(--text-muted)]">(optional)</span>
              </span>
              <input
                id="profileGithubUsername"
                type="text"
                value={form.githubUsername}
                maxLength={39}
                onChange={(event) => update('githubUsername', event.target.value.replace(/^@+/, ''))}
                placeholder="e.g., octocat"
                className={`${INPUT_CLASS} font-mono`}
              />
              <span className="text-[11px] text-[var(--text-secondary)]">
                Used to corroborate commit authorship when verifying public GitHub projects in Evidence &amp; Proof.
              </span>
            </label>
          </div>
        </section>

        {/* Section 2: Career Direction & Work Preferences */}
        <section className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 sm:p-5">
          <div className="mb-4 flex flex-col gap-2 border-b border-[var(--border-color)] pb-3.5 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="font-mono text-[11px] font-semibold text-[var(--color-primary)]">
                02 · Career Direction & Availability
              </p>
              <h2 className="mt-1 text-base font-semibold text-[var(--text-primary)]">
                Goals, timeline, and work preferences
              </h2>
              <p className="mt-0.5 text-[13px] text-[var(--text-secondary)]">
                Update the career intent captured during onboarding. To switch your structured roadmap role, visit Career Selection.
              </p>
            </div>
            <Link
              to="/career-selection"
              className="whitespace-nowrap text-[13px] font-medium text-[var(--color-primary)] transition-colors hover:text-[var(--color-primary-hover)]"
            >
              Manage target role path →
            </Link>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <SelectField
              id="profileMainGoal"
              label="Primary career objective"
              value={form.mainGoal}
              options={CAREER_GOAL_OPTIONS}
              onChange={(value) => update('mainGoal', value)}
            />

            <label className="flex flex-col gap-1.5" htmlFor="profileTargetRole">
              <span className="text-[13px] font-medium text-[var(--text-secondary)]">Target role focus</span>
              <input
                id="profileTargetRole"
                type="text"
                value={form.targetRole}
                maxLength={120}
                onChange={(event) => update('targetRole', event.target.value)}
                placeholder="e.g., Full Stack Developer, Product Designer"
                className={INPUT_CLASS}
              />
            </label>

            <label className="flex flex-col gap-1.5" htmlFor="profileTargetTimeline">
              <span className="text-[13px] font-medium text-[var(--text-secondary)]">Target timeline</span>
              <input
                id="profileTargetTimeline"
                type="text"
                list="profileTimelineSuggestions"
                value={form.targetTimeline}
                maxLength={80}
                onChange={(event) => update('targetTimeline', event.target.value)}
                placeholder="e.g., 3–6 months"
                className={INPUT_CLASS}
              />
              <datalist id="profileTimelineSuggestions">
                {TIMELINE_SUGGESTIONS.map((item) => (
                  <option key={item} value={item} />
                ))}
              </datalist>
            </label>

            <label className="flex flex-col gap-1.5" htmlFor="profileWeeklyHours">
              <span className="text-[13px] font-medium text-[var(--text-secondary)]">
                Weekly development availability (hours)
              </span>
              <input
                id="profileWeeklyHours"
                type="number"
                min={0}
                max={168}
                step={1}
                value={form.weeklyAvailabilityHours}
                onChange={(event) => update('weeklyAvailabilityHours', event.target.value)}
                placeholder="e.g., 10"
                className={`${INPUT_CLASS} font-mono tabular-nums`}
              />
            </label>

            <div className="sm:col-span-2">
              <span className="block text-[13px] font-medium text-[var(--text-secondary)]">
                Work arrangement preferences
              </span>
              <div
                className="mt-2 flex flex-wrap gap-2"
                role="group"
                aria-label="Work arrangement preferences"
              >
                {WORK_PREFERENCE_OPTIONS.map(([optionValue, optionLabel]) => {
                  const selected = form.workPreferences.includes(optionValue);
                  return (
                    <button
                      key={optionValue}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => toggleWorkPreference(optionValue)}
                      className={`rounded-lg border px-3 py-1.5 text-[13px] font-medium transition ${
                        selected
                          ? 'border-[var(--color-soft-green)] bg-[var(--bg-active-nav)] text-[var(--color-primary)]'
                          : 'border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:border-[var(--color-soft-green)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {selected ? '✓ ' : ''}
                      {optionLabel}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </section>

        {/* Section 3: Skills, Strengths & Practical Context */}
        <section className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 sm:p-5">
          <div className="mb-4 border-b border-[var(--border-color)] pb-3.5">
            <p className="font-mono text-[11px] font-semibold text-[var(--color-primary)]">
              03 · Skills, Strengths & Context
            </p>
            <h2 className="mt-1 text-base font-semibold text-[var(--text-primary)]">
              What you already bring to the table
            </h2>
            <p className="mt-0.5 text-[13px] text-[var(--text-secondary)]">
              Maintain your self-reported strengths alongside any practical constraints.
            </p>
          </div>

          <div className="space-y-4">
            <div>
              <label className="block text-[13px] font-medium text-[var(--text-secondary)]" htmlFor="profileStrengthInput">
                Skills and strengths{' '}
                <span className="font-mono text-xs font-normal tabular-nums text-[var(--text-muted)]">
                  ({form.strengths.length}/30)
                </span>
              </label>
              <div className="mt-1.5 flex gap-2">
                <input
                  id="profileStrengthInput"
                  type="text"
                  maxLength={60}
                  value={strengthDraft}
                  onChange={(event) => {
                    setStrengthDraft(event.target.value);
                    setStrengthError('');
                  }}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') {
                      event.preventDefault();
                      addStrength();
                    }
                  }}
                  placeholder="Add a skill or strength and press Enter (e.g., JavaScript, SQL, Technical Writing)"
                  className={`flex-1 ${INPUT_CLASS}`}
                />
                <button
                  type="button"
                  onClick={addStrength}
                  disabled={!strengthDraft.trim() || form.strengths.length >= 30}
                  className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] px-4 py-2 text-[13px] font-medium text-[var(--text-primary)] transition hover:border-[var(--color-soft-green)] hover:bg-[var(--bg-active-nav)] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  Add
                </button>
              </div>

              {strengthError ? (
                <p className="mt-1.5 text-xs text-[var(--danger)]" role="alert">
                  {strengthError}
                </p>
              ) : null}

              {form.strengths.length ? (
                <ul className="mt-3 flex flex-wrap gap-2" aria-label="Saved skills and strengths">
                  {form.strengths.map((item) => (
                    <li
                      key={item}
                      className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border-color)] bg-[var(--bg-elevated)] px-2.5 py-1 text-[13px] text-[var(--text-primary)]"
                    >
                      <span>{item}</span>
                      <button
                        type="button"
                        onClick={() => removeStrength(item)}
                        aria-label={`Remove ${item}`}
                        className="ml-0.5 text-[var(--text-muted)] transition hover:text-[var(--text-primary)]"
                      >
                        ×
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-2 text-xs text-[var(--text-secondary)]">
                  No skills or strengths added yet. Adding them helps connect your baseline to role expectations.
                </p>
              )}
            </div>

            <label className="flex flex-col gap-1.5" htmlFor="profileStrengthsNotes">
              <span className="text-[13px] font-medium text-[var(--text-secondary)]">
                Experience & strengths background <span className="font-normal text-[var(--text-muted)]">(optional)</span>
              </span>
              <textarea
                id="profileStrengthsNotes"
                rows={3}
                maxLength={800}
                value={form.strengthsNotes}
                onChange={(event) => update('strengthsNotes', event.target.value)}
                placeholder="Summarize projects, coursework, independent learning, or work experience."
                className={INPUT_CLASS}
              />
            </label>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <label className="flex flex-col gap-1.5" htmlFor="profileTargetInterest">
                <span className="text-[13px] font-medium text-[var(--text-secondary)]">
                  Broad career interests <span className="font-normal text-[var(--text-muted)]">(optional)</span>
                </span>
                <textarea
                  id="profileTargetInterest"
                  rows={2}
                  maxLength={300}
                  value={form.targetInterest}
                  onChange={(event) => update('targetInterest', event.target.value)}
                  placeholder="Other industries or directions you are exploring"
                  className={INPUT_CLASS}
                />
              </label>

              <label className="flex flex-col gap-1.5" htmlFor="profilePreferences">
                <span className="text-[13px] font-medium text-[var(--text-secondary)]">
                  Career preferences <span className="font-normal text-[var(--text-muted)]">(optional)</span>
                </span>
                <textarea
                  id="profilePreferences"
                  rows={2}
                  maxLength={500}
                  value={form.careerPreferences}
                  onChange={(event) => update('careerPreferences', event.target.value)}
                  placeholder="Team size, company stage, or learning format preferences"
                  className={INPUT_CLASS}
                />
              </label>
            </div>

            <label className="flex flex-col gap-1.5" htmlFor="profileConstraints">
              <span className="text-[13px] font-medium text-[var(--text-secondary)]">
                Practical constraints <span className="font-normal text-[var(--text-muted)]">(optional)</span>
              </span>
              <textarea
                id="profileConstraints"
                rows={2}
                maxLength={1000}
                value={form.constraints}
                onChange={(event) => update('constraints', event.target.value)}
                placeholder="Schedule, location, or equipment considerations (avoid sensitive personal information)"
                className={INPUT_CLASS}
              />
            </label>
          </div>
        </section>

        {/* Section 4: Shareable Verified Profile (/u/:handle) */}
        <section
          aria-labelledby="shareable-profile-heading"
          className="space-y-4 rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 sm:p-5"
        >
          <div className="border-b border-[var(--border-color)] pb-3.5">
            <div className="flex items-center gap-2">
              <Globe className="h-4 w-4 text-[var(--color-primary)]" aria-hidden="true" />
              <p className="font-mono text-[11px] font-semibold text-[var(--color-primary)]">
                04 · Shareable Verified Profile
              </p>
            </div>
            <h2 id="shareable-profile-heading" className="mt-1 text-base font-semibold text-[var(--text-primary)]">
              Public proof link (private by default)
            </h2>
            <p className="mt-0.5 text-[13px] text-[var(--text-secondary)]">
              Only Tier 3 (System Verified) and Tier 4 (Externally Validated) proof, verified skills, and aggregate readiness bands are ever shared. Unverified claims, skill gaps, private notes, and raw interview answers are never exposed.
            </p>
          </div>

          {(() => {
            const handleCheck = validatePublicHandle(form.handle);
            const publicPath = buildPublicProfilePath(handleCheck.handle);
            const fullPublicUrl = publicPath && typeof window !== 'undefined'
              ? `${window.location.origin}${publicPath}`
              : publicPath;

            return (
              <div className="space-y-4">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <label className="flex flex-col gap-1.5" htmlFor="profilePublicHandle">
                    <span className="text-[13px] font-medium text-[var(--text-secondary)]">
                      Public profile handle
                    </span>
                    <div className="flex items-center overflow-hidden rounded-lg border border-[var(--border-color)] bg-[var(--input-bg)] focus-within:border-[var(--color-primary)] focus-within:ring-2 focus-within:ring-[var(--focus-ring)]">
                      <span className="border-r border-[var(--border-color)] bg-[var(--bg-elevated)] px-2.5 py-2 font-mono text-xs text-[var(--text-secondary)] select-none">
                        /u/
                      </span>
                      <input
                        id="profilePublicHandle"
                        type="text"
                        maxLength={30}
                        value={form.handle}
                        onChange={(event) => {
                          const sanitized = sanitizePublicHandleInput(event.target.value);
                          setForm((previous) => ({
                            ...previous,
                            handle: sanitized,
                            ...(sanitized === '' ? { isPublicProfileEnabled: false } : {}),
                          }));
                          setNotice('');
                        }}
                        placeholder="e.g., asha-dev"
                        className="w-full bg-transparent px-3 py-2 font-mono text-[14px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
                      />
                    </div>
                    {!handleCheck.valid ? (
                      <span className="text-xs text-[var(--danger)]" role="alert">
                        {handleCheck.error}
                      </span>
                    ) : (
                      <span className="text-[11px] text-[var(--text-secondary)]">
                        3–30 lowercase letters, numbers, or hyphens. Clear to make your link inactive.
                      </span>
                    )}
                  </label>

                  <label className="flex flex-col gap-1.5" htmlFor="profilePublicHeadline">
                    <span className="text-[13px] font-medium text-[var(--text-secondary)]">
                      Public headline <span className="font-normal text-[var(--text-muted)]">(optional)</span>
                    </span>
                    <input
                      id="profilePublicHeadline"
                      type="text"
                      maxLength={160}
                      value={form.publicProfileHeadline}
                      onChange={(event) => update('publicProfileHeadline', event.target.value)}
                      placeholder="e.g., Full-Stack Builder · Node.js, React & Cloud Systems"
                      className={INPUT_CLASS}
                    />
                  </label>
                </div>

                <ConsentSwitchRow
                  id="profilePublicEnabled"
                  title="Enable public verified profile link"
                  description={
                    handleCheck.handle && handleCheck.valid
                      ? `Allow anyone with your link (${publicPath}) to view your verified proof snapshot. Off by default.`
                      : 'Choose a valid public handle above before turning on public profile sharing.'
                  }
                  checked={Boolean(form.isPublicProfileEnabled)}
                  onChange={(next) => {
                    if (next && (!handleCheck.handle || !handleCheck.valid)) {
                      toast.error('Enter a valid public handle (3–30 lowercase characters) first.');
                      return;
                    }
                    update('isPublicProfileEnabled', next);
                  }}
                />

                {handleCheck.handle && handleCheck.valid ? (
                  <div className="flex flex-col gap-3 rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] p-3.5 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0">
                      <p className="text-[11px] font-semibold text-[var(--text-secondary)]">
                        {form.isPublicProfileEnabled ? 'Shareable link (click Save changes to publish)' : 'Preview link (currently private)'}
                      </p>
                      <p className="mt-0.5 truncate font-mono text-xs text-[var(--text-primary)]">
                        {fullPublicUrl}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await navigator.clipboard.writeText(fullPublicUrl);
                            toast.success('Public profile link copied to clipboard');
                          } catch {
                            toast.error('Could not copy link automatically.');
                          }
                        }}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--color-soft-green)] hover:bg-[var(--bg-elevated)]"
                      >
                        <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                        Copy link
                      </button>
                      <Link
                        to={publicPath}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--color-soft-green)] bg-[var(--bg-active-nav)] px-3 py-1.5 text-xs font-medium text-[var(--color-primary)] transition-colors hover:bg-[var(--bg-surface)]"
                      >
                        Open <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                      </Link>
                    </div>
                  </div>
                ) : null}
              </div>
            );
          })()}
        </section>

        {/* Section 5: Granular Consent & Personalization (DPDP) */}
        <section
          aria-labelledby="dpdp-consents-heading"
          className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 sm:p-5"
        >
          <div className="mb-4 border-b border-[var(--border-color)] pb-3.5">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-[var(--color-primary)]" aria-hidden="true" />
              <p className="font-mono text-[11px] font-semibold text-[var(--color-primary)]">
                05 · Privacy & Data Controls (DPDP)
              </p>
            </div>
            <h2 id="dpdp-consents-heading" className="mt-1 text-base font-semibold text-[var(--text-primary)]">
              Granular consent preferences
            </h2>
            <p className="mt-0.5 text-[13px] text-[var(--text-secondary)]">
              Every consent change is recorded in your append-only DPDP audit log when you save. External sharing is off by default.
            </p>
          </div>

          <div className="space-y-3">
            <ConsentSwitchRow
              id="profilePersonalizationConsent"
              title="Enable personalized career recommendations"
              description="Allow TalentBridge to use your saved profile context, availability, and strengths to tailor roadmap guidance and next best actions."
              checked={form.profilePersonalizationConsent}
              onChange={(next) => update('profilePersonalizationConsent', next)}
            />

            {GRANULAR_CONSENT_ITEMS.map((item) => (
              <ConsentSwitchRow
                key={item.key}
                id={`consent-${item.key}`}
                title={item.title}
                description={item.description}
                checked={Boolean(form.granularConsents?.[item.key])}
                onChange={(next) => updateGranularConsent(item.key, next)}
              />
            ))}
          </div>

          {/* Cohort Invite Code for Institution / Placement Cell Linking */}
          {(() => {
            const cohortCheck = validateCohortInviteCode(form.cohortInviteCode);
            return (
              <div className="mt-5 rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] p-4 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label
                    htmlFor="profileCohortInviteCode"
                    className="text-[13px] font-semibold text-[var(--text-primary)]"
                  >
                    Institution cohort invite code{' '}
                    <span className="font-normal text-[var(--text-secondary)]">(optional)</span>
                  </label>
                  <span className="font-mono text-[11px] text-[var(--text-secondary)]">
                    {form.cohortInviteCode && form.granularConsents?.collegeShare
                      ? 'Active with Institution Sharing'
                      : 'Private until Institution Sharing is ON'}
                  </span>
                </div>
                <input
                  id="profileCohortInviteCode"
                  type="text"
                  value={form.cohortInviteCode}
                  maxLength={24}
                  onChange={(event) => update('cohortInviteCode', sanitizeCohortInviteCode(event.target.value))}
                  placeholder="e.g., IITB-2026"
                  className={`${INPUT_CLASS} font-mono uppercase max-w-xs`}
                />
                {!cohortCheck.valid ? (
                  <p className="text-[12px] text-[var(--danger)]">
                    {cohortCheck.message}
                  </p>
                ) : (
                  <p className="text-[12px] text-[var(--text-secondary)]">
                    Enter the code shared by your campus placement cell. Your readiness metrics only appear on your institution&apos;s dashboard when both this code AND Institution &amp; Placement Cell Sharing above are enabled.
                  </p>
                )}
              </div>
            );
          })()}

          {/* Append-only Consent Audit History */}
          <div className="mt-5 rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] p-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <History className="h-4 w-4 text-[var(--text-secondary)]" aria-hidden="true" />
                <h3 className="text-[13px] font-semibold text-[var(--text-primary)]">
                  Consent audit log
                </h3>
              </div>
              <span className="font-mono text-[11px] tabular-nums text-[var(--text-secondary)]">
                {consentAuditLog.length} {consentAuditLog.length === 1 ? 'record' : 'records'}
              </span>
            </div>

            {recentAuditEntries.length > 0 ? (
              <ul className="mt-3 divide-y divide-[var(--border-color)] text-[12px]">
                {recentAuditEntries.map((entry, idx) => (
                  <li
                    key={`${entry.consentType}-${entry.recordedAt || idx}-${idx}`}
                    className="flex flex-wrap items-center justify-between gap-2 py-2 first:pt-0 last:pb-0"
                  >
                    <div className="flex items-center gap-2">
                      <span
                        className={`inline-flex items-center rounded-md px-1.5 py-0.5 text-[11px] font-semibold ${
                          entry.newValue
                            ? 'bg-[var(--success)]/15 text-[var(--success)]'
                            : 'border border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                        }`}
                      >
                        {entry.newValue ? 'Granted' : 'Withdrawn'}
                      </span>
                      <span className="font-medium text-[var(--text-primary)]">
                        {CONSENT_TYPE_LABELS[entry.consentType] || entry.consentType}
                      </span>
                    </div>
                    <span className="font-mono text-[11px] tabular-nums text-[var(--text-secondary)]">
                      {formatAuditDate(entry.recordedAt)}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-2 text-[12px] text-[var(--text-secondary)]">
                No consent changes recorded yet. Toggling any preference above and clicking Save changes will append a timestamped audit entry.
              </p>
            )}
          </div>

          <div className="mt-5 space-y-3">
            <InlineError message={error} />

            {notice ? (
              <div
                className="rounded-lg border border-[var(--success)]/35 bg-[var(--success)]/10 px-4 py-2.5 text-[13px] font-medium text-[var(--success)]"
                role="status"
              >
                ✓ {notice}
              </div>
            ) : null}

            <div className="flex flex-col gap-3 border-t border-[var(--border-color)] pt-4 sm:flex-row sm:items-center sm:justify-between">
              <span className="text-[13px] text-[var(--text-secondary)]">
                Changes save directly to your TalentBridge account.
              </span>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-[var(--color-primary)] px-5 py-2.5 text-[13px] font-medium text-[var(--color-primary-fg)] shadow-2xs transition hover:bg-[var(--color-primary-hover)] disabled:cursor-not-allowed disabled:opacity-60"
              >
                {saving ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    Saving changes…
                  </>
                ) : (
                  <>
                    Save changes
                    <span aria-hidden="true">→</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </section>
      </form>

      {/* Section 5: Data Portability & Permanent Account Erasure (DPDP Rights) */}
      <section
        aria-labelledby="dpdp-rights-heading"
        className="space-y-4 rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 sm:p-5"
      >
        <div className="border-b border-[var(--border-color)] pb-3.5">
          <p className="font-mono text-[11px] font-semibold text-[var(--text-secondary)]">
            06 · Your Data Rights (DPDP Act)
          </p>
          <h2 id="dpdp-rights-heading" className="mt-1 text-base font-semibold text-[var(--text-primary)]">
            Data portability &amp; permanent erasure
          </h2>
          <p className="mt-0.5 text-[13px] text-[var(--text-secondary)]">
            Download a portable JSON archive of your entire career state or permanently erase your account and all stored records.
          </p>
        </div>

        {/* Data Portability Row */}
        <div className="flex flex-col gap-4 rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <h3 className="text-[14px] font-semibold text-[var(--text-primary)]">
              Export your TalentBridge data
            </h3>
            <p className="text-[13px] text-[var(--text-secondary)]">
              Generates a structured <code className="font-mono text-xs">.json</code> bundle containing your profile, consents, roadmap progress, resumes, evidence ledger, and assessment attempts.
            </p>
          </div>
          <button
            type="button"
            onClick={handleExportData}
            disabled={exporting}
            data-testid="dpdp-export-button"
            className="inline-flex shrink-0 items-center justify-center gap-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-4 py-2.5 text-[13px] font-medium text-[var(--text-primary)] shadow-2xs transition hover:border-[var(--color-soft-green)] hover:bg-[var(--bg-elevated)] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {exporting ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Download className="h-4 w-4" aria-hidden="true" />
            )}
            {exporting ? 'Preparing archive…' : 'Download my data (.json)'}
          </button>
        </div>

        {/* Danger Zone: Permanent Erasure */}
        <div className="flex flex-col gap-4 rounded-xl border border-[var(--danger)]/35 bg-[var(--danger)]/10 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <div className="flex items-center gap-1.5 text-[var(--danger)]">
              <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <h3 className="text-[14px] font-semibold">
                Danger Zone · Delete account permanently
              </h3>
            </div>
            <p className="text-[13px] text-[var(--text-primary)]">
              Permanently deletes your profile, roadmap history, resumes, verified evidence, assessments, and uploaded files. This action cannot be undone.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setDeleteConfirmation('');
              setDeleteError('');
              setDeleteModalOpen(true);
            }}
            data-testid="dpdp-delete-open-button"
            className="inline-flex shrink-0 items-center justify-center gap-2 rounded-lg border border-[var(--danger)] bg-[var(--danger)] px-4 py-2.5 text-[13px] font-medium text-[var(--color-primary-fg)] shadow-2xs transition hover:opacity-90"
          >
            <Trash2 className="h-4 w-4" aria-hidden="true" />
            Delete account
          </button>
        </div>
      </section>

      {/* Two-step Permanent Account Deletion Confirmation Modal */}
      <AnimatePresence>
        {deleteModalOpen ? (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-account-modal-title"
          >
            <m.div
              key="delete-modal-backdrop"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={OVERLAY_FADE_TRANSITION}
              onClick={() => {
                if (!deleting) setDeleteModalOpen(false);
              }}
              className="fixed inset-0 bg-[#151C17]/55 backdrop-blur-xs"
            />
            <m.div
              key="delete-modal-panel"
              initial={{ opacity: 0, scale: 0.96, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 8 }}
              transition={SPRING_SNAPPY}
              className="relative z-10 w-full max-w-md rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-5 shadow-2xl"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--danger)]/15 text-[var(--danger)]">
                    <AlertTriangle className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <div>
                    <h2
                      id="delete-account-modal-title"
                      className="text-base font-semibold text-[var(--text-primary)]"
                    >
                      Permanently delete account?
                    </h2>
                    <p className="text-xs text-[var(--text-secondary)]">
                      Irreversible DPDP cascading erasure
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={deleting}
                  onClick={() => setDeleteModalOpen(false)}
                  aria-label="Close deletion modal"
                  className="rounded-lg p-1.5 text-[var(--text-muted)] transition hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>

              <div className="mt-4 space-y-3 text-[13px] leading-relaxed text-[var(--text-secondary)]">
                <p>
                  This will permanently remove your TalentBridge account, career profile, roadmap milestones, resume drafts, verified evidence items, and assessment records.
                </p>
                <p className="rounded-lg border border-[var(--warning)]/35 bg-[var(--warning)]/10 px-3 py-2 text-xs text-[var(--text-primary)]">
                  Tip: Consider downloading your <code className="font-mono">.json</code> data archive before proceeding.
                </p>
              </div>

              <form onSubmit={handleConfirmDeleteAccount} className="mt-5 space-y-4">
                <label className="block space-y-1.5" htmlFor="confirmDeleteInput">
                  <span className="block text-[13px] font-medium text-[var(--text-secondary)]">
                    Type <code className="rounded bg-[var(--bg-elevated)] px-1.5 py-0.5 font-mono text-xs font-semibold text-[var(--danger)]">DELETE</code> to confirm
                  </span>
                  <input
                    id="confirmDeleteInput"
                    type="text"
                    autoComplete="off"
                    value={deleteConfirmation}
                    onChange={(event) => setDeleteConfirmation(event.target.value)}
                    placeholder="DELETE"
                    disabled={deleting}
                    data-testid="dpdp-delete-confirm-input"
                    className={`${INPUT_CLASS} font-mono tracking-wider`}
                  />
                </label>

                {deleteError ? (
                  <p className="rounded-lg border border-[var(--danger)]/35 bg-[var(--danger)]/10 px-3 py-2 text-xs text-[var(--danger)]" role="alert">
                    {deleteError}
                  </p>
                ) : null}

                <div className="flex items-center justify-end gap-2.5 pt-2">
                  <button
                    type="button"
                    disabled={deleting}
                    onClick={() => setDeleteModalOpen(false)}
                    className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-4 py-2 text-[13px] font-medium text-[var(--text-primary)] transition hover:border-[var(--color-soft-green)] hover:bg-[var(--bg-elevated)]"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={deleteConfirmation !== 'DELETE' || deleting}
                    data-testid="dpdp-delete-confirm-submit"
                    className="inline-flex items-center gap-2 rounded-lg bg-[var(--danger)] px-4 py-2 text-[13px] font-medium text-[var(--color-primary-fg)] shadow-2xs transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {deleting ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                        Deleting account…
                      </>
                    ) : (
                      'Permanently delete'
                    )}
                  </button>
                </div>
              </form>
            </m.div>
          </div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}

