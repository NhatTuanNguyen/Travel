import { Camera, Image as ImageIcon, ListChecks } from "lucide-react";
import { packingCategories, packingSuggestions } from "../lib/packing/model";

// Neither screen contacts private album or packing endpoints, because the
// template is not a real trip and has no personal storage or checklist.
export function DemoAlbum() {
  return (
    <section className="album-panel">
      <div className="album-intro">
        <p>
          Album riêng của chuyến đi. Chỉ thành viên đang tham gia mới xem được
          ảnh.
        </p>
      </div>
      <div className="album-empty">
        <ImageIcon size={40} />
        <h2>Album chuyến đi mẫu</h2>
        <p>Mẫu này không chứa ảnh cá nhân.</p>
        <p>
          <Camera size={16} aria-hidden="true" /> Sao chép chuyến đi để thử Pose
          Overlay và lưu ảnh vào album riêng.
        </p>
      </div>
    </section>
  );
}

export function DemoPacking({ place }: { place: string }) {
  const suggestions = packingSuggestions(place);
  return (
    <section className="packing-panel">
      <div className="packing-heading">
        <div>
          <h2>
            <ListChecks /> Checklist hành lý
          </h2>
          <p>
            Danh sách gợi ý theo điểm đến. Sao chép chuyến đi để tự đánh dấu và
            lưu hành lý.
          </p>
        </div>
      </div>
      <div className="packing-progress">
        <strong>0/{suggestions.length} mục đã chuẩn bị (minh họa)</strong>
        <progress
          value={0}
          max={suggestions.length}
          aria-label="Tiến độ chuẩn bị hành lý"
        />
      </div>
      {Object.entries(packingCategories).map(([key, label]) => {
        const items = suggestions.filter((item) => item.category === key);
        return (
          items.length > 0 && (
            <div className="packing-group" key={key}>
              <h3>{label}</h3>
              {items.map((item) => (
                <div className="packing-item" key={item.label}>
                  <label className="check">
                    <input type="checkbox" disabled />
                    {item.label}
                  </label>
                </div>
              ))}
            </div>
          )
        );
      })}
    </section>
  );
}
