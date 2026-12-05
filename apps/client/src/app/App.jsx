import { Suspense, lazy } from 'react';
import { Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom';
import { useAuth } from '@clerk/react';
import { Toaster } from 'sonner';
import { ConfigurationPage, PageLoader } from '../components/Feedback.jsx';
import { WorkspaceShellSkeleton } from '../components/Skeletons.jsx';
import PublicLayout from '../layouts/PublicLayout.jsx';
import { CareerStateProvider } from '../lib/career-state.jsx';
import { LazyMotion, MotionConfig, domAnimation } from '../lib/motion.js';
import { useTheme } from '../lib/theme.jsx';
import { buildSignInRedirectUrl } from '../lib/url-safety.js';

const LandingPage = lazy(() => import('../pages/LandingPage.jsx'));
const PrivacyPolicyPage = lazy(() => import('../features/legal/PrivacyPolicyPage.jsx'));
const TermsPage = lazy(() => import('../features/legal/TermsPage.jsx'));
const AuthPage = lazy(() => import('../features/auth/AuthPage.jsx'));
const WorkspaceLayout = lazy(() => import('../layouts/WorkspaceLayout.jsx'));
const NotFoundPage = lazy(() => import('../components/NotFoundPage.jsx'));

const DashboardPage = lazy(() => import('../features/dashboard/DashboardPage.jsx'));
const EvidencePage = lazy(() => import('../features/evidence/EvidencePage.jsx'));
const AssessmentsPage = lazy(() => import('../features/assessments/AssessmentsPage.jsx'));
const InterviewsPage = lazy(() => import('../features/interviews/InterviewsPage.jsx'));
const InterviewSessionPage = lazy(() => import('../features/interviews/InterviewSessionPage.jsx'));
const RoadmapPage = lazy(() => import('../features/roadmap/RoadmapPage.jsx'));
const ResumeListPage = lazy(() => import('../features/resumes/ResumeListPage.jsx'));
const ResumeStudioPage = lazy(() => import('../features/resumes/ResumeStudioPage.jsx'));
const OnboardingPage = lazy(() => import('../features/onboarding/OnboardingPage.jsx'));
const ProfilePage = lazy(() => import('../features/profile/ProfilePage.jsx'));
const IndustryLibraryPage = lazy(() => import('../features/industries/IndustryLibraryPage.jsx'));
const RoleMarketplacePage = lazy(() => import('../features/career-directory/RoleMarketplacePage.jsx'));
const CareerSelectionPage = lazy(() => import('../features/career-selection/CareerSelectionPage.jsx'));
const PublicProfilePage = lazy(() => import('../features/public-profile/PublicProfilePage.jsx'));
const CoachPage = lazy(() => import('../features/coach/CoachPage.jsx'));
const OutcomesPage = lazy(() => import('../features/outcomes/OutcomesPage.jsx'));
const VerifiedJobsPage = lazy(() => import('../features/jobs/VerifiedJobsPage.jsx'));
const CompanyDirectoryPage = lazy(() => import('../features/companies/CompanyDirectoryPage.jsx'));
const CampusPage = lazy(() => import('../features/campus/CampusPage.jsx'));
const EmployerPage = lazy(() => import('../features/employer/EmployerPage.jsx'));
const AdminPage = lazy(() => import('../features/admin/AdminPage.jsx'));
const PublicDossierPage = lazy(() => import('../features/proof-dossier/PublicDossierPage.jsx'));
const ProofCreatePage = lazy(() => import('../features/proof-dossier/ProofCreatePage.jsx'));

function RequireSession({ children, configurationError }) {
  if (configurationError) {
    return <ConfigurationPage message={configurationError} />;
  }

  return <RequireClerkSession>{children}</RequireClerkSession>;
}

function RequireClerkSession({ children }) {
  const { isLoaded, isSignedIn } = useAuth();
  const location = useLocation();

  if (!isLoaded) {
    return <WorkspaceShellSkeleton label="Checking your session" />;
  }

  if (!isSignedIn) {
    return <Navigate to={buildSignInRedirectUrl(location.pathname, location.search)} replace />;
  }

  return children;
}

function AuthenticatedAppBoundary({ configurationError }) {
  return (
    <RequireSession configurationError={configurationError}>
      <CareerStateProvider>
        <Outlet />
      </CareerStateProvider>
    </RequireSession>
  );
}

export default function App({ configurationError }) {
  const { resolvedTheme } = useTheme();

  return (
    <LazyMotion features={domAnimation} strict>
      <MotionConfig reducedMotion="user">
        <Suspense fallback={<PageLoader label="Loading view" />}>
          <Routes>
            <Route element={<PublicLayout />}>
              <Route path="/" element={<LandingPage />} />
              {/* Clerk's path-based flows use nested URLs such as /sign-in/factor-one. */}
              <Route
                path="/sign-in/*"
                element={
                  configurationError ? (
                    <ConfigurationPage message={configurationError} />
                  ) : (
                    <AuthPage mode="sign-in" />
                  )
                }
              />
              <Route
                path="/sign-up/*"
                element={
                  configurationError ? (
                    <ConfigurationPage message={configurationError} />
                  ) : (
                    <AuthPage mode="sign-up" />
                  )
                }
              />
              <Route path="/u/:handle" element={<PublicProfilePage />} />
            </Route>

            {/* Public legal pages — always accessible whether signed in or signed out */}
            <Route path="/privacy-policy" element={<PrivacyPolicyPage />} />
            <Route path="/terms" element={<TermsPage />} />

            {/* Zero-login public Verified Proof Dossier route — mounted strictly OUTSIDE AuthenticatedAppBoundary */}
            <Route path="/p/:handle" element={<PublicDossierPage />} />

            {/* Route aliases for backward compatibility */}
            <Route path="/verified-jobs" element={<Navigate to="/jobs" replace />} />
            <Route path="/hiring-board" element={<Navigate to="/employer" replace />} />

            {/* Single persistent CareerStateProvider shared across onboarding, career selection, and workspace routes */}
            <Route element={<AuthenticatedAppBoundary configurationError={configurationError} />}>
              <Route path="/onboarding" element={<OnboardingPage />} />
              <Route path="/career-selection" element={<CareerSelectionPage />} />

              <Route element={<WorkspaceLayout />}>
                <Route path="/profile" element={<ProfilePage />} />
                <Route path="/dashboard" element={<DashboardPage />} />
                <Route path="/industries" element={<IndustryLibraryPage />} />
                <Route path="/roles" element={<RoleMarketplacePage />} />
                <Route path="/roadmap" element={<RoadmapPage />} />
                <Route path="/evidence" element={<EvidencePage />} />
                <Route path="/proof/create" element={<ProofCreatePage />} />
                <Route path="/assessments" element={<AssessmentsPage />} />
                <Route path="/interviews" element={<InterviewsPage />} />
                <Route path="/interviews/:sessionId" element={<InterviewSessionPage />} />
                <Route path="/coach" element={<CoachPage />} />
                <Route path="/outcomes" element={<OutcomesPage />} />
                <Route path="/jobs" element={<VerifiedJobsPage />} />
                <Route path="/companies" element={<CompanyDirectoryPage />} />
                <Route path="/campus" element={<CampusPage />} />
                <Route path="/employer" element={<EmployerPage />} />
                <Route path="/admin" element={<AdminPage />} />
                <Route path="/resumes" element={<ResumeListPage />} />
                <Route path="/resumes/new" element={<ResumeStudioPage />} />
                <Route path="/resumes/:resumeId" element={<ResumeStudioPage />} />
              </Route>
            </Route>

            <Route path="*" element={<NotFoundPage />} />
          </Routes>
        </Suspense>
        <Toaster
          richColors
          position="bottom-right"
          theme={resolvedTheme}
          toastOptions={{
            className: 'font-sans text-sm',
          }}
        />
      </MotionConfig>
    </LazyMotion>
  );
}
