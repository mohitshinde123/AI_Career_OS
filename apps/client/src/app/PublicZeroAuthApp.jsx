import { Suspense, lazy } from 'react';
import { Route, Routes } from 'react-router-dom';
import { Toaster } from 'sonner';
import { PageLoader } from '../components/Feedback.jsx';
import PublicLayout from '../layouts/PublicLayout.jsx';
import { LazyMotion, MotionConfig, domAnimation } from '../lib/motion.js';
import { useTheme } from '../lib/theme.jsx';

const PublicDossierPage = lazy(() => import('../features/proof-dossier/PublicDossierPage.jsx'));
const PublicProfilePage = lazy(() => import('../features/public-profile/PublicProfilePage.jsx'));
const NotFoundPage = lazy(() => import('../components/NotFoundPage.jsx'));

/**
 * Zero-Clerk public shell for `/p/:handle` and `/u/:handle`.
 * Keeps `@clerk/react` and `clerk.browser.js` completely out of the initial network graph
 * so external founders and recruiters can inspect verified dossiers instantaneously.
 */
export default function PublicZeroAuthApp() {
  const { resolvedTheme } = useTheme();

  return (
    <LazyMotion features={domAnimation} strict>
      <MotionConfig reducedMotion="user">
        <Suspense fallback={<PageLoader label="Loading verified profile" />}>
          <Routes>
            <Route path="/p/:handle" element={<PublicDossierPage />} />
            <Route element={<PublicLayout />}>
              <Route path="/u/:handle" element={<PublicProfilePage />} />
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
