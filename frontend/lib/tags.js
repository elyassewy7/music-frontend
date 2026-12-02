// Reads ID3 tags (title, artist, album, cover) from an mp3 Blob/File.
export async function readTags(file, filename = "") {
  const base = filename.replace(/\.[^.]+$/, "");
  const guess = base.includes(" - ") ? base.split(" - ") : null;
  const out = {
    title: guess ? guess.slice(1).join(" - ") : base || "Untitled",
    artist: guess ? guess[0] : "Unknown artist",
    album: "",
    cover: null,
  };
  try {
    const mod = await import("jsmediatags/dist/jsmediatags.min.js");
    const jsmt = mod.default || mod;
    const tag = await new Promise((res, rej) => jsmt.read(file, { onSuccess: res, onError: rej }));
    const t = tag.tags || {};
    if (t.title) out.title = t.title;
    if (t.artist) out.artist = t.artist;
    if (t.album) out.album = t.album;
    if (t.picture) {
      out.cover = new Blob([new Uint8Array(t.picture.data)], { type: t.picture.format || "image/jpeg" });
    }
  } catch {}
  return out;
}
