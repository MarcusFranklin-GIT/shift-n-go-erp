import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ParkSellList } from "@/app/(protected)/park-sell/park-sell-list";
import type { PsCar } from "@/lib/types";

// The Server Actions are mocked.
const actions = vi.hoisted(() => ({
  savePsCar: vi.fn(async () => ({ data: null, error: null })),
  setPsCarStatus: vi.fn(async () => ({ data: null, error: null })),
  recordPsSale: vi.fn(async () => ({ data: null, error: null })),
  cancelPsSale: vi.fn(async () => ({ data: null, error: null })),
}));
vi.mock("@/server/park-sell/actions", () => actions);
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

const listing = (over: Partial<PsCar> = {}): PsCar => ({
  id: "new",
  owner_name: "Suresh",
  owner_phone: "9876543210",
  make: "Hyundai",
  model: "Creta",
  year: 2019,
  reg_no: "KA01AB1234",
  status: "Available",
  final_price: null,
  owner_paid: null,
  sold_on: null,
  created_at: "2026-12-01T00:00:00.000Z",
  deleted_at: null,
  ...over,
});
const old = (over: Partial<PsCar> = {}) =>
  listing({ id: "old", make: null, model: null, year: null, reg_no: null, ...over });
const sold = { status: "Sold", final_price: 940000, owner_paid: 920000, sold_on: "2026-12-20" } as const;

const show = (...cars: PsCar[]) => render(<ParkSellList cars={cars} totalIncome={0} />);

// DataTable renders a table and phone cards, so row content and buttons appear twice.
const press = (name: string) => fireEvent.click(screen.getAllByRole("button", { name })[0]);
const drawer = () => within(screen.getByRole("dialog"));
const field = (label: string) =>
  drawer().getByLabelText<HTMLInputElement>(new RegExp(`^${label.replace(".", "\\.")}`));
const fill = (values: Record<string, string>) => {
  for (const [label, value] of Object.entries(values)) fireEvent.change(field(label), { target: { value } });
};
const submit = (name: string) => fireEvent.click(drawer().getByRole("button", { name }));

const openAdd = () => {
  show();
  press("Add car");
};
const openEdit = () => {
  show(old());
  press("Edit");
};
const openSaleConfirm = async (car: PsCar, price: string, ownerMoney: string) => {
  show(car);
  press("Sell");
  fill({ "Sold price": price, "Owner's money": ownerMoney });
  submit("Review sale");
  return (await screen.findByText(/ sold for .* today\./)).textContent;
};
const cancelText = async (car: PsCar) => {
  show(car);
  press("Cancel sale");
  return (await screen.findByText(/goes back to Available/)).textContent;
};

const car = { Make: "Hyundai", Model: "Creta", Year: "2019" };

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("park & sell list", () => {
  it("shows the car, its number and the owner", () => {
    show(listing());
    expect(screen.queryAllByText("2019 Hyundai Creta")).not.toHaveLength(0);
    expect(screen.queryAllByText("KA01AB1234")).not.toHaveLength(0);
    expect(screen.queryAllByText("Suresh")).not.toHaveLength(0);
  });

  it("an old listing shows No car details and the owner", () => {
    show(old());
    expect(screen.queryAllByText("No car details")).not.toHaveLength(0);
    expect(screen.queryAllByText("Suresh")).not.toHaveLength(0);
  });
});

describe("park & sell form", () => {
  it("adding without make, model or year shows the three messages and calls nothing", () => {
    openAdd();
    fill({ "Owner name": "Suresh" });
    submit("Add car");
    expect(screen.queryByText("Enter the make.")).not.toBeNull();
    expect(screen.queryByText("Enter the model.")).not.toBeNull();
    expect(screen.queryByText("Enter the year.")).not.toBeNull();
    expect(actions.savePsCar).not.toHaveBeenCalled();
  });

  it("a bad year is refused", () => {
    openAdd();
    fill({ ...car, Year: "19", "Owner name": "Suresh" });
    submit("Add car");
    expect(screen.queryByText("Enter a 4-digit year")).not.toBeNull();
    expect(actions.savePsCar).not.toHaveBeenCalled();
  });

  it("a good form sends the cleaned number and a numeric year", async () => {
    openAdd();
    fill({ ...car, "Registration no.": "ka-01 ab 1234", "Owner name": "Suresh", "Owner phone": "9876543210" });
    submit("Add car");
    await waitFor(() =>
      expect(actions.savePsCar).toHaveBeenCalledWith({
        owner_name: "Suresh",
        owner_phone: "9876543210",
        make: "Hyundai",
        model: "Creta",
        year: 2019,
        reg_no: "KA01AB1234",
      }),
    );
  });

  it("an old listing saves with all car details blank", async () => {
    openEdit();
    submit("Save changes");
    await waitFor(() =>
      expect(actions.savePsCar).toHaveBeenCalledWith(
        expect.objectContaining({ id: "old", make: null, model: null, year: null, reg_no: null }),
      ),
    );
  });

  it("an old listing with only a make typed is refused", () => {
    openEdit();
    fill({ Make: "Hyundai" });
    submit("Save changes");
    expect(screen.queryByText("Enter the model.")).not.toBeNull();
    expect(screen.queryByText("Enter the year.")).not.toBeNull();
    expect(actions.savePsCar).not.toHaveBeenCalled();
  });
});

describe("park & sell sale and cancel confirms", () => {
  it("the sale confirm names the car and the owner", async () => {
    expect(await openSaleConfirm(listing(), "940000", "920000")).toContain(
      "2019 Hyundai Creta (KA01AB1234) from Suresh sold for ₹9,40,000",
    );
  });

  it("the sale confirm of an old listing names the owner's car", async () => {
    expect(await openSaleConfirm(old(), "430000", "400000")).toContain("Suresh's car sold for ₹4,30,000");
  });

  it("the cancel confirm names the car and the owner", async () => {
    expect(await cancelText(listing(sold))).toContain(
      "2019 Hyundai Creta (KA01AB1234) from Suresh, sold for ₹9,40,000",
    );
  });

  it("the cancel confirm of an old listing names the owner's car", async () => {
    expect(await cancelText(old(sold))).toContain("Suresh's car, sold for ₹9,40,000");
  });
});
