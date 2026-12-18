export function checkApprovalBinding(expected: string, stored: string, calculated: string, expired: boolean) {
  if (expected !== stored || expected !== calculated) return 'invalid' as const;
  if (expired) return 'expired' as const;
  return null;
}
