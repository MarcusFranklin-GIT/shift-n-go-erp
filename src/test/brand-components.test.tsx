import { cleanup, render, screen } from "@testing-library/react";
import { Wallet } from "lucide-react";
import { afterEach, describe, expect, it, vi } from "vitest";

// From the barrel: a component that does not exist yet fails only its own tests.
import { BrandMark, BrandWatermark, StatCard } from "@/components/app";

vi.mock("next/navigation", () => ({
  usePathname: () => "/",
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));

const card = { label: "Company free balance", value: "₹5,00,000.00", sub: "Cash and bank", href: "/capital" };

function linkName() {
  let name = "";
  screen.getByRole("link", {
    name: (accessibleName) => {
      name = accessibleName;
      return true;
    },
  });
  return name;
}

function plainCardName() {
  render(<StatCard {...card} />);
  const name = linkName();
  cleanup();
  return name;
}

afterEach(cleanup);

describe("StatCard", () => {
  it("keeps its accessible name with an icon, which is hidden from readers", () => {
    const expected = plainCardName();
    const { container } = render(<StatCard {...card} icon={Wallet} />);

    expect(screen.getByRole("link")).toHaveAccessibleName(expected);
    const icon = container.querySelector("svg");
    expect(icon).toBeInTheDocument();
    expect(icon?.closest('[aria-hidden="true"]')).not.toBeNull();
  });

  it.each([
    ["without an icon", undefined],
    ["with an icon", Wallet],
  ])("keeps its accessible name as the hero %s", (_, icon) => {
    const expected = plainCardName();
    const { container } = render(<StatCard {...card} icon={icon} variant="hero" />);

    expect(screen.getByRole("link")).toHaveAccessibleName(expected);
    expect(container.querySelector(".brand-hero")).toHaveClass("bg-sidebar");
  });
});

describe("BrandMark", () => {
  it("is one named image when large", () => {
    const { container } = render(<BrandMark size="lg" />);

    expect(container.querySelectorAll("img")).toHaveLength(1);
    expect(screen.getByRole("img")).toHaveAccessibleName("Shift N' GO, The car shop");
  });

  it("is a decorative image beside the visible name when small", () => {
    const { container } = render(<BrandMark size="sm" />);

    const images = container.querySelectorAll("img");
    expect(images).toHaveLength(1);
    expect(images[0]).toHaveAttribute("alt", "");
    expect(screen.getByText("SHIFT N' GO")).toBeVisible();
    expect(screen.getByText("The car shop")).toBeVisible();
  });
});

describe("BrandWatermark", () => {
  it("is hidden from readers and adds nothing to the accessible tree", () => {
    const { container } = render(<BrandWatermark />);

    expect(container.firstElementChild).toHaveAttribute("aria-hidden", "true");
    const images = container.querySelectorAll("img");
    expect(images).toHaveLength(1);
    expect(images[0]).toHaveAttribute("alt", "");
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
    expect(container).toHaveTextContent("");
  });
});
