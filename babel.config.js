module.exports = {
  presets: ['module:@react-native/babel-preset'],
  plugins: [
    ['module-resolver', { root: ['./'], alias: { '@': './src' } }],
    // Reanimated 4's worklets (photo zoom, home motion). Must stay last.
    'react-native-worklets/plugin',
  ],
};
