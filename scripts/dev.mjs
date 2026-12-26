import { spawn } from "node:child_process";
import { dirname, join } from "node:path";

function runNpm(args) {
  if (process.platform !== "win32") return spawn("npm", args, { stdio: "inherit" });
  const npmCli = process.env.npm_execpath || join(dirname(process.execPath), "node_modules", "npm", "bin", "npm-cli.js");
  return spawn(process.execPath, [npmCli, ...args], { stdio: "inherit" });
}

const children = [
  runNpm(["--prefix", "backend", "run", "start:dev"]),
  runNpm(["run", "dev:web"]),
];

let stopping = false;
function stop(signal = "SIGTERM") {
  if (stopping) return;
  stopping = true;
  for (const child of children) if (!child.killed) child.kill(signal);
}

process.on("SIGINT", () => stop("SIGINT"));
process.on("SIGTERM", () => stop("SIGTERM"));
for (const child of children) child.on("exit", (code) => {
  if (!stopping) {
    console.error(`A development service exited${code === null ? "." : ` with code ${code}.`}`);
    stop();
    process.exitCode = code ?? 1;
  }
});
