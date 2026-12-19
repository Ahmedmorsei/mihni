// First meaningful letter/number of a display name, skipping brackets,
// symbols, and whitespace so test labels like "[Gate 0.2 TEST] D" render
// a real initial instead of a lone bracket.
export function avatarInitial(name: string | null | undefined, fallback = "م"): string {
  const match = (name ?? "").match(/[A-Za-z0-9\u00C0-\u024F\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]/);
  return match ? match[0].toUpperCase() : fallback;
}
