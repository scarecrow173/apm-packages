#!/usr/bin/env node

const [, , command, ...args] = process.argv;

function usage() {
  return [
    "usage: cli-fixture <command> [value]",
    "commands:",
    "  ok <value>  print a successful result",
    "  fail        print an error and exit 7",
  ].join("\n");
}

if (command === "--help" || command === "-h") {
  process.stdout.write(`${usage()}\n`);
  process.exit(0);
}

if (command === undefined) {
  process.stderr.write(`error: missing command\n${usage()}\n`);
  process.exit(2);
}

if (command === "ok") {
  if (args.length !== 1 || args[0].length === 0) {
    process.stderr.write("error: ok requires exactly one non-empty value\n");
    process.exit(2);
  }
  process.stdout.write(`ok:${args[0]}\n`);
  process.exit(0);
}

if (command === "fail") {
  process.stderr.write("error: requested failure\n");
  process.exit(7);
}

process.stderr.write(`error: unknown command: ${command}\n`);
process.exit(3);
