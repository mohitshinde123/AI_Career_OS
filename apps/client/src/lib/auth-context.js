import { createContext, useContext } from 'react';

export const AuthStatusContext = createContext({
  isLoaded: true,
  isSignedIn: false,
  isConfigured: false,
});

export function useAuthStatus() {
  return useContext(AuthStatusContext);
}
