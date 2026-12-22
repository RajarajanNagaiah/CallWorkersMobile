// Windows build fix (Phase 14): React Native's C++ build writes object files whose paths exceed 260 characters.
// The Android SDK's default CMake 3.22.1 / ninja cannot handle that; CMake 3.31+ (with its newer ninja) can,
// once Windows long paths are enabled. This plugin points Gradle at the newest CMake ≥ 3.31 installed in the SDK
// by writing cmake.dir to android/local.properties during prebuild. No effect on macOS / Linux / EAS.
const fs = require("fs");
const path = require("path");
const { withDangerousMod } = require("expo/config-plugins");

const MIN = [3, 31];

function newestCmake(sdkDir) {
  const root = path.join(sdkDir, "cmake");
  if (!fs.existsSync(root)) return null;
  const versions = fs
    .readdirSync(root)
    .map((name) => ({ name, parts: name.split(".").map((n) => parseInt(n, 10)) }))
    .filter((v) => v.parts.length >= 2 && v.parts.every((n) => !Number.isNaN(n)))
    .filter((v) => v.parts[0] > MIN[0] || (v.parts[0] === MIN[0] && v.parts[1] >= MIN[1]))
    .filter((v) => fs.existsSync(path.join(root, v.name, "bin", "cmake.exe")))
    .sort((a, b) => {
      for (let i = 0; i < 3; i++) if ((a.parts[i] ?? 0) !== (b.parts[i] ?? 0)) return (b.parts[i] ?? 0) - (a.parts[i] ?? 0);
      return 0;
    });
  return versions.length ? path.join(root, versions[0].name) : null;
}

module.exports = function withWindowsCmake(config) {
  return withDangerousMod(config, [
    "android",
    (cfg) => {
      if (process.platform !== "win32") return cfg;
      const sdkDir =
        process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT || path.join(process.env.LOCALAPPDATA || "", "Android", "Sdk");
      const cmakeDir = newestCmake(sdkDir);
      if (!cmakeDir) {
        console.warn(
          "\n[withWindowsCmake] No CMake 3.31+ in " + sdkDir + "\\cmake. Install it: Android Studio → SDK Manager → SDK Tools → " +
            "tick 'Show Package Details' → CMake 3.31.x → Apply. Then run: npx expo prebuild --platform android --clean\n"
        );
        return cfg;
      }
      const file = path.join(cfg.modRequest.platformProjectRoot, "local.properties");
      const lines = fs.existsSync(file)
        ? fs.readFileSync(file, "utf8").split(/\r?\n/).filter((l) => l.trim() !== "" && !l.startsWith("cmake.dir="))
        : [];
      // Java properties escaping: C:\Users\… → C\:\\Users\\…
      lines.push("cmake.dir=" + cmakeDir.replace(/\\/g, "\\\\").replace(/:/g, "\\:"));
      fs.writeFileSync(file, lines.join("\n") + "\n");
      console.log("[withWindowsCmake] Using CMake at " + cmakeDir);
      return cfg;
    }
  ]);
};
