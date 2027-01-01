import { applyDeprecationHeaders } from "./deprecation.js";
import { extractFromAccept } from "./strategies/accept.js";
import { extractFromHeader } from "./strategies/header.js";
import { extractFromUrl } from "./strategies/url.js";
import type {
  DeprecationConfig,
  RequestHandler,
  VersionStrategy,
} from "./types.js";

function varyByVersionHeader(response: Response, header: string): Response {
  if (response.status < 200) {
    return response;
  }

  const vary = response.headers.get("Vary") ?? "";
  const versionHeader = header.toLowerCase();
  if (
    vary.split(",").some((name) => {
      const field = name.trim().toLowerCase();
      return field === "*" || field === versionHeader;
    })
  ) {
    return response;
  }

  try {
    response.headers.append("Vary", header);
    return response;
  } catch (error) {
    if (!(error instanceof TypeError)) {
      throw error;
    }
  }

  const headers = new Headers(response.headers);
  headers.append("Vary", header);
  return new Response(response.body, {
    headers,
    status: response.status,
    statusText: response.statusText,
  });
}

export interface VersionRouterOptions {
  defaultVersion?: string;
  headerName?: string;
  strategy: VersionStrategy;
  versions: {
    [version: string]: {
      deprecated?: boolean;
      deprecation?: DeprecationConfig;
    };
  };
}

export class VersionRouter {
  private readonly handlers = new Map<string, RequestHandler>();
  private readonly opts: VersionRouterOptions;

  constructor(opts: VersionRouterOptions) {
    this.opts = opts;
  }

  handle(version: string, handler: RequestHandler): this {
    this.handlers.set(version, handler);
    return this;
  }

  resolveVersion(req: Request): string | null {
    let version: string | null = null;

    switch (this.opts.strategy) {
      case "header":
        version = extractFromHeader(req, this.opts.headerName ?? "Api-Version");
        break;
      case "url":
        version = extractFromUrl(req);
        break;
      case "accept":
        version = extractFromAccept(req);
        break;
      default:
        return null;
    }

    if (!version && this.opts.defaultVersion) {
      version = this.opts.defaultVersion;
    }

    return version;
  }

  middleware(): (req: Request) => Promise<Response> {
    return async (req: Request): Promise<Response> => {
      const version = this.resolveVersion(req);

      if (!version) {
        return new Response(
          JSON.stringify({ error: "API version is required" }),
          {
            headers: { "Content-Type": "application/json" },
            status: 400,
          }
        );
      }

      const handler = this.handlers.get(version);
      if (!handler) {
        return new Response(
          JSON.stringify({ error: `Unsupported API version: ${version}` }),
          {
            headers: { "Content-Type": "application/json" },
            status: 400,
          }
        );
      }

      let response = await handler(req);

      const versionConfig = this.opts.versions[version];
      if (versionConfig?.deprecated && response.status >= 200) {
        const headers = new Headers(response.headers);
        applyDeprecationHeaders(headers, versionConfig.deprecation ?? {});
        response = new Response(response.body, {
          headers,
          status: response.status,
          statusText: response.statusText,
        });
      }

      if (this.opts.strategy === "header") {
        return varyByVersionHeader(
          response,
          this.opts.headerName ?? "Api-Version"
        );
      }
      if (this.opts.strategy === "accept") {
        return varyByVersionHeader(response, "Accept");
      }

      return response;
    };
  }
}

export function createVersionRouter(opts: VersionRouterOptions): VersionRouter {
  return new VersionRouter(opts);
}
