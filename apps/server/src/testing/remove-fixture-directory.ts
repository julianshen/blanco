import { rm } from "node:fs/promises";

// Finder can add .DS_Store between the directory scan and the final rmdir.
export function removeFixtureDirectory(directory: string): Promise<void> {
  return rm(directory, { recursive: true, force: true, maxRetries: 3, retryDelay: 50 });
}
