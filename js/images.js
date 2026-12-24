// Lab result pictures. The files live in IndexedDB because localStorage holds about 5 MB in all;
// the record (patient, date) stays in the main store as labImages[], pointing here by blobKey.

const DB = "nephro-db-images";
const STORE = "images";
const TYPES = ["image/jpeg", "image/png", "image/webp"]; // no SVG: it can carry scripts
export const PICTURE_ACCEPT = TYPES.join(",");
const MAX_BYTES = 15 * 1024 * 1024;

function open() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE, { autoIncrement: true });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function run(mode, action) {
  const db = await open();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const request = action(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(request.result);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

export const savePicture = (file) => run("readwrite", (s) => s.add(file));
export const readPicture = (key) => run("readonly", (s) => s.get(key));
export const deletePicture = (key) => run("readwrite", (s) => s.delete(key));
export const clearPictures = () => run("readwrite", (s) => s.clear());

// True only for an allowed type and size that the browser can really decode.
export async function isUsablePicture(file) {
  if (!TYPES.includes(file.type) || file.size > MAX_BYTES) return false;
  try {
    (await createImageBitmap(file)).close();
    return true;
  } catch (err) {
    return false;
  }
}
