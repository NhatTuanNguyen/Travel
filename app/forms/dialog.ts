export const titles = {
  create: "Tạo chuyến đi",
  settings: "Cài đặt chuyến",
  invite: "Mời bạn",
  addActivity: "Thêm hoạt động",
  editActivity: "Sửa hoạt động",
  addExpense: "Thêm khoản chi",
  editExpense: "Sửa khoản chi",
};
export type DialogKind = keyof typeof titles;
export type DialogState = { kind: DialogKind; item?: string };
export type Open = (kind: DialogKind, item?: string) => void;
