const VERSION_PATH_PATTERN = /^\/v([^/]+)/;

export function extractFromUrl(req: Request): string | null {
  const url = new URL(req.url);
  const version = url.pathname.match(VERSION_PATH_PATTERN)?.[1];
  if (!version) {
    return null;
  }
  try {
    return decodeURIComponent(version);
  } catch {
    // Keep malformed escapes explicit so they cannot trigger default routing.
    return version;
  }
}
