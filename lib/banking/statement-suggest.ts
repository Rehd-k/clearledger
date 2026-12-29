import type { AccountOption } from "@/lib/services/accountOptions";

const FEE_RE =
  /\b(stamp duty|nip charge|charge \+ vat|charge|bank fee|commission|sms|vat)\b/i;

function findByName(
  accounts: AccountOption[],
  pattern: RegExp,
): AccountOption | undefined {
  return accounts.find((account) => pattern.test(`${account.code} ${account.name}`));
}

export function suggestOffsetAccountId(
  line: { description: string; amount: string },
  accounts: AccountOption[],
): string | null {
  const amount = Number(line.amount);
  if (!Number.isFinite(amount) || amount === 0) return null;

  if (FEE_RE.test(line.description) && amount < 0) {
    return (
      findByName(accounts, /bank charge|bank fee|charges|commission/i)?.id ??
      findByName(accounts, /stamp|tax expense|levy/i)?.id ??
      accounts.find((account) => account.category === "EXPENSE")?.id ??
      null
    );
  }

  if (amount > 0) {
    return (
      findByName(accounts, /other income|service revenue|sales revenue/i)?.id ??
      accounts.find((account) => account.category === "REVENUE")?.id ??
      null
    );
  }

  return null;
}
