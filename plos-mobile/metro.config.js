// Metro needs this file in JavaScript.
const path = require("node:path");
const { getDefaultConfig } = require("expo/metro-config");

const projectRoot = __dirname;
/** Validators and pure rules shared with the web app (ARCHITECTURE §19.3). */
const sharedRoot = path.resolve(projectRoot, "../plos-app/src");

const config = getDefaultConfig(projectRoot);

config.watchFolders = [sharedRoot];

// A shared file must get its packages (zod, …) from this project, never from
// plos-app/node_modules: one copy of each in the bundle, and the same result in
// CI, where plos-app's packages aren't installed. So a package import made by a
// shared file is resolved as if this project's own code had made it.
const projectOrigin = path.join(projectRoot, "package.json");
const isPackage = (name) =>
  !name.startsWith(".") && !name.startsWith("@/") && !path.isAbsolute(name);

// The shared pillar list names its icons from lucide-react; the same icons, by
// the same names, come from lucide-react-native here (ARCHITECTURE §19.3).
const ALIASES = { "lucide-react": "lucide-react-native" };

config.resolver.resolveRequest = (context, moduleName, platform) => {
  const fromShared = context.originModulePath.startsWith(sharedRoot + path.sep);
  const origin = fromShared && isPackage(moduleName) ? projectOrigin : context.originModulePath;
  const name = ALIASES[moduleName] ?? moduleName;
  return context.resolveRequest({ ...context, originModulePath: origin }, name, platform);
};

module.exports = config;
