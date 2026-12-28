import { useState } from "react";
import { MapPin } from "lucide-react";
export function MapPreview({ place }: { place: string }) {
  const [shown, setShown] = useState(false);
  return (
    <div className="map">
      <h3>{place}</h3>
      {shown ? (
        <>
          <button className="light" onClick={() => setShown(false)}>
            Ẩn bản đồ
          </button>
          <iframe
            title="Bản đồ điểm đến"
            loading="lazy"
            referrerPolicy="no-referrer"
            src={
              "https://maps.google.com/maps?output=embed&q=" +
              encodeURIComponent(place)
            }
          />
        </>
      ) : (
        <div className="map-placeholder">
          <MapPin size={32} />
          <p>Mở bản đồ Google Maps khi cần xem địa điểm.</p>
          <button className="light" onClick={() => setShown(true)}>
            Hiển thị bản đồ
          </button>
        </div>
      )}
    </div>
  );
}
