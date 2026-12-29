import { ImagePlus } from "lucide-react";
import { posePhotos } from "../../lib/pose/pose-photos";
import styles from "./PosePhotoGallery.module.css";

export function PosePhotoGallery({ reference, select, upload }: {
  reference: string;
  select: (src: string) => void;
  upload: (file: File | undefined) => void;
}) {
  const selected = posePhotos.find((p) => p.src === reference);
  return (
    <div className={styles.gallery} role="group" aria-label="Mẫu ảnh chụp">
      <div className={styles.heading}>
        <strong>Mẫu ảnh phong cách Hàn</strong>
        <details className={styles.credits}>
          <summary>Nguồn ảnh</summary>
          <p>Ảnh chụp thật, gợi ý phong cách Hàn Quốc. Tất cả 8 ảnh mẫu dọc theo khung ảnh iPhone 3:4, giảm kích thước và nén WebP, không làm méo ảnh.</p>
          <ul>
            {posePhotos.map((p) => (
              <li key={p.id}>
                <a href={p.source} title={p.title} target="_blank" rel="noreferrer">{p.name}</a>
                {" · "}{p.author}{" · "}
                <a href={p.license.url} target="_blank" rel="noreferrer">{p.license.label}</a>
                {p.cropped && " · Đã cắt khung"}
              </li>
            ))}
          </ul>
        </details>
      </div>
      <div className={"pose-presets " + styles.strip} data-testid="pose-photo-gallery">
        <label className={"pose-preset pose-upload " + styles.tile + " " + styles.upload}>
          <ImagePlus />
          <span>Ảnh từ máy</span>
          <input type="file" accept="image/*" aria-label="Tải ảnh mẫu" onChange={(e) => {
            upload(e.target.files?.[0]);
            e.currentTarget.value = "";
          }} />
        </label>
        {posePhotos.map((p) => (
          <button
            type="button" key={p.id}
            className={"pose-preset " + styles.tile + (reference === p.src ? " active" : "")}
            aria-label={"Mẫu ảnh: " + p.name}
            aria-pressed={reference === p.src}
            onClick={() => select(p.src)}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={p.thumb} alt={p.alt} width={156} height={208} decoding="async" loading="lazy" />
            <span>{p.name}</span>
          </button>
        ))}
      </div>
      <p className={styles.selection} aria-live="polite">
        {selected ? <>Đang dùng: <strong>{selected.name}</strong> · {selected.author}</> : "Đang dùng ảnh của bạn"}
      </p>
    </div>
  );
}
