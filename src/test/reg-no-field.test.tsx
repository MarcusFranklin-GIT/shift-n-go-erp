import "@testing-library/jest-dom/vitest";
import { useState } from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RegNoField } from "@/components/app/form-field";
import { AddCarForm } from "@/app/(protected)/cars/add-car-form";

const createCar = vi.hoisted(() => vi.fn());
const push = vi.hoisted(() => vi.fn());

vi.mock("@/server/cars/actions", () => ({ createCar }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, refresh: vi.fn() }) }));

afterEach(cleanup);

const onValue = vi.fn();

function Harness({ initial = "" }: { initial?: string }) {
  const [value, setValue] = useState(initial);
  return (
    <RegNoField
      label="Registration no."
      value={value}
      onValueChange={(next) => {
        onValue(next);
        setValue(next);
      }}
    />
  );
}

function renderField(initial?: string) {
  render(<Harness initial={initial} />);
  return screen.getByLabelText<HTMLInputElement>("Registration no.");
}

/** What a browser does on an edit: new text and cursor first, then the input event. */
function edit(input: HTMLInputElement, value: string, cursor = value.length, init: InputEventInit = {}) {
  // The native setter, so React sees the value as changed.
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
  input.setSelectionRange(cursor, cursor);
  fireEvent.input(input, init);
}

describe("RegNoField", () => {
  beforeEach(() => onValue.mockClear());

  it("turns typed lowercase into uppercase", () => {
    const input = renderField();
    for (const ch of "ka01ab1234") edit(input, input.value + ch);
    expect(input).toHaveValue("KA01AB1234");
    expect(onValue).toHaveBeenLastCalledWith("KA01AB1234");
  });

  it("cleans a pasted number: lowercase, spaces, hyphens and symbols", () => {
    const input = renderField();
    const pasted = " ka-01 ab.1234/_#@ ";
    edit(input, pasted, pasted.length, { inputType: "insertFromPaste" });
    expect(input).toHaveValue("KA01AB1234");
    expect(onValue).toHaveBeenCalledExactlyOnceWith("KA01AB1234");
  });

  it.each([" ", "-", ".", "/", "_", "#", "é"])("drops %j typed at the end", (symbol) => {
    const input = renderField("KA01");
    edit(input, `KA01${symbol}`);
    expect(input).toHaveValue("KA01");
  });

  it("keeps the cursor just after a letter inserted mid-text", () => {
    const input = renderField("KA01B1234");
    edit(input, "KA01aB1234", 5);
    expect(input).toHaveValue("KA01AB1234");
    expect(input.selectionStart).toBe(5);
    expect(input.selectionEnd).toBe(5);
  });

  it("keeps the cursor in place when an invalid character is typed mid-text", () => {
    const input = renderField("KA01AB1234");
    edit(input, "KA01-AB1234", 5);
    expect(input).toHaveValue("KA01AB1234");
    expect(input.selectionStart).toBe(4);
    expect(input.selectionEnd).toBe(4);
  });

  it("places the cursor after the cleaned text of a mid-text paste", () => {
    const input = renderField("KA1234");
    edit(input, "KA-01 ab1234", 8);
    expect(input).toHaveValue("KA01AB1234");
    expect(input.selectionStart).toBe(6);
  });

  it.each([
    ["input before compositionend", false],
    ["another input after compositionend", true],
  ])("cleans composed text once, on compositionend (%s)", (_, inputAfter) => {
    const input = renderField();
    fireEvent.compositionStart(input);
    for (const text of ["k", "ka", "ka-", "ka-0"]) {
      edit(input, text, text.length, { isComposing: true });
      // Left alone while the keyboard is still composing.
      expect(input).toHaveValue(text);
    }
    fireEvent.compositionEnd(input, { data: "ka-0" });
    if (inputAfter) edit(input, input.value);
    expect(input).toHaveValue("KA0");
    expect(onValue).toHaveBeenLastCalledWith("KA0");
  });
});

describe("add-car form registration number", () => {
  const message = "Enter it like KA01AB1234 (use 0007 for 7)";

  beforeEach(() => {
    createCar.mockReset().mockResolvedValue({ data: "car-1", error: null });
    push.mockReset();
  });

  function submitWith(regNo: string) {
    render(<AddCarForm company={{ id: "co", name: "Shift N GO" }} investors={[]} />);
    edit(screen.getByLabelText<HTMLInputElement>("Registration no."), regNo);
    fireEvent.change(screen.getByLabelText("Purchase price"), { target: { value: "400000" } });
    fireEvent.click(screen.getByRole("button", { name: "Create car" }));
  }

  it.each(["KA01AB12", "KA", "MEX1234"])("blocks %s with the message", (regNo) => {
    submitWith(regNo);
    expect(screen.getByText(message)).toBeInTheDocument();
    expect(screen.getByLabelText("Registration no.")).toHaveAttribute("aria-invalid", "true");
    expect(createCar).not.toHaveBeenCalled();
  });

  it.each([
    ["", null],
    ["---", null],
    ["ka-01 ab 1234", "KA01AB1234"],
    ["dl1cab1234", "DL1CAB1234"],
    ["22bh1234aa", "22BH1234AA"],
  ])("saves %j as %j", async (typed, sent) => {
    submitWith(typed);
    await waitFor(() => expect(push).toHaveBeenCalledWith("/cars/car-1"));
    expect(screen.queryByText(message)).not.toBeInTheDocument();
    expect(createCar).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ car: expect.objectContaining({ reg_no: sent }) }),
    );
  });
});
