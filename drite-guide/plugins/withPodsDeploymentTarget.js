// Newer Xcode versions (iOS 27.1 SDK) refuse to build CocoaPods targets that
// still declare a very old iOS deployment target (9.0 to 13.x), for example
// SDWebImage, ReachabilitySwift, react-native-maps and AsyncStorage.
// The app itself already needs iOS 15.1, so raising those pods to 15.1
// changes nothing for users and lets the app build with the newest Xcode,
// which is needed for full-screen support on iPhone Duo.
const fs = require('fs');
const path = require('path');
const { withDangerousMod } = require('expo/config-plugins');

const MIN_TARGET = '15.1';
const MARKER = '# drite: raise old pod deployment targets';

const SNIPPET = `
    ${MARKER}
    installer.pods_project.targets.each do |target|
      target.build_configurations.each do |build_config|
        current = build_config.build_settings['IPHONEOS_DEPLOYMENT_TARGET']
        if current && Gem::Version.new(current) < Gem::Version.new('${MIN_TARGET}')
          build_config.build_settings['IPHONEOS_DEPLOYMENT_TARGET'] = '${MIN_TARGET}'
        end
      end
    end
`;

module.exports = function withPodsDeploymentTarget(config) {
  return withDangerousMod(config, [
    'ios',
    async (modConfig) => {
      const podfilePath = path.join(modConfig.modRequest.platformProjectRoot, 'Podfile');
      let podfile = fs.readFileSync(podfilePath, 'utf8');

      if (!podfile.includes(MARKER)) {
        // Run after react_native_post_install so nothing resets the value again.
        const afterReactNative = /react_native_post_install\([\s\S]*?\n\s*\)\n/;
        const postInstallStart = /post_install do \|installer\|\n/;
        const anchor = afterReactNative.test(podfile) ? afterReactNative : postInstallStart;
        if (!anchor.test(podfile)) {
          throw new Error('withPodsDeploymentTarget: post_install block not found in Podfile');
        }
        podfile = podfile.replace(anchor, (match) => match + SNIPPET);
        fs.writeFileSync(podfilePath, podfile);
      }

      return modConfig;
    },
  ]);
};
