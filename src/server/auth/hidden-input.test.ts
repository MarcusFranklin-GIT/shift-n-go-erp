import { PassThrough } from "node:stream";
import { describe, expect, it, vi } from "vitest";

import { readHidden } from "./hidden-input";

function terminal() {
  const input = Object.assign(new PassThrough(), { isTTY: true, setRawMode: vi.fn() });
  const output = new PassThrough();
  let shown = "";
  output.on("data", (chunk) => (shown += chunk));
  return { input, output, shown: () => shown };
}

describe("hidden password prompt", () => {
  it("reads a line without showing it", async () => {
    const { input, output, shown } = terminal();
    const answer = readHidden("Password: ", input, output);
    input.write("secrex\u007ft");
    input.write("!\r");
    expect(await answer).toBe("secret!");
    expect(shown()).toBe("Password: \n");
    expect(input.setRawMode.mock.calls).toEqual([[true], [false]]);
  });

  it("stops on Ctrl+C", async () => {
    const { input, output } = terminal();
    const answer = readHidden("Password: ", input, output);
    input.write("ab\u0003");
    await expect(answer).rejects.toThrow("cancelled");
    expect(input.setRawMode).toHaveBeenLastCalledWith(false);
  });

  it("refuses anything but a terminal, so the password is never piped in", async () => {
    await expect(readHidden("Password: ", new PassThrough(), new PassThrough())).rejects.toThrow(
      "terminal"
    );
  });
});
