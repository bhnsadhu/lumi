import { bundledId, galleryId, getArt, posterGallery, tmdbLinkId, tmdbMoviePage } from "../lib/artwork";
import { languageName } from "../lib/film-languages";
import { filmIndex, languageList, matchFilms } from "../lib/catalog";
import { Reason, WatchOptions } from "./Streaming";
import { useEffect, useMemo, useRef, useState } from "react";
import { Bookmark, Check, ChevronRight, ExternalLink, ListOrdered, Play, Plus, Search, X } from "lucide-react";
import { useLocale } from "../lib/i18n";
import { type Library } from "../lib/library";
import { linkPattern, onlineSearchEnabled, searchMovies } from "../lib/movie-search";
import { savedReleases } from "../lib/releases";
import { formatRuntime, genres, isReleaseDate, movies, registerMovie, type Movie } from "../lib/movies";
import { synopses } from "../lib/synopses";
import { lookupTmdb, searchTmdb, tmdbEnabled, tmdbImage, useTmdbFilm, type TmdbFilm } from "../lib/tmdb";
import { lookup, MovieRow, Poster, SheetBody, type Actions } from "./Common";

type SearchState = {
  query: string;
  language: string;
  provider: "tmdb" | "wikidata";
  results: Movie[];
  page: number;
  more: boolean;
  status: "loading" | "done" | "error";
};

export function SearchMovies({ library, forRanking, query, onQuery, onPick, onManual }: {
  library: Library;
  forRanking: boolean;
  query: string;
  onQuery: (text: string) => void;
  onPick: (movie: Movie) => void;
  onManual: () => void;
}) {
  const { t, language, genreName } = useLocale();
  const input = useRef<HTMLInputElement>(null);
  const [online, setOnline] = useState<SearchState>();
  const request = useRef<AbortController | null>(null);
  const term = query.trim();
  const [limit, setLimit] = useState(24);
  const linked = tmdbLinkId(term);
  const isURL = linkPattern.test(term);
  const canSearch = onlineSearchEnabled && term.length >= 2 && (!isURL || !!linked);
  const result = online?.query === term && online.language === language ? online : undefined;
  const loading = result?.status === "loading";
  const failed = result?.status === "error";
  useEffect(() => () => request.current?.abort(), [term, language]);

  async function search(provider: SearchState["provider"], append = false) {
    if (!showProviders || (provider === "tmdb" && !tmdbEnabled)) return;
    if (loading && result.provider === provider) return;
    if (append && (!result?.more || result.provider !== provider)) return;
    input.current?.blur();
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    const previous = append && result ? result
      : { provider, query: term, language, results: [], page: 0, more: false };
    const page = previous.page + 1;
    setOnline({ ...previous, status: "loading" });
    try {
      const batch = provider === "wikidata"
        ? { movies: await searchMovies(term, language, controller.signal), more: false }
        : linked
          ? { movies: await lookupTmdb(["tmdb-" + linked], language, controller.signal), more: false }
          : await searchTmdb(term, language, page, controller.signal);
      if (controller.signal.aborted) return;
      // Both providers resolve known films to their Lumi IDs. Titles and years can coincide.
      const unique = new Map([...previous.results, ...batch.movies].map((movie) => [movie.id, movie]));
      setOnline({ ...previous, results: [...unique.values()], page, more: batch.more && page < 10, status: "done" });
    } catch {
      if (!controller.signal.aborted) setOnline({ ...previous, status: "error" });
    }
  }

  // Reuse public records from New releases without a network request or a search history.
  const recent = useMemo(() => savedReleases(language), [language]);
  const local = useMemo(() => {
    const items = new Map<string, Movie>();
    for (const movie of [...movies, ...lookup([...library.ranked, ...library.watchlist, ...Object.keys(library.notes)]),
      ...recent, ...filmIndex.values()]) {
      if (!items.has(movie.id)) items.set(movie.id, movie);
    }
    return [...items.values()];
  }, [library, recent]);
  const matching = useMemo(() => {
    if (!linked) return isURL ? [] : matchFilms(local, query, language, genreName);
    const known = bundledId(linked);
    return local.filter(({ id }) => known ? id === known : id === "tmdb-" + linked || galleryId(id) === linked);
  }, [local, query, language, genreName, linked, isURL]);
  const showProviders = canSearch && !(linked && matching.length);
  const searchOnSite = !tmdbEnabled && !isURL;
  const notice = linked ? (tmdbEnabled ? "tmdbIdNotice" : "movieIdNotice")
    : (tmdbEnabled ? "providerNotice" : "searchNotice");
  const remoteIds = new Set(result?.results.map(({ id }) => id));
  const remaining = remoteIds.size ? matching.filter((movie) => !remoteIds.has(movie.id)) : matching;
  function feedback() {
    if (!term) return t(forRanking ? "rankHint" : "searchHint");
    if (result?.page) {
      const source = result.provider === "tmdb" ? "TMDB" : "Wikidata";
      return remoteIds.size ? `${source} (${remoteIds.size})` : source + " · " + t("noSearchResults", { query: linked ? "TMDB #" + linked : term });
    }
    if (loading) return t("searching");
    if (failed) return t(result.provider === "tmdb" ? "tmdbUnavailable" : "searchUnavailable");
    return matching.length ? t("searchResults") + " (" + matching.length + ")" : t("noLocalResults");
  }
  function change(value: string) {
    request.current?.abort();
    setOnline(undefined);
    setLimit(24);
    input.current?.closest(".dialog-body")?.scrollTo(0, 0);
    onQuery(value);
  }
  function row(movie: Movie) {
    return <MovieRow key={movie.id} movie={movie} subtitle={[movie.year, languageList(movie.id, language), movie.director].filter(Boolean).join(" · ")}
      onOpen={() => onPick(registerMovie(movie))}>
      {library.ranked.includes(movie.id) ? <small>{t("ranked")}</small>
        : library.watchlist.includes(movie.id) ? <Bookmark size={19} /> : <ChevronRight size={18} />}
    </MovieRow>;
  }
  return (
    <SheetBody title={t(forRanking ? "rankMovie" : "search")}>
      <form className="search-box" id="movie-search" onSubmit={(event) => {
        event.preventDefault();
        // In a build without TMDB, looking up a link on Wikidata takes an explicit tap.
        if (tmdbEnabled || !isURL) void search(tmdbEnabled ? "tmdb" : "wikidata");
      }}>
        <div className="search-field">
          <Search size={20} />
          <input ref={input} data-focus aria-label={t("search")} placeholder={t("searchPrompt")}
            value={query} onChange={(event) => change(event.target.value)} autoComplete="off"
            aria-describedby={showProviders ? "search-disclosure" : undefined}
            autoCapitalize="none" spellCheck={false} enterKeyHint="search" maxLength={160} />
          {query && <button type="button" className="icon-button" aria-label={t("clearSearch")}
            onClick={() => { change(""); input.current?.focus(); }}><X size={18} /></button>}
        </div>
      </form>
      {showProviders && <>
        <div className="search-providers">
          {tmdbEnabled && <button className="button primary" type="submit" form="movie-search" aria-describedby="search-disclosure"
            disabled={loading && result.provider === "tmdb"}>{t("searchTmdb")}</button>}
          <button className={tmdbEnabled ? "button secondary" : "button primary"} type="button" aria-describedby="search-disclosure"
            disabled={loading && result.provider === "wikidata"} onClick={() => void search("wikidata")}>
            {t(!tmdbEnabled && failed ? "retry" : "searchOnline")}
          </button>
          {searchOnSite && <a className="button secondary" target="_blank" rel="nofollow noreferrer" aria-describedby="search-disclosure"
            href={"https://www.themoviedb.org/search/movie?" + new URLSearchParams({ query: term })}>
            {t("searchTmdb")} <ExternalLink size={15} />
          </a>}
        </div>
        <small id="search-disclosure">{t(notice)}</small>
      </>}
      <div className="search-feedback" role="status">{feedback()}</div>
      <button className="text-button manual-link" onClick={onManual}>
        <Plus size={17} /> {t("addMovie")}
      </button>
      {!!result?.results.length && <div className="row-list">{result.results.map(row)}</div>}
      {result?.more && <>
        {failed && <p role="status">{t("moreTmdbFailed")}</p>}
        <button className="button secondary load-films" disabled={loading} onClick={() => void search("tmdb", true)}>
          {t(loading ? "searching" : failed ? "retry" : "moreTmdb")}
        </button>
      </>}
      {!!remaining.length && !!result?.page && <h3 className="local-matches">{t("localMatches")} ({remaining.length})</h3>}
      <div className="row-list">{remaining.slice(0, limit).map(row)}</div>
      {remaining.length > limit && <button className="button secondary load-films" onClick={() => setLimit(limit + 24)}>
        {t("moreResults")}
      </button>}
      {!remaining.length && !remoteIds.size && !loading && <button className="button secondary" onClick={() => change("")}>
        {t("clearSearch")}
      </button>}
    </SheetBody>
  );
}

export function ManualMovie({ query, onBack, onPick }: {
  query: string; onBack: () => void; onPick: (movie: Movie) => void;
}) {
  const { t, genreName } = useLocale();
  const [title, setTitle] = useState(linkPattern.test(query.trim()) ? "" : query.trim());
  return (
    <SheetBody title={t("addMovie")} onBack={onBack}>
      <p>{t("customHint")}</p>
      <form className="manual" onSubmit={(event) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        if (!title.trim()) return;
        const genre = String(form.get("genre") || "");
        onPick(registerMovie({
          id: "custom-" + crypto.randomUUID(), title: title.trim(), year: Number(form.get("year")),
          director: String(form.get("director") || "").trim(), runtime: Number(form.get("runtime")),
          genres: genre ? [genre] : [], description: "", poster: "",
        }));
      }}>
        <label>{t("addTitle")}
          <input required value={title} autoComplete="off" maxLength={160} data-focus
            onChange={(event) => setTitle(event.target.value)} />
        </label>
        <label>{t("year")}
          <input name="year" type="number" inputMode="numeric" min="1880" max={new Date().getFullYear() + 5} placeholder={t("optional")} />
        </label>
        <label>{t("director")}
          <input name="director" type="text" maxLength={120} placeholder={t("optional")} />
        </label>
        <label>{t("minutes")}
          <input name="runtime" type="number" inputMode="numeric" min="1" max="1440" placeholder={t("optional")} />
        </label>
        <label>{t("genre")}
          <select name="genre"><option value="">{t("optional")}</option>
            {genres.map((genre) => <option key={genre} value={genre}>{genreName(genre)}</option>)}
          </select>
        </label>
        <button className="button primary" disabled={!title.trim()}>{t("continue")}</button>
      </form>
    </SheetBody>
  );
}

const filmLabels = {
  en: { cast: "Cast", trailer: "Watch trailer" },
  es: { cast: "Reparto", trailer: "Ver tráiler" },
  fr: { cast: "Distribution", trailer: "Voir la bande-annonce" },
};

function FilmPreview({ film }: { film: TmdbFilm }) {
  const { language } = useLocale();
  const [failed, setFailed] = useState("");
  const src = tmdbImage(film.backdrop, "w780");
  const backdrop = src && src !== failed && <img key={src} className="tmdb-backdrop" alt="" src={src}
    loading="lazy" decoding="async" crossOrigin="anonymous" referrerPolicy="no-referrer" onError={() => setFailed(src)} />;
  if (!/^[\w-]{11}$/.test(film.trailer)) return backdrop || null;
  return <a className="tmdb-trailer" target="_blank" rel="noreferrer"
    href={`https://www.youtube.com/watch?v=${film.trailer}`}>
    {backdrop}
    <span><Play size={16} fill="currentColor" /> {filmLabels[language].trailer} <ExternalLink size={14} /></span>
  </a>;
}

export function MovieDetail({ movie, actions, onBack, onRemove, note, onChangeNote, onSaveNote }: {
  movie: Movie;
  actions: Actions;
  onBack?: () => void;
  onRemove: () => void;
  note: string;
  onChangeNote: (text: string) => void;
  onSaveNote: () => void;
}) {
  const { t, language, genreName } = useLocale();
  const { library } = actions;
  const index = library.ranked.indexOf(movie.id);
  const saved = library.watchlist.includes(movie.id);
  const film = useTmdbFilm(movie.id, language, true, true);
  const description = film?.overview || (language !== "en" && synopses[language][movie.id]) || movie.description;
  const date = movie.releaseDate || film?.releaseDate;
  const release = isReleaseDate(date)
    ? new Intl.DateTimeFormat(language, { dateStyle: "medium", timeZone: "UTC" }).format(new Date(date))
    : movie.year;
  const runtime = movie.runtime || film?.runtime;
  const director = movie.director || film?.director;
  const categories = movie.genres.length ? movie.genres : film?.genres;
  const reaction = library.reactions[movie.id];
  const languages = languageList(movie.id, language) || (film?.language && languageName(film.language, language));
  const art = getArt(movie.id);
  const tmdb = film ? `https://www.themoviedb.org/movie/${film.id}` : tmdbMoviePage(movie.id);
  const gallery = !film && posterGallery(movie.id);
  return (
    <SheetBody title={movie.title} onBack={onBack}>
      <div className="film-detail">
        <Poster movie={movie} />
        <div>
          <strong>{[release, runtime && formatRuntime(runtime)].filter(Boolean).join(" · ")}</strong>
          {director && <p><span className="sr-only">{t("director")}</span> {director}</p>}
          {!!categories?.length && <p>{categories.map(genreName).join(" · ")}</p>}
          {languages && <p>{languages}</p>}
          {index >= 0 && <strong className="personal-rank">{t("yourRank", { number: index + 1 })}
            {reaction && " · " + t(reaction)}</strong>}
        </div>
      </div>
      {art && <details className="art-credit">
        <summary>{t("seePoster")}</summary>
        <img alt={movie.title} src={art.src} />
        <small>
          <a href={art.source} target="_blank" rel="noreferrer">{art.credit}</a>
          {" · "}<a href={art.licenseURL} target="_blank" rel="noreferrer">{art.license}</a>
          {art.resized && <>{" · "}{t("resized")}</>}
        </small>
      </details>}
      <div className="detail-actions">
        <button className="button primary" onClick={() => actions.rank(movie)}>
          <ListOrdered size={19} /> {t(index >= 0 ? "rerank" : "seen")}
        </button>
        {index < 0 && <button className="button secondary" aria-pressed={saved} onClick={() => actions.toggleSave(movie)}>
          {saved ? <Check size={19} /> : <Bookmark size={19} />} {t(saved ? "saved" : "watchLater")}
        </button>}
      </div>
      <Reason library={library} movie={movie} />
      {film && <FilmPreview film={film} />}
      {description && <p className="synopsis">{description}</p>}
      {!!film?.cast.length && <p className="tmdb-cast">
        <strong>{filmLabels[language].cast}</strong> {new Intl.ListFormat(language).format(film.cast)}
      </p>}
      {(gallery || tmdb || movie.source) && <div className="film-sources">
        {tmdb && <a className="text-button" target="_blank" rel="noreferrer" href={tmdb}>
          {t("openTmdb")} <ExternalLink size={15} />
        </a>}
        {gallery && <a className="text-button" target="_blank" rel="noreferrer" href={gallery}>
          {t("openPosters")} <ExternalLink size={15} />
        </a>}
        {movie.source && movie.source !== tmdb && <a className="text-button" target="_blank" rel="noreferrer" href={movie.source}>
          {tmdb ? "Wikidata" : t("movieSource")} <ExternalLink size={15} />
        </a>}
      </div>}
      <WatchOptions movie={movie} actions={actions} />
      <div className="film-notes">
        <label htmlFor="note">{t("privateNote")}</label>
        <textarea id="note" value={note} onChange={(event) => onChangeNote(event.target.value)}
          maxLength={4000} rows={3} placeholder={t("notePrompt")} />
        <div>
          <small>{note.length} / 4000</small>
          <button className="text-button" disabled={note === (library.notes[movie.id] || "")} onClick={onSaveNote}>
            {t(!note && library.notes[movie.id] ? "removeNote" : "saveNote")}
          </button>
        </div>
      </div>
      {index >= 0 && <button className="text-button danger" onClick={onRemove}>{t("removeRanking")}</button>}
    </SheetBody>
  );
}
