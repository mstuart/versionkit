import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createVersionRouter } from "../src/router.js";

describe("VersionRouter", () => {
  it("dispatches to correct handler for header strategy", async () => {
    const router = createVersionRouter({
      strategy: "header",
      versions: {
        "1": {},
        "2": {},
      },
    });

    router
      .handle("1", () => new Response("v1"))
      .handle("2", () => new Response("v2"));

    const mw = router.middleware();

    const res = await mw(
      new Request("http://localhost/users", {
        headers: { "Api-Version": "2" },
      })
    );

    assert.equal(await res.text(), "v2");
  });

  it("varies explicit and fallback versions by the configured request header", async () => {
    const router = createVersionRouter({
      defaultVersion: "1",
      headerName: "X-API-Version",
      strategy: "header",
      versions: { "1": {}, "2": {} },
    });
    router
      .handle(
        "1",
        () => new Response("default", { headers: { Vary: "Origin" } })
      )
      .handle(
        "2",
        () => new Response("selected", { headers: { Vary: "x-api-version" } })
      );
    const middleware = router.middleware();

    const fallback = await middleware(new Request("http://localhost/users"));
    assert.equal(fallback.headers.get("Vary"), "Origin, X-API-Version");
    assert.equal(await fallback.text(), "default");

    const explicit = await middleware(
      new Request("http://localhost/users", {
        headers: { "X-API-Version": "2" },
      })
    );
    assert.equal(explicit.headers.get("Vary"), "x-api-version");
    assert.equal(await explicit.text(), "selected");
  });

  it("varies Accept routes and preserves immutable response headers", async () => {
    const router = createVersionRouter({
      strategy: "accept",
      versions: { v2: {} },
    });
    router.handle("v2", () =>
      Response.redirect("http://localhost/new-location")
    );

    const response = await router.middleware()(
      new Request("http://localhost/users", {
        headers: { Accept: "application/vnd.api.v2+json" },
      })
    );

    assert.equal(response.headers.get("Vary"), "Accept");
    assert.equal(
      response.headers.get("Location"),
      "http://localhost/new-location"
    );
    assert.equal(response.status, 302);
  });

  it("dispatches to correct handler for url strategy", async () => {
    const router = createVersionRouter({
      strategy: "url",
      versions: {
        "2": {},
      },
    });

    router.handle("2", () => new Response("url-v2"));

    const mw = router.middleware();
    const res = await mw(new Request("http://localhost/v2/users"));
    assert.equal(res.headers.get("Vary"), null);
    assert.equal(await res.text(), "url-v2");
  });

  it("routes a percent-encoded URL version to the matching handler", async () => {
    const router = createVersionRouter({
      strategy: "url",
      versions: { café: {} },
    });
    router.handle("café", () => new Response("accepted"));

    const response = await router.middleware()(
      new Request("http://localhost/vcaf%C3%A9/users")
    );

    assert.equal(response.status, 200);
    assert.equal(await response.text(), "accepted");
  });

  it("dispatches to correct handler for accept strategy", async () => {
    const router = createVersionRouter({
      strategy: "accept",
      versions: {
        v2: {},
      },
    });

    router.handle("v2", () => new Response("accept-v2"));

    const mw = router.middleware();
    const res = await mw(
      new Request("http://localhost/users", {
        headers: { Accept: "application/vnd.api.v2+json" },
      })
    );
    assert.equal(await res.text(), "accept-v2");
  });

  it("uses defaultVersion when no version found", async () => {
    const router = createVersionRouter({
      defaultVersion: "1",
      strategy: "header",
      versions: {
        "1": {},
      },
    });

    router.handle("1", () => new Response("default-v1"));

    const mw = router.middleware();
    const res = await mw(new Request("http://localhost/users"));
    assert.equal(await res.text(), "default-v1");
  });

  it("uses a custom version header and defaults only when it is absent", async () => {
    const router = createVersionRouter({
      defaultVersion: "1",
      headerName: "X-API-Version",
      strategy: "header",
      versions: { "1": {}, "2": {} },
    });
    router
      .handle("1", () => new Response("default-v1"))
      .handle("2", () => new Response("v2"));
    const middleware = router.middleware();

    const defaultResponse = await middleware(
      new Request("http://localhost/users", { headers: { "Api-Version": "2" } })
    );
    assert.equal(await defaultResponse.text(), "default-v1");

    const explicit = await middleware(
      new Request("http://localhost/users", {
        headers: { "X-API-Version": "2" },
      })
    );
    assert.equal(await explicit.text(), "v2");

    const unsupported = await middleware(
      new Request("http://localhost/users", {
        headers: { "X-API-Version": "3" },
      })
    );
    assert.equal(unsupported.status, 400);
    assert.deepEqual(await unsupported.json(), {
      error: "Unsupported API version: 3",
    });
  });

  it("returns 400 when no version found and no default", async () => {
    const router = createVersionRouter({
      strategy: "header",
      versions: {},
    });

    const mw = router.middleware();
    const res = await mw(new Request("http://localhost/users"));
    assert.equal(res.status, 400);

    const body = (await res.json()) as { error: string };
    assert.equal(body.error, "API version is required");
  });

  it("returns 400 for unsupported version", async () => {
    const router = createVersionRouter({
      strategy: "header",
      versions: {
        "1": {},
      },
    });

    router.handle("1", () => new Response("v1"));

    const mw = router.middleware();
    const res = await mw(
      new Request("http://localhost/users", {
        headers: { "Api-Version": "99" },
      })
    );
    assert.equal(res.status, 400);

    const body = (await res.json()) as { error: string };
    assert.equal(body.error, "Unsupported API version: 99");
  });

  it("resolveVersion returns correct version", () => {
    const router = createVersionRouter({
      strategy: "header",
      versions: {},
    });

    const req = new Request("http://localhost/users", {
      headers: { "Api-Version": "3" },
    });
    assert.equal(router.resolveVersion(req), "3");
  });
});
