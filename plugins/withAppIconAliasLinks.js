const { withAndroidManifest } = require('expo/config-plugins');

// expo-alternate-app-icons copies every app intent filter (our https deep links) onto each
// icon alias. MainActivity keeps those filters too, so a link would match two components
// and Android could ask "Open with KarmaVerse / KarmaVerse". Aliases only need the
// launcher filter; deep links stay on MainActivity.
module.exports = function withAppIconAliasLinks(config) {
  return withAndroidManifest(config, (cfg) => {
    const app = cfg.modResults.manifest.application?.[0];
    for (const alias of app?.['activity-alias'] ?? []) {
      if (!String(alias.$?.['android:name'] || '').startsWith('.MainActivity')) continue;
      alias['intent-filter'] = (alias['intent-filter'] ?? []).filter((f) => {
        const main = f.action?.some((a) => a.$['android:name'] === 'android.intent.action.MAIN');
        const launcher = f.category?.some((c) => c.$['android:name'] === 'android.intent.category.LAUNCHER');
        return main && launcher;
      });
    }
    return cfg;
  });
};
