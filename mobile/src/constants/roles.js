/**
 * Shared role definitions separating publicly selectable roles (Sign In / Create Account)
 * from internal operational roles (Coordinator / Admin) handled in backend and RootNavigator.
 */

export const ROLES = {
  CITIZEN: 'citizen',
  RESCUER: 'rescuer',
  COORDINATOR: 'coordinator',
  ADMIN: 'admin',
};

export const PUBLIC_AUTH_ROLES = [
  {
    id: ROLES.CITIZEN,
    title: 'Citizen',
    subtitle: 'Report & track injured animals',
    ctaLabel: 'Citizen',
  },
  {
    id: ROLES.RESCUER,
    title: 'Rescuer',
    subtitle: 'Respond to dispatch alerts',
    ctaLabel: 'Rescuer',
  },
];

export const INTERNAL_ROLES = [ROLES.COORDINATOR, ROLES.ADMIN];

export const ALL_APP_ROLES = [ROLES.CITIZEN, ROLES.RESCUER, ...INTERNAL_ROLES];

export const isPublicAuthRole = (value) =>
  PUBLIC_AUTH_ROLES.some((entry) => entry.id === value);

export const isInternalRole = (value) => INTERNAL_ROLES.includes(value);

export const getPublicAuthRole = (value) =>
  PUBLIC_AUTH_ROLES.find((entry) => entry.id === value) || PUBLIC_AUTH_ROLES[0];
