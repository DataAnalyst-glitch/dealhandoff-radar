// ============================================================
// CommonJS/ESM interop for Forge packages.
//
// @forge/resolver and @forge/api are CommonJS packages that set
// `exports.default`. Because package.json has "type": "module", the Forge
// bundler treats our files as strict ES modules, and in that mode
// `import Resolver from '@forge/resolver'` gives the WHOLE module.exports
// object ({ default: Resolver, ... }) instead of the class. Calling
// `new Resolver()` then fails with "... is not a constructor".
//
// Import the namespace (`import * as mod`) and pass it here: this returns
// the real default export whichever way the bundler wrapped it.
// ============================================================
export function unwrapDefault(mod) {
  const outer = mod && mod.default !== undefined ? mod.default : mod;
  // Strict-ESM wrapping nests the real export one level deeper.
  return outer && outer.default !== undefined ? outer.default : outer;
}
