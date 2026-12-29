import { useId, useState } from "react";
import { ExternalLink, MapPin, Map as MapIcon } from "lucide-react";
import type { Activity } from "../model";
import { foldVietnamese } from "../lib/search";
import { weatherLocation } from "../lib/weather";
import { activityMapTarget, mapEmbedUrl } from "../lib/activity-location.mjs";

export function MapPreview({
  place,
  events,
  preferredActivityId,
}: {
  place: string;
  events: Activity[];
  preferredActivityId?: string;
}) {
  const headingId = useId();
  // Open by default for every schedule day/tab; a user can still collapse it.
  const [shown, setShown] = useState(true);
  const [selection, setSelection] = useState<string | null>(null);
  const activities = events.flatMap((event) => {
    const target = activityMapTarget(event, place);
    return target
      ? [
          {
            id: "activity:" + event.id,
            label: [event.time, event.name].filter(Boolean).join(" · "),
            target,
          },
        ]
      : [];
  });
  const destination = activityMapTarget({ place });
  const options = [
    ...activities,
    ...(destination
      ? [
          {
            id: "destination",
            label: "Điểm đến của chuyến đi · " + place,
            target: destination,
          },
        ]
      : []),
  ];
  const selected =
    options.find((option) => option.id === selection) ||
    activities.find(
      (option) => option.id === "activity:" + preferredActivityId,
    ) ||
    options[0];

  // Text venues do not supply coordinates. Reuse a known destination-wide
  // map instead of sending private address text to an unsupported iframe.
  const area = weatherLocation(foldVietnamese(place));
  const frameUrl = selected?.target.query
    ? mapEmbedUrl(selected.target.query, area)
    : null;
  const precise = frameUrl
    ? new URL(frameUrl).searchParams.has("marker")
    : false;

  return (
    <div className="map" role="region" aria-labelledby={headingId}>
      <h3 id={headingId} className="map-heading">
        <MapIcon /> Bản đồ trong ngày
      </h3>
      {options.length ? (
        <>
          <p className="map-description">
            {activities.length
              ? `${activities.length} hoạt động có địa điểm. Chọn một điểm để xem trên bản đồ.`
              : "Chưa có hoạt động có địa điểm trong ngày. Bạn có thể xem khu vực điểm đến."}
          </p>
          <label>
            Địa điểm trên bản đồ
            <select
              value={selected.id}
              onChange={(event) => setSelection(event.target.value)}
            >
              {options.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
          {selected.target.query && (
            <p className="map-query">Điểm tìm kiếm: {selected.target.query}</p>
          )}
          <div className="map-actions">
            {frameUrl && (
              <button
                type="button"
                className="light"
                aria-expanded={shown}
                onClick={() => setShown((value) => !value)}
              >
                <MapPin /> {shown ? "Ẩn bản đồ" : "Hiển thị bản đồ"}
              </button>
            )}
            <a
              className="button"
              href={selected.target.href}
              target="_blank"
              rel="noopener noreferrer"
            >
              <ExternalLink /> Mở bản đồ
            </a>
          </div>
          {frameUrl ? (
            <>
              <small className="map-help">
                {precise
                  ? "Vị trí từ tọa độ đã nhập; không phải tuyến đường tự động."
                  : `Bản đồ khu vực ${area?.label ?? place}, chưa xác định chính xác địa điểm. Mở bản đồ để tìm địa điểm đã nhập.`}{" "}
                Nếu bản đồ không tải, chọn Mở bản đồ để xem bên ngoài.
              </small>
              {shown && (
                <>
                  <iframe
                    title="Bản đồ điểm đến"
                    loading="lazy"
                    referrerPolicy="no-referrer"
                    src={frameUrl}
                  />
                  <small className="map-help">
                    <a
                      href="https://www.openstreetmap.org/copyright"
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      © OpenStreetMap contributors
                    </a>
                  </small>
                </>
              )}
            </>
          ) : (
            <div className="map-placeholder">
              <MapPin />
              <p>
                {selected.target.query
                  ? "Chưa có tọa độ để xem bản đồ chính xác trong ViVu. Mở bản đồ để tìm địa điểm, hoặc nhập tọa độ (vĩ độ, kinh độ) vào hoạt động."
                  : "Link này chỉ hỗ trợ mở bản đồ bên ngoài. Thêm tọa độ để xem trước trong ViVu."}
              </p>
            </div>
          )}
        </>
      ) : (
        <div className="map-placeholder">
          <MapPin />
          <p>
            Thêm tên địa điểm, địa chỉ hoặc link bản đồ vào một hoạt động để xem
            vị trí tại đây.
          </p>
        </div>
      )}
    </div>
  );
}
