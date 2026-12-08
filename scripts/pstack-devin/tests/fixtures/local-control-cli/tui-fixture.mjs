#!/usr/bin/env node

let count = 0;
let quit = false;

process.stdout.write(`fixture-ready count=${count}\n`);
process.stdout.write("keys: <UP> increments, q quits\n");

if (process.stdin.isTTY && typeof process.stdin.setRawMode === "function") {
  process.stdin.setRawMode(true);
}
process.stdin.resume();
process.stdin.setEncoding("utf8");

function finish(reason) {
  if (quit) return;
  quit = true;
  process.stdout.write(`fixture-exit reason=${reason} count=${count}\n`);
  process.exit(reason === "quit" ? 0 : 30);
}

process.stdin.on("data", (chunk) => {
  if (chunk.includes("\u001b[A")) {
    count += 1;
    process.stdout.write(`count=${count}\n`);
  }
  if (chunk.includes("q")) {
    finish("quit");
  }
});

process.on("SIGINT", () => finish("sigint"));
process.on("SIGTERM", () => finish("sigterm"));

// Non-interactive probes may expose a stdin pipe instead of a TTY. Keep the
// fixture alive at that boundary too so write_to_process can be exercised;
// process.exit in finish() is the only normal cleanup path.
setInterval(() => {}, 60_000);
