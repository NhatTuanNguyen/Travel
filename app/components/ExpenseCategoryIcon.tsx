import type { ReactNode } from "react";
import {
  BedDouble,
  Car,
  Ellipsis,
  ListFilter,
  Ticket,
  Utensils,
} from "lucide-react";
import { expenseCategoryGroup, type ExpenseCategory } from "../lib/spending";
import styles from "./ExpenseCategoryIcon.module.css";

const visuals = {
  "Ăn uống": {
    Icon: Utensils,
    chart: "#129589",
    ink: "#08665D",
    background: "#E1F5F0",
  },
  "Di chuyển": {
    Icon: Car,
    chart: "#FF845F",
    ink: "#A13F23",
    background: "#FFF0E8",
  },
  "Lưu trú": {
    Icon: BedDouble,
    chart: "#6578BF",
    ink: "#415394",
    background: "#EAEDFA",
  },
  "Vui chơi": {
    Icon: Ticket,
    chart: "#EFBC58",
    ink: "#875600",
    background: "#FFF4D8",
  },
  Khác: {
    Icon: Ellipsis,
    chart: "#A4B6B3",
    ink: "#485C59",
    background: "#EDF2F1",
  },
} satisfies Record<
  ExpenseCategory,
  {
    Icon: typeof Utensils;
    chart: string;
    ink: string;
    background: string;
  }
>;

const allVisual = {
  Icon: ListFilter,
  chart: "#A4B6B3",
  ink: "#485C59",
  background: "#EDF2F1",
};

export function expenseCategoryColor(category: ExpenseCategory) {
  return visuals[category].chart;
}

// Historical categories keep their original labels and saved values, and
// use the same "Khác" grouping/icon as the spending breakdown.
export function ExpenseCategoryIcon({
  category,
  all = false,
  size = "entry",
  className = "",
}: {
  category?: string;
  all?: boolean;
  size?: "entry" | "legend" | "select";
  className?: string;
}) {
  const group = expenseCategoryGroup(category);
  const { Icon, chart, ink, background } = all ? allVisual : visuals[group];

  return (
    <span
      aria-hidden="true"
      data-expense-category-icon={all ? "all" : group}
      className={[styles.badge, styles[size], className]
        .filter(Boolean)
        .join(" ")}
      style={{ color: ink, backgroundColor: background, borderColor: chart }}
    >
      <Icon aria-hidden="true" focusable="false" />
    </span>
  );
}

// Keep a native select for keyboard accessibility, form submission and the
// mobile OS picker; SVG icons in <option> aren't reliably supported.
export function ExpenseCategorySelect({
  value,
  name,
  onChange,
  all = false,
  children,
}: {
  value: string;
  name?: string;
  onChange: (value: string) => void;
  all?: boolean;
  children: ReactNode;
}) {
  return (
    <span className={styles.selectWrap}>
      <ExpenseCategoryIcon size="select" category={value} all={all} />
      <select
        name={name}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      >
        {children}
      </select>
    </span>
  );
}
