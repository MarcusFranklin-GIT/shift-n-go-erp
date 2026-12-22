import { render, screen } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { LoginForm } from "@/app/login/login-form";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));

describe("LoginForm", () => {
  it("takes no input in the server's HTML, before React could keep it", () => {
    const page = document.createElement("div");
    page.innerHTML = renderToString(<LoginForm />);
    const controls = page.querySelectorAll("input, button");
    expect(controls).toHaveLength(3);
    controls.forEach((control) => expect(control).toBeDisabled());
  });

  it("takes input once the page is live", () => {
    render(<LoginForm />);
    expect(screen.getByLabelText("Email")).toBeEnabled();
    expect(screen.getByLabelText("Password")).toBeEnabled();
    expect(screen.getByRole("button", { name: "Sign in" })).toBeEnabled();
  });
});
