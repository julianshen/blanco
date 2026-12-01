/** Format a count with its singular or plural noun. Zero uses the plural. [U-02] */
export function countLabel(count: number, singular: string, plural = `${singular}s`): string {
  return `${String(count)} ${count === 1 ? singular : plural}`;
}
