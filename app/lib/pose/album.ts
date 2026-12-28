import { db } from "../supabase/browser";

export const ALBUM_BUCKET = "vivu-trip-photos";
export const PHOTO_LIMIT = 25 * 1024 * 1024;
const PHOTO_READ_TIMEOUT_MS = 30_000;
const ALBUM_LIST_TIMEOUT_MS = 15_000;
const PHOTO_UPLOAD_TIMEOUT_MS = 60_000;
const PHOTO_DELETE_TIMEOUT_MS = 15_000;

export class AlbumWriteUncertainError extends Error {
  constructor(operation: "upload" | "delete") {
    super(operation === "upload"
      ? "Chưa xác nhận ảnh đã lưu. Kiểm tra album trước khi thử lưu lại; bạn có thể tải ảnh về máy."
      : "Chưa xác nhận ảnh đã xóa. Làm mới album để kiểm tra trước khi xóa tiếp.");
  }
}

export class AlbumAccessError extends Error {
  constructor() {
    super("Bạn không còn quyền truy cập album hoặc phiên đăng nhập đã hết. Hãy kiểm tra quyền rồi thử lại.");
  }
}

function accessDenied(error: unknown) {
  if (!error || typeof error !== "object") return false;
  const { status, statusCode, code } = error as {
    status?: number;
    statusCode?: string;
    code?: string;
  };
  return [401, 403].includes(status ?? 0) ||
    [statusCode, code].some((value) =>
      ["401", "403", "42501", "AccessDenied", "InvalidJWT", "Unauthorized", "Forbidden"].includes(value ?? ""),
    );
}

// The locked Storage SDK supports a signal for list/download but not
// upload/remove. Bound the UI wait regardless; a timed-out write may still
// complete at the server, so never automatically replay it.
async function bounded<T>(
  work: (signal: AbortSignal) => PromiseLike<T>,
  ms: number,
  expired: () => Error,
  callerSignal?: AbortSignal,
): Promise<T> {
  if (callerSignal?.aborted) throw new DOMException("Canceled", "AbortError");
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let cancel: (() => void) | undefined;
  try {
    return await Promise.race([
      Promise.resolve().then(() => work(controller.signal)),
      new Promise<never>((_, reject) => {
        cancel = () => {
          controller.abort();
          reject(new DOMException("Canceled", "AbortError"));
        };
        callerSignal?.addEventListener("abort", cancel, { once: true });
        timer = setTimeout(() => {
          controller.abort();
          reject(expired());
        }, ms);
      }),
    ]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
    if (cancel) callerSignal?.removeEventListener("abort", cancel);
  }
}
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
function cloudPhotoPath(tripId: string, ownerId: string, id: string, blob: Blob) {
  if (!uuidOnly.test(tripId) || !uuidOnly.test(ownerId) || !uuidOnly.test(id))
    throw Error("Chuyến đi hoặc phiên đăng nhập không hợp lệ.");
  return tripId + "/" + ownerId + "_" + id +
    (blob.type === "image/png" ? ".png" : ".jpg");
}

async function listCloudPhotos(
  tripId: string,
  options: { offset: number; limit: number; search?: string },
) {
  if (!db) throw Error("Album trực tuyến chưa được cấu hình.");
  const bucket = db.storage.from(ALBUM_BUCKET);
  const { data, error } = await bounded(
    (signal) => bucket.list(tripId, {
      ...options,
      sortBy: { column: "created_at", order: "desc" },
    }, { signal, cache: "no-store" }),
    ALBUM_LIST_TIMEOUT_MS,
    () => Error("Tải album quá lâu. Hãy thử lại."),
  ).catch((e: unknown) => {
    if (accessDenied(e)) throw new AlbumAccessError();
    throw e;
  });
  if (accessDenied(error)) throw new AlbumAccessError();
  if (error || !Array.isArray(data) ||
      data.some((file) => !file || typeof file.name !== "string"))
    throw Error("Không thể mở album. Kiểm tra kết nối hoặc quyền truy cập.");
  return data;
}

// An explicit read confirms the exact immutable key for this capture.
// A missing key only means it is not currently visible; a late upload may
// still arrive. A manual retry reuses the same key with upsert disabled.
export async function verifyTripPhoto(
  tripId: string,
  ownerId: string,
  id: string,
  blob: Blob,
): Promise<boolean> {
  const path = cloudPhotoPath(tripId, ownerId, id, blob);
  const name = path.slice(tripId.length + 1);
  const files = await listCloudPhotos(tripId, { offset: 0, limit: 100, search: name });
  if (files.some((file) => file.name === name && Boolean(file.id))) return true;
  if (files.length === 100)
    throw Error("Chưa xác minh được ảnh. Hãy thử kiểm tra lại.");
  return false;
}

export async function saveTripPhoto(
  tripId: string,
  ownerId: string,
  id: string,
  blob: Blob,
) {
  validatePhoto(blob);
  if (db) {
    const path = cloudPhotoPath(tripId, ownerId, id, blob);
    const bucket = db.storage.from(ALBUM_BUCKET);
    const { data, error } = await bounded(
      () => bucket.upload(path, blob, {
        contentType: blob.type,
        cacheControl: "0",
        upsert: false,
      }),
      PHOTO_UPLOAD_TIMEOUT_MS,
      () => new AlbumWriteUncertainError("upload"),
    ).catch(() => { throw new AlbumWriteUncertainError("upload"); });
    if (error) {
      // A clear access/validation rejection can be retried manually.
      if ([401, 403, 413, 415, 422].includes(error.status ?? 0))
        throw Error("Không thể lưu vào album. Kiểm tra quyền thành viên và dung lượng.");
      // Duplicate key, unknown network/5xx, malformed responses: reconcile.
      throw new AlbumWriteUncertainError("upload");
    }
    if (!data?.id || data.path !== path)
      throw new AlbumWriteUncertainError("upload");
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
    const data = await listCloudPhotos(tripId, { offset, limit: limit + 1 });
    const files = data.slice(0, limit);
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
    return { photos, more: data.length > limit };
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
    const bucket = db.storage.from(ALBUM_BUCKET);
    // A signal alone is insufficient if the SDK or browser does not settle
    // the request after abort. Release the serial thumbnail queue anyway.
    const { data, error } = await bounded(
      (requestSignal) => bucket.download(photo.path, {}, {
        cache: "no-store",
        signal: requestSignal,
      }),
      PHOTO_READ_TIMEOUT_MS,
      () => Error("Tải ảnh quá lâu. Hãy thử lại."),
      signal,
    );
    if (signal?.aborted) throw new DOMException("Canceled", "AbortError");
    if (error || !data)
      throw Error("Không thể tải ảnh hoặc quyền truy cập đã thay đổi.");
    return data;
  }
  return (await localPhoto(photo.id, photo.tripId)).blob;
}
export async function deleteTripPhoto(photo: AlbumPhoto) {
  if (db) {
    const bucket = db.storage.from(ALBUM_BUCKET);
    try {
      const { data, error } = await bounded(
        () => bucket.remove([photo.path]),
        PHOTO_DELETE_TIMEOUT_MS,
        () => new AlbumWriteUncertainError("delete"),
      );
      if (error || !Array.isArray(data) ||
          !data.some((file) => file?.name === photo.path))
        throw new AlbumWriteUncertainError("delete");
      return;
    } catch {
      // Not even an empty response can prove a deletion. Reconcile via read.
      throw new AlbumWriteUncertainError("delete");
    }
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
