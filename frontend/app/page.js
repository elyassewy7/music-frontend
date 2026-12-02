"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as db from "../lib/db";
import { readTags } from "../lib/tags";

const API = (process.env.NEXT_PUBLIC_API_URL || "").replace(/\/$/, "");
// Tiny silent clip used once to "unlock" the audio element on the first tap (iOS).
const SILENT = "data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEARKwAAIhYAQACABAAZGF0YQAAAAA=";

const ICONS = {
  play: <path d="M8 5v14l11-7z" fill="currentColor" stroke="none" />,
  pause: <path d="M6 5h4v14H6zM14 5h4v14h-4z" fill="currentColor" stroke="none" />,
  next: <path d="M6 18l8.5-6L6 6v12zM16 6v12h2V6h-2z" fill="currentColor" stroke="none" />,
  prev: <path d="M6 6h2v12H6zM9.5 12l8.5 6V6z" fill="currentColor" stroke="none" />,
  shuffle: <path d="M16 3h5v5M4 20 21 3M21 16v5h-5M15 15l6 6M4 4l5 5" />,
  repeat: <path d="m17 2 4 4-4 4M3 11v-1a4 4 0 0 1 4-4h14m-14 16-4-4 4-4m14-1v1a4 4 0 0 1-4 4H3" />,
  repeat1: <path d="m17 2 4 4-4 4M3 11v-1a4 4 0 0 1 4-4h14m-14 16-4-4 4-4m14-1v1a4 4 0 0 1-4 4H3M11 10h1v4" />,
  more: <path d="M5 12h.01M12 12h.01M19 12h.01" strokeWidth="3" />,
  check: <path d="M20 6 9 17l-5-5" />,
};

function Icon({ name, size = 24 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{ICONS[name]}</svg>
  );
}

const fmt = (s) => {
  if (!s || !isFinite(s)) return "0:00";
  return `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
};

function Chip({ active, dashed, onClick, children }) {
  return (
    <button onClick={onClick}
      className={`shrink-0 rounded-full px-4 py-1.5 text-sm ${
        active ? "bg-accent text-ink font-semibold" : dashed ? "border border-dashed border-line text-mute" : "bg-surface text-fg"
      }`}>{children}</button>
  );
}

export default function Home() {
  const audioRef = useRef(null);
  const urlRef = useRef(null);
  const fileRef = useRef(null);
  const covers = useRef(new Map());
  const history = useRef([]);
  const S = useRef({ tracks: [], queue: [], currentId: null, shuffle: false, repeat: "off" });

  const [tracks, setTracks] = useState([]);
  const [playlists, setPlaylists] = useState([]);
  const [view, setView] = useState("all");
  const [currentId, setCurrentId] = useState(null);
  const [playing, setPlaying] = useState(false);
  const [shuffle, setShuffle] = useState(false);
  const [repeat, setRepeat] = useState("off");
  const [time, setTime] = useState({ t: 0, d: 0 });
  const [link, setLink] = useState("");
  const [status, setStatus] = useState(null);
  const [elapsed, setElapsed] = useState(0);
  const [menuId, setMenuId] = useState(null);

  const busy = status?.kind === "busy";
  const activePl = playlists.find((p) => p.id === view);
  const queue = useMemo(
    () => (activePl ? activePl.trackIds.map((id) => tracks.find((t) => t.id === id)).filter(Boolean) : tracks),
    [activePl, tracks]
  );
  const current = tracks.find((t) => t.id === currentId);
  S.current = { tracks, queue, currentId, shuffle, repeat };

  const refresh = useCallback(async () => {
    const [t, p] = await Promise.all([db.getTracks(), db.getPlaylists()]);
    t.sort((a, b) => b.addedAt - a.addedAt);
    setTracks(t);
    setPlaylists(p);
  }, []);

  const coverOf = (t) => {
    if (!t?.cover) return null;
    let u = covers.current.get(t.id);
    if (!u) { u = URL.createObjectURL(t.cover); covers.current.set(t.id, u); }
    return u;
  };

  const isSilent = () => (audioRef.current?.src || "").startsWith("data:");

  // ---- playback -----------------------------------------------------------
  const playTrack = useCallback(async (id, push = true) => {
    const a = audioRef.current;
    const track = S.current.tracks.find((t) => t.id === id);
    if (!track) return;
    const blob = await db.getBlob(id);
    if (!blob) return;
    if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    urlRef.current = URL.createObjectURL(blob);
    if (push && S.current.currentId) history.current.push(S.current.currentId);
    a.src = urlRef.current; // same <audio> element every time
    setCurrentId(id);
    try { await a.play(); } catch { setPlaying(false); }
  }, []);

  const next = useCallback((auto = false) => {
    const { queue: q, currentId: cid, shuffle: sh, repeat: rp } = S.current;
    if (!q.length) return;
    const i = q.findIndex((t) => t.id === cid);
    let n;
    if (sh && q.length > 1) {
      do { n = Math.floor(Math.random() * q.length); } while (n === i);
    } else {
      n = i + 1;
      if (n >= q.length) {
        if (rp === "all" || !auto) n = 0;
        else { audioRef.current.pause(); setPlaying(false); return; }
      }
    }
    playTrack(q[n].id);
  }, [playTrack]);

  const prev = useCallback(() => {
    const a = audioRef.current;
    const { queue: q, currentId: cid } = S.current;
    if (a.currentTime > 3) { a.currentTime = 0; return; }
    if (history.current.length) { playTrack(history.current.pop(), false); return; }
    if (!q.length) return;
    const i = q.findIndex((t) => t.id === cid);
    playTrack(q[(i - 1 + q.length) % q.length].id, false);
  }, [playTrack]);

  const togglePlay = () => { const a = audioRef.current; a.paused ? a.play().catch(() => {}) : a.pause(); };

  const onTime = () => {
    const a = audioRef.current;
    if (isSilent()) return;
    const t = Math.floor(a.currentTime), d = a.duration || 0;
    setTime((p) => (p.t === t && p.d === d ? p : { t, d }));
    if ("mediaSession" in navigator && d && isFinite(d)) {
      try { navigator.mediaSession.setPositionState({ duration: d, position: Math.min(a.currentTime, d), playbackRate: a.playbackRate }); } catch {}
    }
  };

  const onEnded = () => {
    if (isSilent()) return;
    const a = audioRef.current;
    if (S.current.repeat === "one") { a.currentTime = 0; a.play().catch(() => {}); } else next(true);
  };

  // ---- setup --------------------------------------------------------------
  useEffect(() => {
    refresh();
    navigator.storage?.persist?.().catch(() => {});
    const a = audioRef.current;
    const unlock = () => { if (!a.src) { a.src = SILENT; a.play().catch(() => {}); } };
    document.addEventListener("touchend", unlock, { once: true, capture: true });
    document.addEventListener("click", unlock, { once: true, capture: true });
    return () => {
      document.removeEventListener("touchend", unlock, true);
      document.removeEventListener("click", unlock, true);
    };
  }, [refresh]);

  // Lock-screen / Control Center controls
  useEffect(() => {
    if (!("mediaSession" in navigator)) return;
    const a = audioRef.current, ms = navigator.mediaSession;
    const set = (n, f) => { try { ms.setActionHandler(n, f); } catch {} };
    set("play", () => a.play());
    set("pause", () => a.pause());
    set("previoustrack", () => prev());
    set("nexttrack", () => next());
    set("seekto", (d) => { a.currentTime = d.seekTime; });
  }, [next, prev]);

  useEffect(() => {
    if (!("mediaSession" in navigator) || !current) return;
    const url = coverOf(current);
    navigator.mediaSession.metadata = new MediaMetadata({
      title: current.title,
      artist: current.artist,
      album: current.album || "",
      artwork: url ? [{ src: url, sizes: "512x512", type: current.cover.type || "image/jpeg" }] : [],
    });
  }, [current]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if ("mediaSession" in navigator) navigator.mediaSession.playbackState = playing ? "playing" : "paused";
  }, [playing]);

  useEffect(() => {
    if (!busy) return;
    setElapsed(0);
    const i = setInterval(() => setElapsed((e) => e + 1), 1000);
    return () => clearInterval(i);
  }, [busy]);

  // ---- adding songs -------------------------------------------------------
  async function saveFile(file, name, source) {
    const tags = await readTags(file, name);
    const blob = new Blob([file], { type: "audio/mpeg" });
    await db.addTrack(
      { id: crypto.randomUUID(), title: tags.title, artist: tags.artist, album: tags.album, cover: tags.cover, addedAt: Date.now(), source },
      blob
    );
    return tags.title;
  }

  async function addFromSpotify(e) {
    e.preventDefault();
    const url = link.trim();
    if (!/open\.spotify\.com\/(intl-[a-z-]+\/)?track\//.test(url)) {
      setStatus({ kind: "error", text: "That isn't a Spotify track link." });
      return;
    }
    if (!API) { setStatus({ kind: "error", text: "NEXT_PUBLIC_API_URL isn't set." }); return; }
    const key = localStorage.getItem("serverKey") || window.prompt("Server key (the API_SECRET you set on Render)");
    if (!key) return;

    setStatus({ kind: "busy", text: "Waking up server & downloading..." });
    const ctrl = new AbortController();
    const timeout = setTimeout(() => ctrl.abort(), 5 * 60 * 1000);
    try {
      const res = await fetch(`${API}/download`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-api-secret": key },
        body: JSON.stringify({ url }),
        signal: ctrl.signal,
      });
      if (res.status === 401) { localStorage.removeItem("serverKey"); throw new Error("Wrong server key. Tap Add to try again."); }
      if (!res.ok) {
        let m = "";
        try { m = (await res.json()).detail; } catch {}
        throw new Error(m || `Server error ${res.status}`);
      }
      localStorage.setItem("serverKey", key);
      const title = await saveFile(await res.blob(), "", url);
      await refresh();
      setLink("");
      setStatus({ kind: "ok", text: `Saved "${title}"` });
    } catch (err) {
      const text = err.name === "AbortError" ? "Timed out after 5 minutes."
        : err instanceof TypeError ? "Couldn't reach the server. Check the URL and try again."
        : err.message;
      setStatus({ kind: "error", text });
    } finally {
      clearTimeout(timeout);
    }
  }

  async function importFiles(e) {
    const files = [...e.target.files];
    e.target.value = "";
    if (!files.length) return;
    setStatus({ kind: "busy", text: `Importing ${files.length} file${files.length > 1 ? "s" : ""}...` });
    try {
      for (const f of files) await saveFile(f, f.name, "local");
      await refresh();
      setStatus({ kind: "ok", text: `Imported ${files.length} file${files.length > 1 ? "s" : ""}` });
    } catch {
      setStatus({ kind: "error", text: "Import failed. Is there enough free storage?" });
    }
  }

  // ---- playlists & deleting ----------------------------------------------
  async function newPlaylist() {
    const name = window.prompt("Playlist name");
    if (!name?.trim()) return;
    const pl = { id: crypto.randomUUID(), name: name.trim(), trackIds: [] };
    await db.savePlaylist(pl);
    await refresh();
    setView(pl.id);
  }

  async function toggleInPlaylist(pl, id) {
    const has = pl.trackIds.includes(id);
    await db.savePlaylist({ ...pl, trackIds: has ? pl.trackIds.filter((x) => x !== id) : [...pl.trackIds, id] });
    await refresh();
  }

  async function removePlaylist() {
    if (!activePl || !window.confirm(`Delete playlist "${activePl.name}"? Songs stay in your library.`)) return;
    await db.deletePlaylist(activePl.id);
    setView("all");
    await refresh();
  }

  async function removeTrack(id) {
    if (!window.confirm("Delete this song from your phone?")) return;
    if (id === currentId) {
      const a = audioRef.current;
      a.pause(); a.removeAttribute("src"); a.load();
      setCurrentId(null); setPlaying(false);
    }
    await db.deleteTrack(id);
    setMenuId(null);
    await refresh();
  }

  const cover = (t, size) => {
    const u = coverOf(t);
    return u ? (
      <img src={u} alt="" width={size} height={size} className="shrink-0 rounded-md object-cover" style={{ width: size, height: size }} />
    ) : (
      <div className="flex shrink-0 items-center justify-center rounded-md bg-surface text-mute" style={{ width: size, height: size }}>
        {(t.title || "?").slice(0, 1).toUpperCase()}
      </div>
    );
  };

  const menuTrack = tracks.find((t) => t.id === menuId);

  return (
    <main className="mx-auto max-w-md px-5 pb-64 pt-[calc(env(safe-area-inset-top)+20px)]">
      <header className="flex items-baseline justify-between">
        <h1 className="text-3xl font-bold tracking-tight">Library</h1>
        <span className="text-sm text-mute">{tracks.length} {tracks.length === 1 ? "song" : "songs"}</span>
      </header>

      <form onSubmit={addFromSpotify} className="mt-5 flex gap-2">
        <input
          value={link} onChange={(e) => setLink(e.target.value)}
          inputMode="url" autoCapitalize="none" autoCorrect="off" spellCheck={false}
          placeholder="Paste a Spotify track link"
          className="min-w-0 flex-1 rounded-xl border border-line bg-surface px-4 py-3 text-base outline-none focus:border-accent"
        />
        <button disabled={busy || !link.trim()} className="rounded-xl bg-accent px-5 font-semibold text-ink disabled:opacity-40">Add</button>
      </form>

      <button onClick={() => fileRef.current.click()} disabled={busy} className="mt-3 text-sm text-accent disabled:opacity-40">
        Import MP3 files from Files
      </button>
      <input ref={fileRef} type="file" accept=".mp3,audio/mpeg" multiple hidden onChange={importFiles} />

      {status && (
        <p className={`mt-3 text-sm ${status.kind === "error" ? "text-red-400" : "text-mute"}`}>
          {status.text}{busy && status.text.startsWith("Waking") ? ` (${elapsed}s)` : ""}
        </p>
      )}

      <nav className="no-scrollbar -mx-5 mt-6 flex gap-2 overflow-x-auto px-5">
        <Chip active={view === "all"} onClick={() => setView("all")}>All songs</Chip>
        {playlists.map((p) => (
          <Chip key={p.id} active={view === p.id} onClick={() => setView(p.id)}>{p.name}</Chip>
        ))}
        <Chip dashed onClick={newPlaylist}>New playlist</Chip>
      </nav>

      {queue.length === 0 ? (
        <p className="mt-10 text-center text-mute">
          {activePl ? "This playlist is empty. Open a song's menu to add it here." : "No songs yet. Paste a Spotify link above or import MP3 files."}
        </p>
      ) : (
        <ul className="mt-4 divide-y divide-line">
          {queue.map((t) => (
            <li key={t.id} className="flex items-center gap-3 py-2">
              <button onClick={() => playTrack(t.id)} className="flex min-w-0 flex-1 items-center gap-3 text-left">
                {cover(t, 44)}
                <span className="min-w-0">
                  <span className={`block truncate font-medium ${t.id === currentId ? "text-accent" : ""}`}>{t.title}</span>
                  <span className="block truncate text-sm text-mute">{t.artist}</span>
                </span>
              </button>
              <button aria-label="Song options" onClick={() => setMenuId(t.id)} className="p-2 text-mute"><Icon name="more" /></button>
            </li>
          ))}
        </ul>
      )}

      {activePl && (
        <button onClick={removePlaylist} className="mt-6 text-sm text-mute">Delete this playlist</button>
      )}

      {/* The one and only audio element */}
      <audio
        ref={audioRef} playsInline preload="auto"
        onPlay={() => { if (!isSilent()) setPlaying(true); }}
        onPause={() => setPlaying(false)}
        onTimeUpdate={onTime} onLoadedMetadata={onTime} onEnded={onEnded}
      />

      {current && (
        <section className="fixed inset-x-0 bottom-0 border-t border-line bg-ink/95 px-5 pb-[calc(env(safe-area-inset-bottom)+12px)] pt-3 backdrop-blur">
          <div className="mx-auto max-w-md">
            <div className="flex items-center gap-3">
              {cover(current, 48)}
              <div className="min-w-0">
                <p className="truncate font-semibold">{current.title}</p>
                <p className="truncate text-sm text-mute">{current.artist}</p>
              </div>
            </div>
            <input
              type="range" min={0} max={time.d || 0} step={1} value={Math.min(time.t, time.d || 0)}
              onChange={(e) => { audioRef.current.currentTime = +e.target.value; }}
              aria-label="Seek" className="mt-3 w-full accent-[#9DB4FF]"
            />
            <div className="flex justify-between text-xs tabular-nums text-mute"><span>{fmt(time.t)}</span><span>{fmt(time.d)}</span></div>
            <div className="mt-1 flex items-center justify-between px-2">
              <button aria-label="Shuffle" onClick={() => setShuffle((s) => !s)} className={`p-2 ${shuffle ? "text-accent" : "text-mute"}`}><Icon name="shuffle" /></button>
              <button aria-label="Previous" onClick={prev} className="p-2"><Icon name="prev" size={30} /></button>
              <button aria-label={playing ? "Pause" : "Play"} onClick={togglePlay} className="flex h-14 w-14 items-center justify-center rounded-full bg-accent text-ink">
                <Icon name={playing ? "pause" : "play"} size={28} />
              </button>
              <button aria-label="Next" onClick={() => next()} className="p-2"><Icon name="next" size={30} /></button>
              <button aria-label={`Repeat ${repeat}`} onClick={() => setRepeat((r) => (r === "off" ? "all" : r === "all" ? "one" : "off"))}
                className={`p-2 ${repeat === "off" ? "text-mute" : "text-accent"}`}>
                <Icon name={repeat === "one" ? "repeat1" : "repeat"} />
              </button>
            </div>
          </div>
        </section>
      )}

      {menuTrack && (
        <div className="fixed inset-0 z-10 flex items-end bg-black/60" onClick={() => setMenuId(null)}>
          <div className="mx-auto w-full max-w-md rounded-t-2xl bg-surface px-5 pb-[calc(env(safe-area-inset-bottom)+16px)] pt-4" onClick={(e) => e.stopPropagation()}>
            <p className="truncate font-semibold">{menuTrack.title}</p>
            <p className="mb-2 truncate text-sm text-mute">{menuTrack.artist}</p>
            {playlists.length === 0 && <p className="py-3 text-sm text-mute">Create a playlist to organize songs.</p>}
            {playlists.map((p) => (
              <button key={p.id} onClick={() => toggleInPlaylist(p, menuTrack.id)} className="flex w-full items-center justify-between py-3 text-left">
                <span>{p.trackIds.includes(menuTrack.id) ? `In ${p.name}` : `Add to ${p.name}`}</span>
                {p.trackIds.includes(menuTrack.id) && <span className="text-accent"><Icon name="check" size={20} /></span>}
              </button>
            ))}
            <button onClick={() => removeTrack(menuTrack.id)} className="w-full border-t border-line py-3 text-left text-red-400">Delete song</button>
            <button onClick={() => setMenuId(null)} className="w-full py-3 text-left text-mute">Close</button>
          </div>
        </div>
      )}
    </main>
  );
}
