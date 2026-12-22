import "server-only";

import { StringDecoder } from "node:string_decoder";

type Terminal = NodeJS.ReadableStream & {
  isTTY?: boolean;
  setRawMode?: (raw: boolean) => unknown;
};

/** Ask for one line on a terminal without showing it. */
export async function readHidden(
  prompt: string,
  input: Terminal = process.stdin,
  output: NodeJS.WritableStream = process.stdout
): Promise<string> {
  if (!input.isTTY || !input.setRawMode) {
    throw new Error("Run this in an interactive terminal: the password is typed, not passed in.");
  }
  output.write(prompt);
  input.setRawMode(true);
  input.resume();
  const decoder = new StringDecoder("utf8");

  return new Promise((resolve, reject) => {
    let typed: string[] = [];
    const finish = (error?: Error) => {
      input.off("data", onData);
      input.setRawMode!(false);
      input.pause();
      output.write("\n");
      if (error) reject(error);
      else resolve(typed.join(""));
      typed = [];
    };
    const onData = (chunk: Buffer | string) => {
      for (const char of decoder.write(chunk as Buffer)) {
        if (char === "\r" || char === "\n") return finish();
        if (char === "\u0003" || char === "\u0004") return finish(new Error("cancelled"));
        if (char === "\u007f" || char === "\b") typed.pop();
        else if (char >= " ") typed.push(char);
      }
    };
    input.on("data", onData);
  });
}
