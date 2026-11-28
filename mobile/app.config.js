/**
 * Dynamic Expo Configuration
 * Preserves bundle identifiers cleanly without proprietary map API keys.
 */
module.exports = ({ config }) => {
  return {
    ...config,
    android: {
      ...config.android,
      package: config.android?.package || 'com.animalrescue.bengaluru',
    },
    ios: {
      ...config.ios,
      bundleIdentifier: config.ios?.bundleIdentifier || 'com.animalrescue.bengaluru',
    },
  };
};

