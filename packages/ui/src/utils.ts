export function cn(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(' ');
}

export function formatInrMinor(amountMinor: number, options?: { showZeroAsFree?: boolean }): string {
  if (amountMinor === 0 && options?.showZeroAsFree) {
    return 'Free';
  }
  const rupees = Math.round(amountMinor / 100);
  return `₹${rupees.toLocaleString('en-IN')}`;
}
