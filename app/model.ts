import { expenseShares, validCustomShares } from "./lib/expense-split.mjs";
export type Member = { id: string; name: string; removed?: boolean };
export type Activity = {
  id: string;
  name: string;
  date: string;
  time: string;
  /** Optional venue name; legacy records may use place for a venue or address. */
  placeName?: string;
  place: string;
  note: string;
};
export type Expense = {
  id: string;
  name: string;
  date: string;
  amount: number;
  payer: string;
  people: string[];
  /** Manual VND shares aligned with people; omitted/null means equal split. */
  shares?: number[] | null;
  author: string;
  category?: string;
};
export type Payment = { from: string; to: string; amount: number };
export type Trip = {
  id: string;
  name: string;
  place: string;
  start: string;
  end: string;
  owner: string;
  budget?: number;
  cover?: string;
  members: Member[];
  events: Activity[];
  expenses: Expense[];
  payments: Payment[];
  version: number;
};
export function day(offset = 0, base = new Date()) {
  return new Date(+base + offset * 86400000 + 7 * 3600000)
    .toISOString()
    .slice(0, 10);
}
// Integer VND is exact across JS and PostgreSQL only inside this bound.
export function validMoneyExposure(t: Pick<Trip, "expenses" | "payments">) {
  let sum = BigInt(0);
  for (const item of [...t.expenses, ...t.payments]) {
    if (!Number.isSafeInteger(item.amount) || item.amount < 1) return false;
    sum += BigInt(item.amount);
    if (sum > BigInt(Number.MAX_SAFE_INTEGER)) return false;
  }
  return t.expenses.every((e) =>
    validCustomShares(e.shares, e.amount, e.people),
  );
}
export type MemberFinance = {
  id: string;
  paid: bigint;
  share: bigint;
  sent: bigint;
  received: bigint;
  net: bigint;
};
export function memberFinances(t: Trip): MemberFinance[] {
  const zero = (id: string): MemberFinance => ({
    id,
    paid: BigInt(0),
    share: BigInt(0),
    sent: BigInt(0),
    received: BigInt(0),
    net: BigInt(0),
  });
  const byMember = new Map(t.members.map((m) => [m.id, zero(m.id)]));
  const member = (id: string) => {
    let entry = byMember.get(id);
    if (!entry) {
      entry = zero(id);
      byMember.set(id, entry);
    }
    return entry;
  };
  for (const e of t.expenses) {
    if (!e.people.length) continue; // Historical invalid input cannot affect a valid trip.
    member(e.payer).paid += BigInt(e.amount);
    const shares = expenseShares(e);
    e.people.forEach((id, i) => {
      member(id).share += BigInt(shares[i]);
    });
  }
  for (const p of t.payments) {
    member(p.from).sent += BigInt(p.amount);
    member(p.to).received += BigInt(p.amount);
  }
  for (const m of byMember.values())
    m.net = m.paid - m.share + m.sent - m.received;
  return [...byMember.values()];
}

/** Greedy settlement. Match exact opposing balances before largest residuals.
 * Ties follow stored member order. Compare with original source-order plan
 * so the optimized plan never increases the number of suggested transfers. */
function settlementPlan(finances: MemberFinance[], prioritize: boolean) {
  const net = finances.map((f) => f.net),
    debts: Payment[] = [];
  const limit = BigInt(Number.MAX_SAFE_INTEGER);
  while (true) {
    const left = net.findIndex((n) => n < BigInt(0)),
      right = net.findIndex((n) => n > BigInt(0));
    if (left < 0 || right < 0) break;
    let i = left,
      j = right;
    if (prioritize) {
      // Index positive balances once per step; preserve first member on ties.
      // This avoids nested scans of all debtor/creditor pairs (O(n²) overall).
      const credit = new Map<bigint, number>();
      net.forEach((n, k) => {
        if (n > BigInt(0) && !credit.has(n)) credit.set(n, k);
      });
      let exact = false;
      for (let d = 0; d < net.length && !exact; d++) {
        if (net[d] >= BigInt(0)) continue;
        const match = credit.get(-net[d]);
        if (match !== undefined) {
          i = d;
          j = match;
          exact = true;
        }
      }
      if (!exact) {
        for (let k = 0; k < net.length; k++) {
          if (net[k] < net[i]) i = k;
          if (net[k] > net[j]) j = k;
        }
      }
    }
    const amount = -net[i] < net[j] ? -net[i] : net[j];
    // Legacy totals above safe integer range are displayed in safe chunks.
    for (let remaining = amount; remaining > BigInt(0);) {
      const chunk = remaining > limit ? limit : remaining;
      debts.push({
        from: finances[i].id,
        to: finances[j].id,
        amount: Number(chunk),
      });
      remaining -= chunk;
    }
    net[i] += amount;
    net[j] -= amount;
  }
  return debts;
}
export function balances(t: Trip, finances = memberFinances(t)) {
  const original = settlementPlan(finances, false),
    optimized = settlementPlan(finances, true);
  // Stable legacy behavior on ties (and same deterministic plan in SQL).
  return optimized.length < original.length ? optimized : original;
}
export function samples(): Trip[] {
  const members = ["Lan", "Minh", "Vy", "An"].map((name) => ({
    id: name,
    name,
  }));
  const first: Trip = {
    id: "dalat",
    name: "Đà Lạt cùng hội bạn",
    place: "Đà Lạt",
    start: day(-1),
    end: day(1),
    owner: "Lan",
    members,
    version: 0,
    payments: [],
    events: [
      ["07:30", "Ăn sáng", "Bánh mì xíu mại Hoàng Diệu"],
      ["09:00", "Dạo quanh hồ", "Hồ Xuân Hương"],
      ["12:00", "Ăn trưa", "Khu Hòa Bình"],
      ["17:00", "Ngắm hoàng hôn", "Đồi Đa Phú"],
      ["", "Cà phê", "Túi Mơ To"],
    ].map(([time, name, place], i) => ({
      id: String(i),
      time,
      name,
      place,
      date: day(),
      note: "",
    })),
    expenses: [
      {
        id: "a",
        author: "Lan",
        category: "Ăn uống",
        name: "Bữa trưa",
        date: day(),
        amount: 600000,
        payer: "Lan",
        people: ["Lan", "Minh", "Vy"],
      },
      {
        id: "b",
        author: "Lan",
        category: "Di chuyển",
        name: "Taxi",
        date: day(),
        amount: 400000,
        payer: "Lan",
        people: members.map((m) => m.id),
      },
    ],
  };
  const solo = {
    ...first,
    members: members.slice(0, 1),
    events: [],
    expenses: [],
  };
  return [
    first,
    {
      ...solo,
      id: "sea",
      name: "Cuối tuần bên biển",
      place: "Vũng Tàu",
      start: day(12),
      end: day(13),
    },
    {
      ...solo,
      id: "town",
      name: "Phố cổ Hội An",
      place: "Hội An",
      start: day(-25),
      end: day(-23),
    },
  ];
}
