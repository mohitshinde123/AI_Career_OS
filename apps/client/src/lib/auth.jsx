import { useAuth } from '@clerk/react';
import { AuthStatusContext, useAuthStatus } from './auth-context.js';

export { useAuthStatus };

export function ClerkAuthStatusBridge({ children }) {
  const { isLoaded, isSignedIn } = useAuth();
  return (
    <AuthStatusContext.Provider
      value={{
        isLoaded,
        isSignedIn: Boolean(isSignedIn),
        isConfigured: true,
      }}
    >
      {children}
    </AuthStatusContext.Provider>
  );
}
