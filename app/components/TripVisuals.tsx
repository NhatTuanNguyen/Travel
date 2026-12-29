import type { Trip, Member } from "../model";
export const destinations = [
  "Đà Lạt",
  "Vũng Tàu",
  "Hội An",
  "Hạ Long",
  "Núi",
  "Biển",
];
const images = ["dalat", "beach", "hoian", "halong", "lake", "ocean"];
export function cover(t: Trip) {
  const index = destinations.findIndex((name) =>
    t.place.toLowerCase().includes(name.toLowerCase()),
  );
  const image = t.cover || images[index] || "clouds";
  return (
    "url(/" +
    (images.includes(image) || image === "clouds" ? image : "clouds") +
    ".webp)"
  );
}
export function CoverChoice({ trip }: { trip?: Trip }) {
  return (
    <label>
      Ảnh bìa
      <select defaultValue={trip?.cover} name="cover">
        <option value="">Tự chọn theo điểm đến</option>
        {images.map((name, i) => (
          <option key={name} value={name}>
            {destinations[i]}
          </option>
        ))}
      </select>
    </label>
  );
}
export function Face({ member }: { member: Member }) {
  const hue = (member.name.charCodeAt(0) * 37) % 360;
  return (
    <span
      className="face"
      title={member.name}
      style={{ background: "hsl(" + hue + " 75% 84%)" }}
    >
      {member.name[0]?.toUpperCase()}
    </span>
  );
}
export function People({ t }: { t: Trip }) {
  const members = t.members.filter((m) => !m.removed);
  return (
    <div className="people">
      {members.slice(0, 4).map((m) => (
        <Face key={m.id} member={m} />
      ))}
      <span>
        {members.length === 1 ? "Đi một mình" : members.length + " thành viên"}
      </span>
    </div>
  );
}
