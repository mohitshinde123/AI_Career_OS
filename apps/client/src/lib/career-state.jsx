import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useAuth } from '@clerk/react';
import { apiRequest } from './api.js';
import { deriveControlCenterState } from './career-state-selectors.js';

const CareerStateContext = createContext(null);

export function CareerStateProvider({ children }) {
  const { getToken, isLoaded, isSignedIn } = useAuth();
  const [account, setAccount] = useState(null);
  const [roadmapState, setRoadmapState] = useState(null);
  const [resumes, setResumes] = useState([]);
  const [skillGapState, setSkillGapState] = useState(null);
  const [nextBestActionState, setNextBestActionState] = useState(null);
  const [evidenceState, setEvidenceState] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [lastSyncedAt, setLastSyncedAt] = useState(null);

  const refreshCareerState = useCallback(async (signal) => {
    if (!isLoaded) {
      return;
    }

    if (!isSignedIn) {
      setAccount(null);
      setRoadmapState(null);
      setResumes([]);
      setSkillGapState(null);
      setNextBestActionState(null);
      setEvidenceState(null);
      setError('');
      setLoading(false);
      return;
    }

    setLoading(true);
    setError('');

    try {
      const fetchCareerSnapshot = async (token) => Promise.allSettled([
        apiRequest('/me', { token, signal }),
        apiRequest('/roadmaps/current', { token, signal }),
        apiRequest('/resumes?status=active', { token, signal }),
        apiRequest('/skill-gaps/current', { token, signal }),
        apiRequest('/next-best-action/current', { token, signal }),
        apiRequest('/evidence/summary', { token, signal }),
      ]);

      let token = await getToken();
      if (!token) {
        token = await getToken({ skipCache: true });
      }
      if (!token) {
        throw new Error('Your signed-in session is not ready. Please try again.');
      }

      let [
        accountResult,
        roadmapResult,
        resumesResult,
        skillGapResult,
        nextBestActionResult,
        evidenceResult,
      ] = await fetchCareerSnapshot(token);

      if (
        accountResult.status === 'rejected'
        && accountResult.reason?.status === 401
        && accountResult.reason?.name !== 'AbortError'
      ) {
        const refreshedToken = await getToken({ skipCache: true });
        if (refreshedToken && refreshedToken !== token) {
          [
            accountResult,
            roadmapResult,
            resumesResult,
            skillGapResult,
            nextBestActionResult,
            evidenceResult,
          ] = await fetchCareerSnapshot(refreshedToken);
        }
      }

      if (accountResult.status === 'fulfilled') {
        setAccount(accountResult.value);
      } else if (accountResult.reason?.name !== 'AbortError') {
        if (accountResult.reason?.status === 401) {
          throw new Error(
            'Your signed-in session could not be verified by the API server. Retry, or sign out and sign back in.',
          );
        }
        throw accountResult.reason;
      }

      if (roadmapResult.status === 'fulfilled') {
        setRoadmapState(roadmapResult.value);
      } else if (roadmapResult.reason?.name !== 'AbortError') {
        setRoadmapState(null);
      }

      if (resumesResult.status === 'fulfilled') {
        setResumes(resumesResult.value?.items || []);
      } else if (resumesResult.reason?.name !== 'AbortError') {
        setResumes([]);
      }

      if (skillGapResult.status === 'fulfilled') {
        setSkillGapState(skillGapResult.value);
      } else if (skillGapResult.reason?.name !== 'AbortError') {
        setSkillGapState(null);
      }

      if (nextBestActionResult.status === 'fulfilled') {
        setNextBestActionState(nextBestActionResult.value);
      } else if (nextBestActionResult.reason?.name !== 'AbortError') {
        setNextBestActionState(null);
      }

      if (evidenceResult.status === 'fulfilled') {
        setEvidenceState(evidenceResult.value);
      } else if (evidenceResult.reason?.name !== 'AbortError') {
        setEvidenceState(null);
      }

      setLastSyncedAt(new Date().toISOString());
    } catch (requestError) {
      if (requestError?.name !== 'AbortError') {
        setError(requestError?.message || 'Unable to load your career state.');
      }
    } finally {
      setLoading(false);
    }
  }, [getToken, isLoaded, isSignedIn]);

  const refreshNextBestAction = useCallback(async (triggerSource = 'manual_refresh') => {
    if (!isSignedIn) return null;
    let token = await getToken();
    if (!token) {
      token = await getToken({ skipCache: true });
    }
    if (!token) {
      throw new Error('Your signed-in session is not ready. Please try again.');
    }

    const updated = await apiRequest('/next-best-action/refresh', {
      token,
      method: 'POST',
      body: { triggerSource },
    });
    setNextBestActionState(updated);
    return updated;
  }, [getToken, isSignedIn]);

  const dismissNextBestAction = useCallback(async (actionId) => {
    if (!actionId || !isSignedIn) return null;
    let token = await getToken();
    if (!token) {
      token = await getToken({ skipCache: true });
    }
    if (!token) {
      throw new Error('Your signed-in session is not ready. Please try again.');
    }

    const updated = await apiRequest('/next-best-action/dismiss', {
      token,
      method: 'POST',
      body: { actionId },
    });
    setNextBestActionState(updated);
    return updated;
  }, [getToken, isSignedIn]);

  const recalculateSkillGaps = useCallback(async () => {
    if (!isSignedIn) return null;
    let token = await getToken();
    if (!token) {
      token = await getToken({ skipCache: true });
    }
    if (!token) {
      throw new Error('Your signed-in session is not ready. Please try again.');
    }

    const updated = await apiRequest('/skill-gaps/refresh', {
      token,
      method: 'POST',
      body: { triggerSource: 'manual_refresh' },
    });
    setSkillGapState(updated);
    await refreshCareerState().catch(() => {});
    return updated;
  }, [getToken, isSignedIn, refreshCareerState]);

  const setAccountProfile = useCallback((updatedProfile) => {
    if (!updatedProfile || typeof updatedProfile !== 'object') return;
    setAccount((previous) => (
      previous
        ? { ...previous, profile: updatedProfile }
        : {
          user: null,
          profile: updatedProfile,
          onboardingCompleted: Boolean(updatedProfile.onboardingCompletedAt),
        }
    ));
    setLastSyncedAt(new Date().toISOString());
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    refreshCareerState(controller.signal);
    return () => controller.abort();
  }, [refreshCareerState]);

  const controlCenter = useMemo(
    () => deriveControlCenterState({
      account,
      roadmapState,
      resumes,
      skillGapState,
      nextBestActionState,
      evidenceState,
    }),
    [account, roadmapState, resumes, skillGapState, nextBestActionState, evidenceState],
  );

  const value = useMemo(
    () => ({
      account,
      roadmapState,
      resumes,
      skillGapState,
      nextBestActionState,
      evidenceState,
      controlCenter,
      loading,
      error,
      lastSyncedAt,
      refreshCareerState,
      setAccountProfile,
      recalculateSkillGaps,
      refreshNextBestAction,
      dismissNextBestAction,
    }),
    [
      account,
      roadmapState,
      resumes,
      skillGapState,
      nextBestActionState,
      evidenceState,
      controlCenter,
      loading,
      error,
      lastSyncedAt,
      refreshCareerState,
      setAccountProfile,
      recalculateSkillGaps,
      refreshNextBestAction,
      dismissNextBestAction,
    ],
  );

  return (
    <CareerStateContext.Provider value={value}>
      {children}
    </CareerStateContext.Provider>
  );
}

export function useCareerState() {
  const ctx = useContext(CareerStateContext);
  if (!ctx) {
    throw new Error('useCareerState must be used within CareerStateProvider.');
  }
  return ctx;
}
