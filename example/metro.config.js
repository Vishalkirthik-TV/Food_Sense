// example/metro.config.js
const path = require('path');
const fs = require('fs');
const { getDefaultConfig } = require('expo/metro-config');

const projectRoot = __dirname; // example/
const workspaceRoot = path.resolve(projectRoot, '..'); // repo root (your lib)
const libraryRoot = fs.realpathSync(workspaceRoot);

// Small helper to escape paths for a RegExp
const esc = (p) => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Block node_modules from the workspace root
// to prevent duplicate React/RN instances being bundled
const blockListRE = new RegExp(
  [workspaceRoot, libraryRoot]
    .map((root) => `${esc(root)}[\\\\/]node_modules[\\\\/].*`)
    .join('|')
);

const config = getDefaultConfig(projectRoot);

// Watch the library folder so edits in ../src/** refresh
config.watchFolders = Array.from(new Set([workspaceRoot, libraryRoot]));

config.resolver = {
  ...config.resolver,
  // IMPORTANT: allow resolving through symlinks (Yarn "link:..")
  unstable_enableSymlinks: true,
  // Ensure React/RN come from the example app only
  nodeModulesPaths: [path.join(projectRoot, 'node_modules')],
  blockList: blockListRE,
  extraNodeModules: {
    'react-native-vision-camera-ocr-plus': libraryRoot,
    'react': path.join(projectRoot, 'node_modules/react'),
    'react-native': path.join(projectRoot, 'node_modules/react-native'),
  },
  // (keep expo defaults but ensure TS extensions present)
  sourceExts: Array.from(
    new Set([...(config.resolver.sourceExts || []), 'cjs', 'ts', 'tsx', 'jsx'])
  ),
};

module.exports = config;
