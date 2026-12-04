/**
 * Dynamic Expo Configuration
 * Preserves bundle identifiers cleanly without proprietary map API keys.
 */
const fs = require('fs');
const path = require('path');

// Firebase config for Android push notifications. The file is kept out of git, so it is only
// added when present (GOOGLE_SERVICES_JSON lets a cloud build supply it from somewhere else).
const googleServicesFile =
  process.env.GOOGLE_SERVICES_JSON ||
  (fs.existsSync(path.join(__dirname, 'google-services.json')) ? './google-services.json' : undefined);

module.exports = ({ config }) => {
  return {
    ...config,
    android: {
      ...config.android,
      package: config.android?.package || 'com.animalrescue.bengaluru',
      ...(googleServicesFile ? { googleServicesFile } : {}),
    },
    ios: {
      ...config.ios,
      bundleIdentifier: config.ios?.bundleIdentifier || 'com.animalrescue.bengaluru',
    },
  };
};

