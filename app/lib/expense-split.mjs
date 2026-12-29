// Amounts are integer VND. Optional shares align with the ordered people
// array; absent/null denotes the historical equal-split calculation.
/** @param {unknown} shares @param {unknown} amount @param {unknown} people */
export function validCustomShares(shares, amount, people) {
  if (shares == null) return true;
  if (
    !Array.isArray(shares) ||
    !Array.isArray(people) ||
    shares.length !== people.length ||
    !shares.length ||
    typeof amount !== "number" ||
    !Number.isSafeInteger(amount) ||
    amount < 1
  )
    return false;
  let total = 0n;
  for (const share of shares) {
    if (typeof share !== "number" || !Number.isSafeInteger(share) || share < 0)
      return false;
    total += BigInt(share);
  }
  return total === BigInt(amount);
}

/** @param {number} amount @param {number} count */
export function equalShares(amount, count) {
  if (
    !Number.isSafeInteger(amount) ||
    amount < 0 ||
    !Number.isSafeInteger(count) ||
    count < 1
  )
    return [];
  const n = BigInt(amount),
    k = BigInt(count);
  const quotient = n / k,
    remainder = n % k;
  return Array.from({ length: count }, (_, index) =>
    Number(quotient + (BigInt(index) < remainder ? 1n : 0n)),
  );
}

/** @param {{amount:number,people:string[],shares?:number[]|null}} expense */
export function expenseShares(expense) {
  // Invalid historical/custom data never silently falls back to equal: that
  // would present incorrect debts. The database prevents such writes.
  if (expense.shares != null) {
    if (!validCustomShares(expense.shares, expense.amount, expense.people))
      throw Error("Số tiền chia riêng không hợp lệ.");
    return expense.shares;
  }
  return equalShares(expense.amount, expense.people.length);
}
