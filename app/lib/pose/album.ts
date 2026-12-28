import { db } from "../supabase/browser";

export const ALBUM_BUCKET = "vivu-trip-photos";
export const PHOTO_LIMIT = 25 * 1024 * 1024;
const PHOTO_READ_TIMEOUT_MS = 30_000;
const uuid = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const uuidOnly = new RegExp("^" + uuid + "$", "i");
const filePattern = new RegExp(
  "^(" + uuid + ")_(" + uuid + ")\\.(jpg|png)$",
  "i",
);
export type AlbumPhoto = {
  id: string;
  tripId: string;
  ownerId: string;
  path: string;
  createdAt: string;
};
type LocalPhoto = AlbumPhoto & { blob: Blob };
export const photoFilename = (id: string, type: string) =>
  "vivu-" + id + (type === "image/png" ? ".png" : ".jpg");
function localDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    // Upgrade existing v1 stores in place. The new compound index allows
    // descending, paginated reads without fetching every full-size photo.
    const request = indexedDB.open("vivu-photo-album", 2);
    let blocked = false;
    request.onupgradeneeded = () => {
      const store = request.result.objectStoreNames.contains("photos")
        ? request.transaction!.objectStore("photos")
        : request.result.createObjectStore("photos", { keyPath: "id" });
      if (!store.indexNames.contains("trip")) store.createIndex("trip", "tripId");
      if (!store.indexNames.contains("tripCreated"))
        store.createIndex("tripCreated", ["tripId", "createdAt"]);
    };
    request.onblocked = () => {
      blocked = true;
      reject(Error("Album đang mở ở tab khác. Đóng tab đó rồi thử lại."));
    };
    request.onsuccess = () => {
      const database = request.result;
      database.onversionchange = () => database.close();
      if (blocked) database.close();
      else resolve(database);
    };
    request.onerror = () => reject(Error("Không thể mở album trên thiết bị."));
  });
}
const requestResult = <T>(request: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
const finished = (tx: IDBTransaction) =>
  new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error ?? Error("Album operation canceled."));
  });
async function localWrite(work: (store: IDBObjectStore) => void) {
  const database = await localDb();
  try {
    const tx = database.transaction("photos", "readwrite");
    const done = finished(tx);
    work(tx.objectStore("photos"));
    await done;
  } finally {
    database.close();
  }
}
async function localPhoto(id: string, tripId: string) {
  const database = await localDb();
  try {
    const result = await requestResult<LocalPhoto | undefined>(
      database.transaction("photos").objectStore("photos").get(id),
    );
    if (!result || result.tripId !== tripId) throw Error("Không tìm thấy ảnh.");
    return result;
  } finally {
    database.close();
  }
}
function validatePhoto(blob: Blob) {
  if (!["image/jpeg", "image/png"].includes(blob.type) || blob.size <= 0)
    throw Error("Ảnh JPEG hoặc PNG không hợp lệ.");
  if (blob.size > PHOTO_LIMIT)
    throw Error("Ảnh vượt quá 25 MB. Hãy chọn JPEG hoặc giảm độ phân giải.");
}
export async function saveTripPhoto(
  tripId: string,
  ownerId: string,
  id: string,
  blob: Blob,
) {
  validatePhoto(blob);
  if (db) {
    if (!uuidOnly.test(tripId) || !uuidOnly.test(ownerId) || !uuidOnly.test(id))
      throw Error("Chuyến đi hoặc phiên đăng nhập không hợp lệ.");
    const path =
      tripId +
      "/" +
      ownerId +
      "_" +
      id +
      (blob.type === "image/png" ? ".png" : ".jpg");
    const { error } = await db.storage.from(ALBUM_BUCKET).upload(path, blob, {
      contentType: blob.type,
      cacheControl: "0",
      upsert: false,
    });
    if (error)
      throw Error(
        "Không thể lưu vào album. Kiểm tra quyền thành viên, dung lượng và cấu hình album.",
      );
    return;
  }
  try {
    await localWrite((store) =>
      store.put({
        id,
        tripId,
        ownerId,
        path: id,
        createdAt: new Date().toISOString(),
        blob,
      } satisfies LocalPhoto),
    );
  } catch {
    throw Error(
      "Không thể lưu album trên thiết bị. Kiểm tra dung lượng trình duyệt.",
    );
  }
}
export async function listTripPhotos(
  tripId: string,
  offset = 0,
  limit = 12,
): Promise<{ photos: AlbumPhoto[]; more: boolean }> {
  if (db) {
    const { data, error } = await db.storage.from(ALBUM_BUCKET).list(tripId, {
      offset,
      limit: limit + 1,
      sortBy: { column: "created_at", order: "desc" },
    });
    if (error)
      throw Error("Không thể mở album. Kiểm tra quyền hoặc migration 007.");
    const files = (data ?? []).slice(0, limit);
    const photos: AlbumPhoto[] = files.flatMap((file) => {
      const match = filePattern.exec(file.name);
      return match
        ? [
            {
              id: match[2],
              tripId,
              ownerId: match[1],
              path: tripId + "/" + file.name,
              createdAt: file.created_at ?? "",
            },
          ]
        : [];
    });
    return { photos, more: (data?.length ?? 0) > limit };
  }
  const database = await localDb();
  try {
    // v1 saved each createdAt as an ISO date. Restrict the compound-key
    // scan to this trip, skip prior pages, and read at most limit + 1 rows.
    if (!Number.isSafeInteger(offset) || offset < 0 || offset > 0xffffffff ||
        !Number.isSafeInteger(limit) || limit < 1) {
      throw Error("Trang album không hợp lệ.");
    }
    const range = IDBKeyRange.bound([tripId, ""], [tripId, "\uffff"]);
    const request = database
      .transaction("photos")
      .objectStore("photos")
      .index("tripCreated")
      .openCursor(range, "prev");
    return await new Promise<{ photos: AlbumPhoto[]; more: boolean }>(
      (resolve, reject) => {
        const photos: AlbumPhoto[] = [];
        let skipped = offset === 0;
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          const cursor = request.result;
          if (!cursor) return resolve({ photos, more: false });
          if (!skipped) {
            skipped = true;
            cursor.advance(offset);
            return;
          }
          if (photos.length === limit) return resolve({ photos, more: true });
          const p = cursor.value as LocalPhoto;
          photos.push({ id: p.id, tripId: p.tripId, ownerId: p.ownerId,
                        path: p.path, createdAt: p.createdAt });
          cursor.continue();
        };
      },
    );
  } finally {
    database.close();
  }
}
export async function loadTripPhoto(
  photo: AlbumPhoto,
  signal?: AbortSignal,
): Promise<Blob> {
  if (db) {
    const controller = new AbortController();
    const abort = () => controller.abort();
    if (signal?.aborted) abort();
    else signal?.addEventListener("abort", abort, { once: true });
    const timeout = setTimeout(abort, PHOTO_READ_TIMEOUT_MS);
    try {
      const { data, error } = await db.storage
        .from(ALBUM_BUCKET)
        .download(photo.path, {}, { cache: "no-store", signal: controller.signal });
      if (error || !data)
        throw Error("Không thể tải ảnh hoặc quyền truy cập đã thay đổi.");
      return data;
    } catch (error) {
      if (signal?.aborted) throw new DOMException("Canceled", "AbortError");
      if (controller.signal.aborted)
        throw Error("Tải ảnh quá lâu. Hãy thử lại.");
      throw error;
    } finally {
      clearTimeout(timeout);
      signal?.removeEventListener("abort", abort);
    }
  }
  return (await localPhoto(photo.id, photo.tripId)).blob;
}
export async function deleteTripPhoto(photo: AlbumPhoto) {
  if (db) {
    const { error } = await db.storage.from(ALBUM_BUCKET).remove([photo.path]);
    if (error) throw Error("Không thể xóa ảnh.");
    return;
  }
  await localPhoto(photo.id, photo.tripId);
  await localWrite((store) => store.delete(photo.id));
}
export {downloadFile as downloadPhoto} from "../browser-file";
export function fileForShare(blob: Blob, filename: string) {
  return new File([blob], filename, { type: blob.type });
}
export function canSharePhoto(file: File) {
  try {
    return (
      typeof navigator.share === "function" &&
      typeof navigator.canShare === "function" &&
      navigator.canShare({ files: [file] })
    );
  } catch {
    return false;
  }
}

// Generate small local thumbnails one at a time. The full photo is released
// after encoding, keeping many 4K images out of mobile gallery memory.
let queue: Promise<unknown> = Promise.resolve();
export function loadThumbnail(
  photo: AlbumPhoto,
  signal: AbortSignal,
): Promise<Blob> {
  const task = queue.then(async () => {
    if (signal.aborted) throw new DOMException("Canceled", "AbortError");
    const blob = await loadTripPhoto(photo, signal);
    if (signal.aborted) throw new DOMException("Canceled", "AbortError");
    const original = URL.createObjectURL(blob);
    const canvas = document.createElement("canvas");
    try {
      const image = new Image();
      image.src = original;
      await image.decode();
      if (signal.aborted) throw new DOMException("Canceled", "AbortError");
      const scale = Math.min(
        1,
        480 / Math.max(image.naturalWidth, image.naturalHeight),
      );
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
      const ctx = canvas.getContext("2d");
      if (!ctx) throw Error("Không thể tạo ảnh thu nhỏ.");
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
      return await new Promise<Blob>((resolve, reject) =>
        canvas.toBlob(
          (value) =>
            value
              ? resolve(value)
              : reject(Error("Không thể tạo ảnh thu nhỏ.")),
          "image/jpeg",
          0.8,
        ),
      );
    } finally {
      canvas.width = 0;
      canvas.height = 0;
      URL.revokeObjectURL(original);
    }
  });
  queue = task.catch(() => {});
  return task;
}
