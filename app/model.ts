export type Member = { id: string; name: string; removed?: boolean };
export type Activity = {
  id: string;
  name: string;
  date: string;
  time: string;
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
export function balances(t: Trip) {
  const net: Record<string, number> = Object.fromEntries(
    t.members.map((m) => [m.id, 0]),
  );
  for (const e of t.expenses) {
    net[e.payer] += e.amount;
    e.people.forEach(
      (id, i) =>
        (net[id] -=
          Math.floor(e.amount / e.people.length) +
          Number(i < e.amount % e.people.length)),
    );
  }
  for (const p of t.payments) {
    net[p.from] += p.amount;
    net[p.to] -= p.amount;
  }
  const debts: Payment[] = [];
  for (const from of Object.keys(net)) {
    for (const to of Object.keys(net)) {
      if (net[from] >= 0 || net[to] <= 0) continue;
      const amount = Math.min(-net[from], net[to]);
      debts.push({ from, to, amount });
      net[from] += amount;
      net[to] -= amount;
    }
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
