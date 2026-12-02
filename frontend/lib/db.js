// Tiny IndexedDB wrapper. Metadata and audio blobs live in separate stores
// so the song list loads fast without pulling every mp3 into memory.
let dbp;
function open() {
  if (!dbp) {
    dbp = new Promise((res, rej) => {
      const r = indexedDB.open("player", 1);
      r.onupgradeneeded = () => {
        const db = r.result;
        db.createObjectStore("tracks", { keyPath: "id" });
        db.createObjectStore("blobs");
        db.createObjectStore("playlists", { keyPath: "id" });
      };
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
  }
  return dbp;
}

const wrap = (r) => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });

async function tx(names, mode, fn) {
  const db = await open();
  const t = db.transaction(names, mode);
  const done = new Promise((res, rej) => {
    t.oncomplete = res;
    t.onerror = () => rej(t.error);
    t.onabort = () => rej(t.error);
  });
  const out = await fn(...names.map((n) => t.objectStore(n)));
  await done;
  return out;
}

export const getTracks = () => tx(["tracks"], "readonly", (t) => wrap(t.getAll()));
export const getPlaylists = () => tx(["playlists"], "readonly", (p) => wrap(p.getAll()));
export const getBlob = (id) => tx(["blobs"], "readonly", (b) => wrap(b.get(id)));

export const addTrack = (meta, blob) =>
  tx(["tracks", "blobs"], "readwrite", (t, b) => { t.put(meta); b.put(blob, meta.id); });

export const savePlaylist = (pl) => tx(["playlists"], "readwrite", (p) => { p.put(pl); });
export const deletePlaylist = (id) => tx(["playlists"], "readwrite", (p) => { p.delete(id); });

export const deleteTrack = (id) =>
  tx(["tracks", "blobs", "playlists"], "readwrite", async (t, b, p) => {
    t.delete(id);
    b.delete(id);
    const all = await wrap(p.getAll());
    for (const pl of all) {
      if (pl.trackIds.includes(id)) p.put({ ...pl, trackIds: pl.trackIds.filter((x) => x !== id) });
    }
  });
