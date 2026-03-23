module.exports = {
  packagerConfig: {
    asar: true,
    name: 'Gen2K Marketing Console',
    executableName: 'Gen2K-Marketing-Console',
    icon: './favicon', // Forge looks for .ico on Windows, .icns on Mac
    appCopyright: 'Copyright © 2026 Gen2K',
  },
  rebuildConfig: {},
  makers: [
    {
      name: '@electron-forge/maker-squirrel',
      config: {
        name: 'Gen2KMarketingConsole',
      },
    },
    {
      name: '@electron-forge/maker-zip',
      platforms: ['win32'],
    },
  ],
};
