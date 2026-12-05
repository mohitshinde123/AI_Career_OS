import React, { Suspense, lazy } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, useLocation } from 'react-router-dom';
import { PageLoader } from './components/Feedback.jsx';
import PublicZeroAuthApp from './app/PublicZeroAuthApp.jsx';
import { ThemeProvider } from './context/ThemeContext.jsx';
import './index.css';
import './styles/global.css';

const ClerkAppShell = lazy(() => import('./app/ClerkAppShell.jsx'));

const publishableKey = String(import.meta.env.VITE_CLERK_PUBLISHABLE_KEY || '').trim();
const isValidPublishableKey = /^pk_(test|live)_/.test(publishableKey);
const root = createRoot(document.getElementById('root'));

const configurationErrorMessage = !publishableKey
  ? 'VITE_CLERK_PUBLISHABLE_KEY is missing. Copy .env.example to .env, add your Clerk publishable key, and restart the development server.'
  : 'VITE_CLERK_PUBLISHABLE_KEY is malformed. Expected a Clerk publishable key starting with pk_test_ (development) or pk_live_ (production).';

function isPublicZeroAuthPath(pathname) {
  return pathname.startsWith('/p/') || pathname.startsWith('/u/');
}

function RootRouterShell() {
  const { pathname } = useLocation();

  if (isPublicZeroAuthPath(pathname)) {
    return <PublicZeroAuthApp />;
  }

  return (
    <Suspense fallback={<PageLoader label="Loading TalentBridge" />}>
      <ClerkAppShell
        publishableKey={publishableKey}
        isValidPublishableKey={isValidPublishableKey}
        configurationError={configurationErrorMessage}
      />
    </Suspense>
  );
}

root.render(
  <React.StrictMode>
    <ThemeProvider>
      <BrowserRouter>
        <RootRouterShell />
      </BrowserRouter>
    </ThemeProvider>
  </React.StrictMode>,
);
