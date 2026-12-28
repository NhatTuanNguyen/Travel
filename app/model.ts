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
  return true;
}
export function balances(t: Trip) {
  // Map preserves member source order even for historical numeric string IDs.
  // BigInt guards against intermediate arithmetic overflow on legacy data.
  const net = new Map(t.members.map((m) => [m.id, BigInt(0)]));
  const add = (id: string, value: bigint) =>
    net.set(id, (net.get(id) ?? BigInt(0)) + value);
  for (const e of t.expenses) {
    const amount = BigInt(e.amount),
      count = BigInt(e.people.length);
    if (count === BigInt(0)) continue;
    add(e.payer, amount);
    const share = amount / count,
      remainder = amount % count;
    e.people.forEach((id, i) =>
      add(id, -(share + (BigInt(i) < remainder ? BigInt(1) : BigInt(0)))),
    );
  }
  for (const p of t.payments) {
    add(p.from, BigInt(p.amount));
    add(p.to, -BigInt(p.amount));
  }
  const debts: Payment[] = [];
  const limit = BigInt(Number.MAX_SAFE_INTEGER);
  const debtors = [...net]
    .filter(([, amount]) => amount < BigInt(0))
    .map(([id, amount]) => ({ id, remaining: -amount }));
  const creditors = [...net]
    .filter(([, amount]) => amount > BigInt(0))
    .map(([id, amount]) => ({ id, remaining: amount }));
  // Greedy allocation matches member order in SQL, but walks each nonzero
  // debtor/creditor once rather than scanning N² member pairs.
  let i = 0,
    j = 0;
  while (i < debtors.length && j < creditors.length) {
    const debtor = debtors[i],
      creditor = creditors[j];
    const amount =
      debtor.remaining < creditor.remaining
        ? debtor.remaining
        : creditor.remaining;
    let remaining = amount;
    // Legacy totals above the new guard can be displayed in safe chunks.
    while (remaining > BigInt(0)) {
      const chunk = remaining > limit ? limit : remaining;
      debts.push({ from: debtor.id, to: creditor.id, amount: Number(chunk) });
      remaining -= chunk;
    }
    debtor.remaining -= amount;
    creditor.remaining -= amount;
    if (debtor.remaining === BigInt(0)) i++;
    if (creditor.remaining === BigInt(0)) j++;
  }
  return debts;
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
