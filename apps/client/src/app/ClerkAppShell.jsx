import { ClerkProvider } from '@clerk/react';
import { useNavigate } from 'react-router-dom';
import App from './App.jsx';
import { ClerkAuthStatusBridge } from '../lib/auth.jsx';
import { clerkLocalization, getClerkProviderAppearance } from '../lib/clerk-appearance.js';
import { useTheme } from '../lib/theme.jsx';

export default function ClerkAppShell({ publishableKey, isValidPublishableKey, configurationError }) {
  const navigate = useNavigate();
  const { resolvedTheme } = useTheme();

  if (!isValidPublishableKey) {
    return <App configurationError={configurationError} />;
  }

  return (
    <ClerkProvider
      publishableKey={publishableKey}
      signInUrl="/sign-in"
      signUpUrl="/sign-up"
      signInFallbackRedirectUrl="/dashboard"
      signUpFallbackRedirectUrl="/onboarding"
      afterSignOutUrl="/"
      appearance={getClerkProviderAppearance(resolvedTheme)}
      localization={clerkLocalization}
      routerPush={(to) => navigate(to)}
      routerReplace={(to) => navigate(to, { replace: true })}
    >
      <ClerkAuthStatusBridge>
        <App />
      </ClerkAuthStatusBridge>
    </ClerkProvider>
  );
}
