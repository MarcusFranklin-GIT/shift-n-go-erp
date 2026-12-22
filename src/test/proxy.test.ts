// @vitest-environment node
import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";

import { proxy } from "@/proxy";

const run = (path: string, cookie?: string) =>
  proxy(new NextRequest(`http://localhost:3000${path}`, cookie ? { headers: { cookie } } : {}));

const location = (response: Response) => response.headers.get("location");

describe("proxy", () => {
  it("sends a visitor without a session cookie to /login", () => {
    expect(location(run("/dashboard?x=1"))).toBe("http://localhost:3000/login");
  });

  it("lets /login through", () => {
    expect(location(run("/login"))).toBeNull();
  });

  // An expired cookie still looks like one: redirecting off /login would loop.
  it.each(["better-auth.session_token", "__Secure-better-auth.session_token"])(
    "only looks for the %s cookie, and never redirects away from /login",
    (name) => {
      expect(location(run("/dashboard", `${name}=stale.value`))).toBeNull();
      expect(location(run("/login", `${name}=stale.value`))).toBeNull();
    }
  );
});
