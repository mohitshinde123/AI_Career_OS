import { UserButton } from '@clerk/react';
import { clerkUserButtonAppearance } from '../lib/clerk-appearance.js';

export default function ClerkNavUserButton() {
  return <UserButton appearance={clerkUserButtonAppearance} />;
}
