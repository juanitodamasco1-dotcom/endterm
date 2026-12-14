/** Parse the optional numeric input without truncating decimals or losing zero. */
export function parseEventParticipants(input: string): number | null {
  if (!input.trim()) return null;
  const value = Number(input);
  if (!Number.isSafeInteger(value) || value < 0 || value > 2147483647) {
    throw new Error("Target participants must be a whole number from 0 to 2,147,483,647.");
  }
  return value;
}
