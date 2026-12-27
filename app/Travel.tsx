"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useEffect, FormEvent } from "react";
import { Plus, X, Settings, Navigation } from "lucide-react";
import { createClient } from "@supabase/supabase-js";
import { day, balances, samples, Trip, Expense, Activity } from "./model";
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const db = url && key ? createClient(url, key) : null;
import {
  Dashboard,
  Sidebar,
  labels,
  cover,
  Face,
  Spending,
  categories,
  CoverChoice,
  statusOf,
  Weather,
} from "./Dashboard";
import { QRCodeSVG } from "qrcode.react";
const tabs = ["today", "itinerary", "expenses", "members"];
const money = (n: number) => n.toLocaleString("vi-VN") + " ₫";
const date = (s: string) => s.split("-").reverse().join("/");
const active = (t: Trip) => t.members.filter((m) => !m.removed);
const storage = "vivu-1";
async function api(op: string, payload: unknown = {}) {
  const session = (await db!.auth.getSession()).data.session;
  const res = await fetch("/api/travel", {
    method: "POST",
    headers: {
      Authorization: "Bearer " + session?.access_token,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ op, payload }),
  });
  const result = await res.json();
  if (!res.ok) throw Error(result.error);
  return result.data;
}
function readDemo(): Trip[] {
  return JSON.parse(localStorage.getItem(storage) ?? "null") ?? samples();
}
export default function Travel({ path }: { path: string[] }) {
  const router = useRouter();
  const [trips, setTrips] = useState<Trip[]>([]);
  const [user, setUser] = useState("");
  const [who, setWho] = useState("Lan");
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");
  const [email, setEmail] = useState("");
  const [preview, setPreview] = useState<{ name: string; host: string }>();
  const [modal, setModal] = useState("");
  const [item, setItem] = useState("");
  const [selected, pick] = useState("");
  const [busy, setBusy] = useState(false);
  const [link, setLink] = useState("");
  const [amount, setAmount] = useState(0);
  const [count, setCount] = useState(0);
  const [now, setNow] = useState(new Date());
  const [root, id, tab] = path;
  useEffect(() => {
    async function init() {
      if (!db) {
        setUser("Lan");
        setTrips(readDemo());
        return;
      }
      const u = (await db.auth.getSession()).data.session?.user;
      if (!u) return;
      setUser(u.id);
      setWho(u.email?.split("@")[0] || "Bạn");
      setTrips(await api("list"));
      if (root === "invite") setPreview(await api("preview", { token: id }));
    }
    init()
      .catch((e) => setError(e.message))
      .finally(() => setReady(true));
    const timer = setInterval(() => setNow(new Date()), 30000);
    return () => clearInterval(timer);
  }, [id, root]);
  const t = trips.find((x) => x.id === id);
  const owner = t?.owner === user;
  const today = day(0, now);
  const current =
    selected ||
    (t && today >= t.start && today <= t.end ? today : t?.start) ||
    today;
  const dateShown = tab === "today" ? today : current;
  const events =
    t?.events
      .filter((e) => e.date === dateShown)
      .sort((a, b) => (a.time || "99").localeCompare(b.time || "99")) || [];
  const next = events.find(
    (e) => e.time >= new Date(+now + 25200000).toISOString().slice(11, 16),
  );
  const act = t?.events.find((e) => e.id === item);
  const cost = t?.expenses.find((e) => e.id === item);
  const person = (uid: string) => t?.members.find((m) => m.id === uid)?.name;
  function open(title: string, edit = "") {
    setError("");
    setModal(title);
    setItem(edit);
    const expense = t?.expenses.find((e) => e.id === edit);
    setAmount(expense?.amount || 0);
    setCount(expense?.people.length || (t ? active(t).length : 0));
  }
  async function run(work: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await work();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Thử lại sau");
    } finally {
      setBusy(false);
    }
  }
  async function save(data: Trip, create = false) {
    if (data.end < data.start || data.end > day(365, new Date(data.start)))
      throw Error("Chọn khoảng thời gian từ 1 đến 366 ngày.");
    if (data.events.some((e) => e.date < data.start || e.date > data.end))
      throw Error("Có hoạt động ngoài thời gian chuyến đi.");
    if (db) await api(create ? "create" : "save", data);
    const updated = { ...data, version: data.version + Number(!create) };
    const list = db ? trips : readDemo();
    if (
      !db &&
      !create &&
      list.find((x) => x.id === id)?.version !== data.version
    )
      throw Error("Hãy tải lại trang để xem thay đổi.");
    const result = create
      ? [...list, updated]
      : list.map((x) => (x.id === data.id ? updated : x));
    if (!db) localStorage.setItem(storage, JSON.stringify(result));
    setTrips(result);
    setModal("");
    if (create) router.push("/trips/" + data.id + "/itinerary");
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const f = new FormData(event.currentTarget);
    const get = (k: string) => String(f.get(k) || "").trim();
    void run(async () => {
      const name = get("name"),
        place = get("place"),
        start = get("start"),
        end = get("end");
      if (!name) throw Error("Vui lòng nhập tên.");
      const options = { cover: get("cover"), budget: Number(get("budget")) };
      if (modal === "Tạo chuyến đi")
        return save(
          {
            id: crypto.randomUUID(),
            name,
            place,
            start,
            end,
            ...options,
            owner: user,
            members: [{ id: user, name: who }],
            events: [],
            expenses: [],
            payments: [],
            version: 0,
          },
          true,
        );
      if (!t) return;
      if (modal === "Cài đặt chuyến") {
        await save({ ...t, ...options, name, place, start, end });
        pick("");
        return;
      }
      const entry = {
        id: item || crypto.randomUUID(),
        name,
        date: get("date"),
      };
      if (modal.includes("hoạt động")) {
        const value: Activity = {
          ...entry,
          time: get("time"),
          place,
          note: get("note"),
        };
        await save({
          ...t,
          events: [...t.events.filter((e) => e.id !== item), value],
        });
        pick(value.date);
      } else {
        const people = f.getAll("people").map(String);
        if (!people.length || !Number.isSafeInteger(amount) || amount < 1)
          throw Error("Kiểm tra số tiền và người chia.");
        const value: Expense = {
          ...entry,
          amount,
          payer: get("payer"),
          people,
          category: get("category"),
          author: cost?.author || user,
        };
        await save({
          ...t,
          expenses: [...t.expenses.filter((e) => e.id !== item), value],
        });
      }
    });
  }
  const warning = error && <p role="alert">{error}</p>;
  if (!ready) return <main>Đang tải chuyến đi…</main>;
  if (!user)
    return (
      <main className="auth">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            void run(async () => {
              if (!email) {
                const address = String(f.get("email"));
                const { error } = await db!.auth.signInWithOtp({
                  email: address,
                });
                if (error) throw Error(error.message);
                setEmail(address);
              } else {
                const { error } = await db!.auth.verifyOtp({
                  email,
                  token: String(f.get("code")),
                  type: "email",
                });
                if (error) throw Error(error.message);
                location.reload();
              }
            });
          }}
        >
          <h1>ViVu</h1>
          {email ? (
            <label>
              Mã gửi đến {email}
              <input key="code" name="code" required />
            </label>
          ) : (
            <label>
              Email
              <input key="email" name="email" type="email" required />
            </label>
          )}
          {warning}
          <button disabled={busy}>
            {email ? "Đăng nhập" : "Gửi mã đăng nhập"}
          </button>
          {email && (
            <button
              type="button"
              className="light"
              onClick={() => setEmail("")}
            >
              Đổi email
            </button>
          )}
        </form>
      </main>
    );
  const status = (x: Trip) => statusOf(x, today);
  const ordered = [...trips].sort(
    (a, b) =>
      status(a) - status(b) ||
      (status(a) === 2
        ? b.end.localeCompare(a.end)
        : a.start.localeCompare(b.start)),
  );
  const focus = t || ordered[0];
  const addCost = (
    <button onClick={() => open("Thêm khoản chi")}>
      <Plus />
      Ghi khoản chi
    </button>
  );
  const addActivity = (
    <button onClick={() => open("Thêm hoạt động")}>
      <Plus />
      Thêm hoạt động
    </button>
  );
  const direction = (e: Activity) =>
    e.place && (
      <a
        className="button"
        target="_blank"
        rel="noreferrer"
        href={
          /^https:\/\//i.test(e.place)
            ? e.place
            : "https://www.google.com/maps/search/?api=1&query=" +
              encodeURIComponent(e.place + ", " + t?.place)
        }
      >
        <Navigation />
        Chỉ đường
      </a>
    );
  return (
    <>
      <div className="shell">
        <Sidebar
          trips={ordered}
          trip={focus}
          who={who}
          tab={tab}
          logout={
            db
              ? async () => {
                  await db.auth.signOut();
                  location.reload();
                }
              : undefined
          }
        />
        <main>
          {" "}
          {!modal && warning}
          {root === "invite" ? (
            <section>
              <h1>{preview?.name || "Lời mời"}</h1>
              {preview && (
                <>
                  <p>{preview.host} mời bạn cùng tham gia</p>
                  <button
                    onClick={() =>
                      run(async () => {
                        router.push(
                          "/trips/" +
                            (await api("join", { token: id, name: who })) +
                            "/itinerary",
                        );
                      })
                    }
                  >
                    Tham gia
                  </button>
                </>
              )}
              {!db && "Cần kết nối Supabase để tham gia."}
            </section>
          ) : !id ? (
            <Dashboard
              user={user}
              today={today}
              trips={ordered}
              who={who}
              create={() => open("Tạo chuyến đi")}
            />
          ) : !t ? (
            <Link href="/trips">Quay lại danh sách chuyến đi</Link>
          ) : (
            <div className="workspace">
              <article>
                <div className="bar">
                  <div>
                    <p>
                      {t.name} · {date(t.start)} – {date(t.end)}
                    </p>
                    <h1>{labels[tabs.indexOf(tab)]}</h1>
                  </div>
                  {tab === "itinerary"
                    ? addActivity
                    : tab === "members"
                      ? owner && (
                          <button onClick={() => open("Mời bạn")}>
                            <Plus />
                            Mời bạn
                          </button>
                        )
                      : addCost}
                </div>
                {tab === "itinerary" && (
                  <div className="days">
                    {Array.from(
                      {
                        length:
                          1 +
                          (Date.parse(t.end) - Date.parse(t.start)) / 86400000,
                      },
                      (_, i) => {
                        const d = day(i, new Date(t.start));
                        return (
                          <button
                            key={d}
                            className={d === current ? "" : "light"}
                            onClick={() => pick(d)}
                            onDragOver={(e) => e.preventDefault()}
                            onDrop={(event) => {
                              event.preventDefault();
                              const moved =
                                event.dataTransfer.getData("text/plain");
                              if (
                                !events.some((x) => x.id === moved) ||
                                d === current
                              )
                                return;
                              run(async () => {
                                await save({
                                  ...t,
                                  events: t.events.map((x) =>
                                    x.id === moved ? { ...x, date: d } : x,
                                  ),
                                });
                                pick(d);
                              });
                            }}
                          >
                            Ngày {i + 1} · {date(d).slice(0, 5)}
                          </button>
                        );
                      },
                    )}
                  </div>
                )}
                {(tab === "today" || tab === "itinerary") && (
                  <>
                    {tab === "today" && (
                      <>
                        <div className="bar">
                          <p>{date(today)}</p>
                          <Weather key={t.place} place={t.place} />
                        </div>
                        {next ? (
                          <section
                            className="highlight"
                            style={{ backgroundImage: cover(t) }}
                          >
                            <b>Tiếp theo · {next.time}</b>
                            <h2>{next.name}</h2>
                            <p>
                              {next.place} {next.note}
                            </p>
                            {direction(next)}
                          </section>
                        ) : (
                          <p>
                            {status(t) === 1
                              ? "Chuyến đi chưa bắt đầu"
                              : status(t) === 2
                                ? "Chuyến đi đã kết thúc"
                                : "Đã hết lịch có giờ hôm nay"}
                          </p>
                        )}
                        {status(t) === 0 && addActivity}
                      </>
                    )}
                    <div className="plan">
                      <div className="timeline">
                        {!events.length && <p>Chưa có hoạt động trong ngày.</p>}
                        {events.map((e) => (
                          <section
                            key={e.id}
                            draggable={tab === "itinerary"}
                            onDragStart={(event) =>
                              event.dataTransfer.setData("text/plain", e.id)
                            }
                          >
                            <div className="bar">
                              <strong>
                                {e.time || "Chưa chốt giờ"} · {e.name}
                              </strong>
                              <button
                                className="light"
                                onClick={() => open("Sửa hoạt động", e.id)}
                              >
                                Sửa
                              </button>
                            </div>
                            <p>{e.place}</p>
                            {e.note && <p>{e.note}</p>}
                            {direction(e)}
                          </section>
                        ))}
                      </div>
                      <div className="map">
                        <h3>{t.place}</h3>
                        <iframe
                          title="Bản đồ điểm đến"
                          loading="lazy"
                          src={
                            "https://maps.google.com/maps?output=embed&q=" +
                            encodeURIComponent(t.place)
                          }
                        />
                      </div>
                    </div>
                  </>
                )}
                {tab === "expenses" && (
                  <>
                    <Spending trip={t} />{" "}
                    {t.members.length > 1 && (
                      <>
                        <h2>Cần thanh toán</h2>
                        {!balances(t).length && <p>Đã cân bằng chi phí.</p>}
                        {balances(t).map((p) => (
                          <section className="bar" key={p.from + p.to}>
                            {person(p.from)} → {person(p.to)} ·{" "}
                            {money(p.amount)}
                            <button
                              className="light"
                              onClick={() =>
                                confirm(
                                  "Xác nhận đã chuyển " + money(p.amount) + "?",
                                ) &&
                                run(() =>
                                  save({ ...t, payments: [...t.payments, p] }),
                                )
                              }
                            >
                              Đã chuyển
                            </button>
                          </section>
                        ))}
                      </>
                    )}
                    <h2>Lịch sử chi tiêu</h2>
                    {[...t.expenses]
                      .sort((a, b) => b.date.localeCompare(a.date))
                      .map((e) => (
                        <section key={e.id}>
                          <div className="bar">
                            <strong>
                              {e.name} · {money(e.amount)}
                            </strong>
                            {(owner || user === e.author) && (
                              <button
                                className="light"
                                onClick={() => open("Sửa khoản chi", e.id)}
                              >
                                Sửa
                              </button>
                            )}
                          </div>
                          <p>
                            {e.category || "Khác"} · {date(e.date)} ·{" "}
                            {person(e.payer)} trả ·{" "}
                            {e.people.map(person).join(", ")}
                          </p>
                        </section>
                      ))}
                  </>
                )}
                {tab === "members" && (
                  <>
                    {active(t).map((m) => (
                      <section key={m.id} className="bar member">
                        <Face member={m} />
                        <b>
                          {m.name}
                          {m.id === user ? " (bạn)" : ""}
                        </b>
                        {m.id === t.owner ? "Chủ chuyến" : "Thành viên"}
                        {owner && m.id !== user && (
                          <button
                            className="light"
                            onClick={() =>
                              confirm(
                                "Gỡ " + m.name + " và thu hồi link mời?",
                              ) &&
                              run(async () => {
                                if (db) {
                                  await api("remove", { id, member: m.id });
                                  location.reload();
                                } else
                                  await save({
                                    ...t,
                                    members: t.members.map((x) =>
                                      x.id === m.id
                                        ? { ...x, removed: true }
                                        : x,
                                    ),
                                  });
                              })
                            }
                          >
                            Gỡ
                          </button>
                        )}
                      </section>
                    ))}
                    {owner && (
                      <button
                        className="light"
                        onClick={() => open("Cài đặt chuyến")}
                      >
                        <Settings />
                        Cài đặt chuyến
                      </button>
                    )}
                  </>
                )}
              </article>
            </div>
          )}
        </main>
      </div>
      {modal && (
        <div
          className="overlay"
          onKeyDown={(e) => {
            if (e.key === "Escape") setModal("");
          }}
        >
          <form role="dialog" aria-label={modal} onSubmit={submit}>
            <div className="bar">
              <h3>{modal}</h3>
              <button
                type="button"
                className="light"
                aria-label="Đóng"
                onClick={() => setModal("")}
              >
                <X />
              </button>
            </div>
            {modal === "Mời bạn" ? (
              db ? (
                <>
                  <p>
                    Link có hiệu lực 7 ngày. Tạo link mới sẽ thu hồi link trước.
                  </p>
                  <button
                    type="button"
                    onClick={() =>
                      run(async () =>
                        setLink(
                          location.origin +
                            "/invite/" +
                            (await api("invite", { id })),
                        ),
                      )
                    }
                  >
                    Tạo link mời
                  </button>
                  {link && (
                    <>
                      <QRCodeSVG value={link} size={164} />
                      <input readOnly value={link} />
                      <button
                        type="button"
                        onClick={() => navigator.clipboard.writeText(link)}
                      >
                        Sao chép link
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    className="light"
                    onClick={() =>
                      run(async () => {
                        await api("revoke", { id });
                        setLink("");
                        setModal("");
                      })
                    }
                  >
                    Thu hồi link
                  </button>
                </>
              ) : (
                <p>
                  Chế độ dùng thử lưu trên máy. Kết nối Supabase để mời bạn qua
                  link.
                </p>
              )
            ) : (
              <>
                <label>
                  Tên{" "}
                  {modal.includes("chi")
                    ? "khoản chi"
                    : modal.includes("hoạt")
                      ? "hoạt động"
                      : "chuyến đi"}
                  <input
                    name="name"
                    required
                    maxLength={90}
                    defaultValue={
                      act?.name ||
                      cost?.name ||
                      (modal === "Cài đặt chuyến" ? t?.name : "")
                    }
                  />
                </label>
                {modal.includes("chuyến") ? (
                  <>
                    <label>
                      Điểm đến
                      <input name="place" required defaultValue={t?.place} />
                    </label>
                    <CoverChoice trip={t} />
                    <label>
                      Ngân sách (₫)
                      <input
                        name="budget"
                        type="number"
                        min="0"
                        defaultValue={t?.budget || ""}
                      />
                    </label>
                    <label>
                      Ngày đi
                      <input
                        name="start"
                        type="date"
                        required
                        defaultValue={t?.start || today}
                      />
                    </label>
                    <label>
                      Ngày về
                      <input
                        name="end"
                        type="date"
                        required
                        defaultValue={t?.end || today}
                      />
                    </label>
                  </>
                ) : (
                  <>
                    <label>
                      Ngày
                      <input
                        name="date"
                        type="date"
                        required
                        min={modal.includes("hoạt") ? t?.start : undefined}
                        max={modal.includes("hoạt") ? t?.end : undefined}
                        defaultValue={
                          act?.date ||
                          cost?.date ||
                          (modal.includes("hoạt") ? current : today)
                        }
                      />
                    </label>
                    {modal.includes("hoạt") ? (
                      <>
                        <label>
                          Giờ
                          <input
                            type="time"
                            name="time"
                            defaultValue={act?.time}
                          />
                        </label>
                        <label>
                          Địa điểm hoặc link bản đồ
                          <input name="place" defaultValue={act?.place} />
                        </label>
                        <label>
                          Ghi chú
                          <textarea name="note" defaultValue={act?.note} />
                        </label>
                      </>
                    ) : (
                      t && (
                        <>
                          <label>
                            Danh mục
                            <select
                              name="category"
                              defaultValue={cost?.category || "Khác"}
                            >
                              {categories.map((c) => (
                                <option key={c}>{c}</option>
                              ))}
                            </select>
                          </label>
                          <label>
                            Số tiền (₫)
                            <input
                              type="number"
                              required
                              min="1"
                              max="999999999999"
                              defaultValue={cost?.amount}
                              onChange={(e) =>
                                setAmount(Number(e.target.value))
                              }
                            />
                          </label>
                          <label>
                            Người trả
                            <select
                              name="payer"
                              defaultValue={cost?.payer || user}
                            >
                              {t.members
                                .filter(
                                  (m) => !m.removed || m.id === cost?.payer,
                                )
                                .map((m) => (
                                  <option key={m.id} value={m.id}>
                                    {m.name}
                                  </option>
                                ))}
                            </select>
                          </label>
                          <b>Chia đều cho</b>
                          {t.members
                            .filter(
                              (m) => !m.removed || cost?.people.includes(m.id),
                            )
                            .map((m) => (
                              <label className="check" key={m.id}>
                                <input
                                  type="checkbox"
                                  name="people"
                                  value={m.id}
                                  defaultChecked={
                                    !cost || cost.people.includes(m.id)
                                  }
                                  onChange={(e) =>
                                    setCount(
                                      count + (e.target.checked ? 1 : -1),
                                    )
                                  }
                                />
                                {m.name}
                              </label>
                            ))}
                          {count > 0 && (
                            <span>
                              {money(Math.floor(amount / count))} mỗi người
                              {amount % count > 0
                                ? " · " +
                                  (amount % count) +
                                  " người đầu thêm 1 ₫"
                                : ""}
                            </span>
                          )}
                        </>
                      )
                    )}
                  </>
                )}
                <button disabled={busy}>Lưu</button>
                {item && (
                  <button
                    type="button"
                    className="light"
                    onClick={() =>
                      t &&
                      confirm("Xóa " + (act?.name || cost?.name) + "?") &&
                      run(() =>
                        save({
                          ...t,
                          events: t.events.filter((e) => e.id !== item),
                          expenses: t.expenses.filter((e) => e.id !== item),
                        }),
                      )
                    }
                  >
                    Xóa
                  </button>
                )}
              </>
            )}
            {warning}
          </form>
        </div>
      )}
    </>
  );
}
