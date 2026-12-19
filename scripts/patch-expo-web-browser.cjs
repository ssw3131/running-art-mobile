const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
// expo-web-browser 57.0.3 exposes private auth only on iOS. Keep Android
// opt-in and capability-checked. The app owns fallback and explicit retries.
const specs = [
  {
    "path": "android/build.gradle",
    "before": "51dd1d1acf6ba701f27537b9a6782666b1cfa004d5369b8748cd5c6ce377330b",
    "after": "affe0ca0e9e867ef3ac13846417eb824bf323b1664b820a7495e2a685a0696b7",
    "replacements": [
      [
        "implementation \"androidx.browser:browser:1.6.0\"",
        "implementation \"androidx.browser:browser:1.9.0\""
      ]
    ]
  },
  {
    "path": "android/src/main/java/expo/modules/webbrowser/WebBrowserOptions.kt",
    "before": "7cdcdff5f4889c1e0812ce33cad695bd1621d840d020414217f61aa7de9072a5",
    "after": "5284829f8f04838ec0ef7740cb1feb8462db8c7e9ed735b728624b95d1c888c0",
    "replacements": [
      [
        "@Field val browserPackage: String? = null,",
        "@Field val browserPackage: String? = null,\n  @Field val preferEphemeralSession: Boolean = false,"
      ]
    ]
  },
  {
    "path": "android/src/main/java/expo/modules/webbrowser/WebBrowserModule.kt",
    "before": "1be093f6ae87d8fa90b817e99a76f6b7f5348ce6ad007abcdca088cd82e6ae3f",
    "after": "34a65256b6293999412e62944930c7a22a54022832f1fc37b68044bfe88ee8a2",
    "replacements": [
      [
        "import androidx.browser.customtabs.CustomTabsIntent",
        "import androidx.browser.customtabs.CustomTabsClient\nimport androidx.browser.customtabs.CustomTabsIntent"
      ],
      [
        "    AsyncFunction(\"openBrowserAsync\")",
        "    // RunPen: use a browser that actually advertises isolated sessions.\n    AsyncFunction(\"getEphemeralBrowserPackageAsync\") {\n      val activities = customTabsResolver.customTabsResolvingActivities\n      val preferred = customTabsResolver.getPreferredCustomTabsResolvingActivity(activities)\n      (listOfNotNull(preferred) + activities).distinct().firstOrNull { pkg ->\n        try { CustomTabsClient.isEphemeralBrowsingSupported(context, pkg) } catch (_: Exception) { false }\n      }\n    }\n\n    AsyncFunction(\"openBrowserChooserAsync\") { url: String ->\n      val uri = url.toUri()\n      require(uri.scheme == \"https\" && !uri.host.isNullOrEmpty() && uri.userInfo == null)\n      val target = android.content.Intent(android.content.Intent.ACTION_VIEW, uri)\n        .addCategory(android.content.Intent.CATEGORY_BROWSABLE)\n      val activity = appContext.throwingActivity\n      activity.startActivity(android.content.Intent.createChooser(target, null))\n    }\n\n    AsyncFunction(\"openBrowserAsync\")"
      ],
      [
        "    val builder = CustomTabsIntent.Builder()",
        "    val builder = CustomTabsIntent.Builder()\n    if (options.preferEphemeralSession) {\n      val pkg = options.browserPackage ?: throw IllegalStateException(\"Isolated authentication browser missing\")\n      check(CustomTabsClient.isEphemeralBrowsingSupported(context, pkg)) { \"Isolated authentication browser unavailable\" }\n      builder.setEphemeralBrowsingEnabled(true)\n      builder.setShareState(CustomTabsIntent.SHARE_STATE_OFF)\n    }"
      ]
    ]
  }
];
const hash = text => createHash('sha256').update(text).digest('hex');
function patchSource(relative, source) {
 const spec = specs.find(s => s.path === relative);
 if (!spec) throw new Error('Unexpected browser patch path');
 if (hash(source) === spec.after) return source;
 if (hash(source) !== spec.before) throw new Error('Review upstream isolated auth changes: ' + relative);
 let result = source;
 for (const [before, after] of spec.replacements) result = result.replace(before, after);
 if (hash(result) !== spec.after) throw new Error('Unexpected isolated auth patch output');
 return result;
}
function apply(root = path.resolve(__dirname, '..')) {
 const project = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
 if (!project.expo?.autolinking?.android?.buildFromSource?.includes('expo-web-browser')) throw new Error('Isolated auth requires expo-web-browser buildFromSource');
 const pkg = path.join(root, 'node_modules/expo-web-browser');
 if (JSON.parse(fs.readFileSync(path.join(pkg, 'package.json'), 'utf8')).version !== '57.0.3') throw new Error('Review isolated auth patch for new expo-web-browser version');
 for (const spec of specs) {
  const file = path.join(pkg, spec.path), source = fs.readFileSync(file, 'utf8');
  const result = patchSource(spec.path, source);
  if (source !== result) fs.writeFileSync(file, result);
 }
}
module.exports = { apply, patchSource, specs };
if (require.main === module) { apply(); console.log('expo-web-browser isolated authentication patch applied'); }
