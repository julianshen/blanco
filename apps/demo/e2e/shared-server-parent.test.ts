import process from "node:process";

// The worker can be interrupted before its fixture teardown is installed.
// Closing its IPC channel must also stop a child still waiting for readiness.
process.once("disconnect", () => process.kill(process.pid, "SIGTERM"));
