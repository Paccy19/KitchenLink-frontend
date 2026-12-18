// Node module hooks that do the two things Vite does for src/ modules:
// resolve extensionless relative imports ('./client' -> './client.js') and
// replace `import.meta.env` with fixed test settings.
const ENV = '({ VITE_API_BASE_URL: "/api/v1", VITE_API_TIMEOUT: "8000" })';

export async function resolve(specifier, context, nextResolve) {
  const relative = specifier.startsWith('./') || specifier.startsWith('../');
  if (relative && !/\.[cm]?[jt]sx?$/.test(specifier) && context.parentURL?.includes('/src/')) {
    return nextResolve(`${specifier}.js`, context);
  }
  return nextResolve(specifier, context);
}

export async function load(url, context, nextLoad) {
  const result = await nextLoad(url, context);
  if (url.includes('/src/') && result.source) {
    return { ...result, source: String(result.source).replace(/import\.meta\.env/g, ENV) };
  }
  return result;
}
