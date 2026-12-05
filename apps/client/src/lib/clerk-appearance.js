/**
 * Official Clerk Appearance API configuration (Nature Theme Light + Dark Mode).
 *
 * Uses Clerk's supported `variables` and `elements` APIs rather than targeting
 * internal `.cl-*` DOM selectors in global stylesheets, ensuring future Clerk
 * UI updates cannot break TalentBridge layouts.
 */

export const clerkProviderAppearance = Object.freeze({
  variables: Object.freeze({
    colorPrimary: '#547C35',
    colorBackground: '#FFFFFF',
    colorInputBackground: '#FFFFFF',
    colorInputText: '#29251F',
    colorText: '#29251F',
    colorTextSecondary: '#756F67',
    colorTextOnPrimaryBackground: '#FFFFFF',
    colorNeutral: '#704027',
    fontFamily: '"Geist", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
    borderRadius: '8px',
  }),
  elements: Object.freeze({
    card: {
      backgroundColor: '#FFFFFF',
      borderColor: '#E8E3DA',
      boxShadow: 'none',
    },
    formFieldInput: {
      borderColor: '#E8E3DA',
    },
    socialButtonsBlockButton: {
      borderColor: '#E8E3DA',
    },
  }),
});

export const clerkDarkProviderAppearance = Object.freeze({
  variables: Object.freeze({
    colorPrimary: '#729B43',
    colorBackground: '#222D24',
    colorInputBackground: '#1C261E',
    colorInputText: '#F2F0E9',
    colorText: '#F2F0E9',
    colorTextSecondary: '#B5BDB3',
    colorTextOnPrimaryBackground: '#151C17',
    colorNeutral: '#E8E3DA',
    fontFamily: '"Geist", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
    borderRadius: '8px',
  }),
  elements: Object.freeze({
    card: {
      backgroundColor: '#222D24',
      borderColor: '#364438',
      boxShadow: 'none',
    },
    socialButtonsBlockButton: {
      backgroundColor: '#29362B',
      borderColor: '#364438',
      color: '#F2F0E9',
    },
    socialButtonsBlockButtonText: {
      color: '#F2F0E9',
    },
    dividerLine: {
      backgroundColor: '#364438',
    },
    dividerText: {
      color: '#B5BDB3',
    },
    formFieldLabel: {
      color: '#F2F0E9',
    },
    formFieldInput: {
      backgroundColor: '#1C261E',
      borderColor: '#364438',
      color: '#F2F0E9',
    },
    footerActionText: {
      color: '#B5BDB3',
    },
  }),
});

export function getClerkProviderAppearance(theme) {
  return theme === 'dark' ? clerkDarkProviderAppearance : clerkProviderAppearance;
}

export const clerkAuthFormAppearance = Object.freeze({
  elements: Object.freeze({
    rootBox: {
      width: '100%',
    },
    cardBox: {
      width: '100%',
      boxShadow: 'none',
    },
  }),
});

export const clerkLocalization = Object.freeze({
  signIn: {
    start: {
      title: 'Sign in to TalentBridge',
      subtitle: 'Welcome back. Sign in to access your Career Operating System.',
    },
  },
  signUp: {
    start: {
      title: 'Create your TalentBridge account',
      subtitle: 'Start mapping your role tree, skill gaps, and next best action.',
    },
  },
});

export const clerkUserButtonAppearance = Object.freeze({
  elements: Object.freeze({
    avatarBox: {
      width: '32px',
      height: '32px',
    },
  }),
});
