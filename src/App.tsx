import { useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState } from "react";
import { Bookmark, CircleUserRound, Compass, ListOrdered, Plus, Search, Users } from "lucide-react";
import { Toaster, toast } from "sonner";
import { LocaleProvider, useLocale } from "./lib/i18n";
import {
  emptyLibrary, rankMovie, undoUnrank, unrankMovie,
  type Library, type Reaction,
} from "./lib/library";
import { getMovie, tmdbId, type Movie } from "./lib/movies";
import { watchTmdbTitles } from "./lib/tmdb-titles";
import { type Actions, Sheet, SheetBody } from "./components/Common";
import { Collections } from "./components/Collections";
import { Friends, SampleProfile, ShareRankings, type Sample } from "./components/Friends";
import { ManualMovie, MovieDetail, SearchMovies } from "./components/MovieSheets";
import { Profile } from "./components/Profile";
import { ServicePicker } from "./components/Streaming";
import { Ranking } from "./components/Ranking";
import { AccountProvider, useAccount } from "./lib/account";
import { Account } from "./components/Account";

const tabs = {
  discover: Compass, rankings: ListOrdered, watchlist: Bookmark, friends: Users, profile: CircleUserRound,
};
type View = keyof typeof tabs;
type Screen =
  | { type: "search" | "manual"; forRanking: boolean }
  | { type: "detail" | "ranking"; movie: Movie }
  | { type: "sample"; sample: Sample }
  | { type: "share" } | { type: "reset" } | { type: "services" }
  | { type: "restore"; library: Library };

function Navigation({ active, mobile = false }: { active: View; mobile?: boolean }) {
  const { t } = useLocale();
  return (
    <nav className={mobile ? "mobile-nav" : "main-nav"} aria-label={t(mobile ? "mobileNavigation" : "mainNavigation")}>
      {(Object.keys(tabs) as View[]).map((id) => {
        const Icon = tabs[id];
        return <a key={id} href={"#" + id} aria-current={active === id ? "page" : undefined}>
          <Icon size={22} strokeWidth={active === id ? 2.5 : 1.8} />
          <span>{t(id)}</span>
        </a>;
      })}
    </nav>
  );
}

function Lumi() {
  const { t, language } = useLocale();
  const account = useAccount();
  const [hash, setHash] = useState(location.hash);
  const route = hash.slice(1).split("/")[0] as View;
  const view: View = Object.hasOwn(tabs, route) ? route : "discover";
  const [titleRevision, refreshTitles] = useReducer((revision: number) => revision + 1, 0);
  useLayoutEffect(() => watchTmdbTitles(account.user?.uid, account.library, refreshTitles),
    [account.user?.uid, account.library]);
  // Refresh memoized lists and filters when a title arrives without editing the library.
  const library = useMemo(() => ({ ...account.library }), [account.library, titleRevision]);
  const [history, setHistory] = useState<Screen[]>([]);
  const active = history.at(-1);
  const screen = active && "movie" in active && tmdbId.test(active.movie.id)
    ? { ...active, movie: getMovie(active.movie.id) ?? active.movie } : active;
  const [query, setQuery] = useState("");
  // Untouched fields follow sync. Only an actual edit needs a private draft.
  const [draft, setDraft] = useState<{ base: string; text: string } | null>(null);
  const savedNote = screen?.type === "detail" ? library.notes[screen.movie.id] ?? "" : "";
  const note = draft?.text ?? savedNote;
  const dirty = screen?.type === "detail" && note !== savedNote;
  const noteConflict = dirty && draft?.base !== savedNote;
  useEffect(() => {
    if (draft?.text === savedNote) setDraft(null);
  }, [draft, savedNote]);
  const unsaved = !account.saved;
  const latest = useRef(library);
  latest.current = library;
  const [pending, setPending] = useState<(() => void) | "saveNote" | null>(null);

  function push(next: Screen) {
    toast.dismiss();
    setHistory((previous) => [...previous, next]);
  }
  function search(forRanking = false) {
    toast.dismiss();
    setQuery("");
    setHistory([{ type: "search", forRanking }]);
  }
  function update(next: Library) {
    latest.current = next;
    account.updateLibrary(next);
  }
  function saveNote() {
    if (!dirty || screen?.type !== "detail") return;
    const notes = { ...library.notes };
    if (note.trim()) notes[screen.movie.id] = note;
    else delete notes[screen.movie.id];
    setDraft(null);
    update({ ...library, notes });
  }
  function transition(next: () => void) {
    if (dirty) setPending(() => next);
    else next();
  }
  function close() {
    if (pending) setPending(null);
    else transition(() => setHistory([]));
  }
  function back() {
    transition(() => setHistory((previous) => previous.slice(0, -1)));
  }
  function viewMovie(movie: Movie) {
    setDraft(null);
    push({ type: "detail", movie });
  }
  function rank(movie: Movie) {
    transition(() => push({ type: "ranking", movie }));
  }
  function complete(movie: Movie, reaction: Reaction, position: number) {
    const next = rankMovie(library, movie.id, reaction, position);
    update(next);
    setHistory([]);
    toast.success(t("rankedMessage", { movie: movie.title, number: next.ranked.indexOf(movie.id) + 1 }));
  }
  function remove(movie: Movie) {
    const next = unrankMovie(latest.current, movie.id);
    const before = latest.current;
    update(next);
    setHistory([]);
    toast(t("removedRanking", { movie: movie.title }), {
      action: { label: t("undo"), onClick: () => {
        const restored = undoUnrank(latest.current, before, movie.id);
        if (restored) update(restored);
        else toast.error(t("rankingChanged"));
      } },
    });
  }
  function toggleSave(movie: Movie) {
    const { id } = movie;
    if (library.ranked.includes(id)) return;
    const saved = library.watchlist.includes(id);
    const watchlist = saved ? library.watchlist.filter((entry) => entry !== id) : [...library.watchlist, id];
    update({ ...library, watchlist });
    if (!screen) toast(t(saved ? "removedMessage" : "savedMessage", { movie: movie.title }), {
      id: "save-" + id,
      action: { label: t("undo"), onClick: () => {
        const current = latest.current;
        if (!current.ranked.includes(id) && current.watchlist.includes(id) !== saved) {
          update({ ...current, watchlist: saved ? [...current.watchlist, id] : current.watchlist.filter((entry) => entry !== id) });
        }
      } },
    });
  }
  const editServices = () => transition(() => push({ type: "services" }));
  const actions: Actions = { library, viewMovie, rank, toggleSave, update, editServices };
  const openShare = () => push({ type: "share" });
  const openRank = () => search(true);

  useEffect(() => {
    function navigate() {
      toast.dismiss();
      const destination = location.hash;
      function finish() {
        setHistory([]);
        setPending(null);
        setHash(destination);
        window.scrollTo(0, 0);
      }
      if (!dirty) return finish();
      const link = location.pathname + location.search;
      window.history.replaceState(null, "", link + hash);
      setPending(() => () => {
        window.history.replaceState(null, "", link + destination);
        finish();
      });
    }
    function warnBeforeLeaving(event: BeforeUnloadEvent) {
      event.preventDefault();
    }
    function shortcut(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k" && !screen) {
        event.preventDefault();
        search();
      }
    }
    if (dirty) window.addEventListener("beforeunload", warnBeforeLeaving);
    window.addEventListener("hashchange", navigate);
    window.addEventListener("keydown", shortcut);
    return () => {
      window.removeEventListener("beforeunload", warnBeforeLeaving);
      window.removeEventListener("hashchange", navigate);
      window.removeEventListener("keydown", shortcut);
    };
  }, [screen, hash, dirty]);
  useEffect(() => {
    document.title = t(view) + " · Lumi";
    document.documentElement.lang = language;
  }, [view, language, t]);

  function replaceLibrary(next: Library, reset: boolean) {
    toast.dismiss();
    close();
    if (!account.replaceLibrary(next)) {
      toast.error(t("replaceError"));
      return;
    }
    latest.current = next;
    toast(t(reset ? "cleared" : "restored"));
  }

  function renderSheet() {
    if (!screen) return null;
    if (pending) {
      const proceed = (save: boolean) => {
        if (save) saveNote();
        else setDraft(null);
        setPending(null);
        if (typeof pending === "function") pending();
      };
      return <SheetBody title={t(noteConflict ? "noteChanged" : "saveBeforeLeaving")} onBack={() => setPending(null)}>
        {noteConflict && <div className="film-notes">
          <label>{t("syncedNote")}<textarea readOnly rows={3} value={savedNote} placeholder={t("emptyNote")} /></label>
          <label>{t("noteDraft")}<textarea readOnly rows={3} value={note.trim() ? note : ""} placeholder={t("emptyNote")} /></label>
        </div>}
        <div className="detail-actions">
          <button className="button secondary" onClick={() => proceed(false)}>{t(noteConflict ? "keepSynced" : "discard")}</button>
          <button className="button primary" onClick={() => proceed(true)}>
            {t(noteConflict ? (note.trim() ? "keepDraft" : "removeNote") : "saveNote")}
          </button>
        </div>
      </SheetBody>;
    }

    const previous = history.length > 1 ? back : undefined;
    switch (screen.type) {
      case "services":
        return <ServicePicker selected={library.services || []} onBack={previous} onSave={(services) => {
          update({ ...library, services });
          back();
        }} />;
      case "search":
        return <SearchMovies library={library} forRanking={screen.forRanking} query={query} onQuery={setQuery}
          onPick={screen.forRanking ? rank : viewMovie} onManual={() => push({ ...screen, type: "manual" })} />;
      case "manual":
        return <ManualMovie query={query} onBack={back} onPick={(movie) => {
          setHistory((existing) => existing.slice(0, -1));
          if (screen.forRanking) rank(movie);
          else viewMovie(movie);
        }} />;
      case "detail":
        return <MovieDetail movie={screen.movie} actions={actions} note={note} onBack={previous}
          onChangeNote={(text) => setDraft(text === savedNote ? null : { text, base: draft?.base ?? savedNote })}
          onSaveNote={() => noteConflict ? setPending("saveNote") : saveNote()}
          onRemove={() => transition(() => remove(screen.movie))} />;
      case "ranking": {
        // A comparison's range belongs to one order and set of reaction groups.
        const order = JSON.stringify(library.ranked.map(id => [id, library.reactions[id]]));
        return <Ranking key={order} movie={screen.movie} library={library} onBack={previous}
          onComplete={(reaction, position) => complete(screen.movie, reaction, position)} />;
      }
      case "sample":
        return <SampleProfile sample={screen.sample} actions={actions} />;
      case "share":
        return <ShareRankings library={library} />;
      case "restore":
      case "reset":
        return <SheetBody title={t(screen.type === "reset" ? "confirmClear" : "confirmRestore")}>
          <p>{screen.type === "reset" ? t("clearWarning") : t("restoreSummary", {
            ranked: screen.library.ranked.length, saved: screen.library.watchlist.length,
            notes: Object.keys(screen.library.notes).length,
          })}</p>
          <div className="detail-actions">
            <button className="button secondary" onClick={close}>{t("cancel")}</button>
            <button className="button destructive" onClick={() =>
              replaceLibrary(screen.type === "reset" ? emptyLibrary() : screen.library, screen.type === "reset")}>
              {t(screen.type === "reset" ? "startFresh" : "restoreButton")}
            </button>
          </div>
        </SheetBody>;
    }
  }

  return (
    <>
      <a className="skip-link" href="#main" onClick={(event) => {
        event.preventDefault();
        document.getElementById("main")?.focus();
      }}>{t("skip")}</a>
      <header className="app-header">
        <div className="bar">
          <a className="brand" href="#discover" aria-label={t("home")}>
            <img src="/icons/icon-192.png" width="34" height="34" alt="" />
            Lumi
          </a>
          <Navigation active={view} />
          <div className="tools">
            <button className="icon-button search-trigger" aria-label={t("search")} onClick={() => search()}>
              <Search size={22} />
            </button>
            <button className="button primary" onClick={openRank}><Plus size={19} />{t("rankMovie")}</button>
          </div>
        </div>
      </header>
      <main id="main" tabIndex={-1} className={"view " + view}>
        {unsaved && <p role="alert" className="warning">{t("storageError")}</p>}
        {view === "profile" ?
          <Profile actions={actions} onReset={() => push({ type: "reset" })}
            onRestore={(backup) => push({ type: "restore", library: backup })} /> :
          view === "friends" ?
            <Friends hash={hash} actions={actions} onShare={openShare} onSample={(sample) => push({ type: "sample", sample })} onRank={openRank} /> :
            <Collections key={view} view={view} actions={actions} onShare={openShare}
              onSearch={() => search()} onRank={openRank} />}
        <footer className="page-footer">
          <a href="/privacy.html">{t("privacy")}</a>
          <a href="/support.html">{t("help")}</a>
        </footer>
      </main>
      <Navigation active={view} mobile />
      <Sheet screen={screen?.type ?? ""} onClose={close}>
        {renderSheet()}
      </Sheet>
      <Toaster position="bottom-center" visibleToasts={1} offset={20}
        mobileOffset={{ bottom: "calc(84px + env(safe-area-inset-bottom, 0px))", left: 16, right: 16 }} />
    </>
  );
}

export default function App() {
  return <LocaleProvider><AccountProvider><AccountApp /></AccountProvider></LocaleProvider>;
}

function AccountApp() {
  const { user, errorCode } = useAccount();
  useEffect(() => { toast.dismiss(); }, [user?.uid]);
  if (user && errorCode === "erasure_pending") return <main className="view profile"><Account /></main>;
  return <Lumi key={user?.uid ?? "guest"} />;
}
