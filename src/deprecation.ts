import type { DeprecationConfig } from "./types.js";

export function applyDeprecationHeaders(
  headers: Headers,
  config: DeprecationConfig
): void {
  const sunsetAt = config.sunset?.getTime();
  const deprecatedSince = config.deprecatedSince?.getTime();
  if (sunsetAt !== undefined && !Number.isFinite(sunsetAt)) {
    throw new RangeError("sunset must be a valid Date");
  }
  if (deprecatedSince !== undefined && !Number.isFinite(deprecatedSince)) {
    throw new RangeError("deprecatedSince must be a valid Date");
  }

  // RFC 8594: Sunset header (HTTP-date format)
  if (config.sunset) {
    headers.set("Sunset", config.sunset.toUTCString());
  }

  // RFC 9745: Deprecation header (Unix timestamp)
  const deprecatedAt =
    deprecatedSince ??
    Math.min(Date.now(), sunsetAt ?? Number.POSITIVE_INFINITY);
  const timestamp = Math.floor(deprecatedAt / 1000);
  headers.set("Deprecation", `@${timestamp}`);

  // RFC 8594: Link header
  if (config.link) {
    headers.append("Link", `<${config.link}>; rel="deprecation"`);
  }
}
