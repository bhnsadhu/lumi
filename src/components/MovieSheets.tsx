import { getArt, posterGallery } from "../lib/artwork";
import { normalizeSearch as normalize } from "../lib/film-languages";
import { filmIndex, languageList, matchFilms } from "../lib/catalog";
import { Reason, WatchOptions } from "./Streaming";
import { useEffect, useMemo, useRef, useState } from "react";
import { Bookmark, Check, ChevronRight, ExternalLink, Globe, ListOrdered, Plus, Search, X } from "lucide-react";
import { useLocale } from "../lib/i18n";
import { type Library } from "../lib/library";
import { onlineSearchEnabled, searchMovies } from "../lib/movie-search";
import { savedReleases } from "../lib/releases";
import { genres, movies, registerMovie, type Movie } from "../lib/movies";
import { synopses } from "../lib/synopses";
import { lookup, meta, MovieRow, Poster, SheetBody, type Actions } from "./Common";

type SearchState = {
  query: string;
  language: string;
  results: Movie[];
  error?: boolean;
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
  const [request, setRequest] = useState<{ term: string; language: string }>();
  const term = query.trim();
  const [limit, setLimit] = useState(24);
  const canSearch = onlineSearchEnabled && term.length >= 2;
  const remote = request && request.term === term && request.language === language;
  useEffect(() => {
    if (!request || !remote) return;
    const controller = new AbortController();
    void searchMovies(request.term, request.language, controller.signal).then(
      (results) => {
        if (!controller.signal.aborted) setOnline({ query: request.term, language: request.language, results });
      },
      () => {
        if (!controller.signal.aborted) setOnline({ query: request.term, language: request.language, results: [], error: true });
      },
    );
    return () => controller.abort();
  }, [request, remote]);

  const result = remote && online?.query === term && online.language === language ? online : undefined;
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
  const matching = useMemo(() => matchFilms(local, query, language, genreName), [local, query, language, genreName]);
  const shown = matching.slice(0, limit);
  const matchedIds = new Set(matching.map(({ id }) => id));
  for (const candidate of result?.results || []) {
    if (!matchedIds.has(candidate.id) && !shown.some((movie) => movie.id === candidate.id ||
      (normalize(movie.title) === normalize(candidate.title) && movie.year === candidate.year))) {
      shown.push(candidate);
    }
  }
  const total = shown.length + Math.max(0, matching.length - limit);
  const loading = remote && !result;
  function change(value: string) {
    setRequest(undefined);
    setOnline(undefined);
    setLimit(24);
    onQuery(value);
  }
  return (
    <SheetBody title={t(forRanking ? "rankMovie" : "search")}>
      <form className="search-box" onSubmit={(event) => {
        event.preventDefault();
        if (!canSearch || loading || (result && !result.error)) return;
        input.current?.blur();
        setOnline(undefined);
        setRequest({ term, language });
      }}>
        <div className="search-field">
          <Search size={20} />
          <input ref={input} data-focus aria-label={t("search")} placeholder={t("searchPrompt")}
            value={query} onChange={(event) => change(event.target.value)} autoComplete="off"
            aria-describedby={canSearch && (!remote || result?.error) ? "search-disclosure" : undefined}
            autoCapitalize="none" spellCheck={false} enterKeyHint="search" maxLength={160} />
          {query && <button type="button" className="icon-button" aria-label={t("clearSearch")}
            onClick={() => { change(""); input.current?.focus(); }}><X size={18} /></button>}
        </div>
        {canSearch && (!remote || result?.error) && <>
          <button className="text-button online-search" type="submit" aria-describedby="search-disclosure">
            <Globe size={17} /> {t(result?.error ? "retry" : "searchOnline")}
          </button>
          <small id="search-disclosure">{t("searchNotice")}</small>
        </>}
      </form>
      <div className="search-feedback" role="status">
        {loading ? t("searching") : result?.error ? t("searchUnavailable") :
          !term ? t(forRanking ? "rankHint" : "searchHint") :
            shown.length ? t("searchResults") + " (" + total + ")" :
              result ? t("noSearchResults", { query: term }) : t("noLocalResults")}
      </div>
      <button className="text-button manual-link" onClick={onManual}>
        <Plus size={17} /> {t("addMovie")}
      </button>
      <div className="row-list">
        {shown.map((movie) => (
          <MovieRow key={movie.id} movie={movie} subtitle={[movie.year, languageList(movie.id, language), movie.director].filter(Boolean).join(" · ")}
            onOpen={() => onPick(registerMovie(movie))}>
            {library.ranked.includes(movie.id) ? <small>{t("ranked")}</small>
              : library.watchlist.includes(movie.id) ? <Bookmark size={19} /> : <ChevronRight size={18} />}
          </MovieRow>
        ))}
      </div>
      {matching.length > limit && <button className="button secondary load-films" onClick={() => setLimit(limit + 24)}>
        {t("moreResults")}
      </button>}
      {!shown.length && !loading && <button className="button secondary" onClick={() => change("")}>
        {t("clearSearch")}
      </button>}
    </SheetBody>
  );
}

export function ManualMovie({ query, onBack, onPick }: {
  query: string; onBack: () => void; onPick: (movie: Movie) => void;
}) {
  const { t, genreName } = useLocale();
  const [title, setTitle] = useState(query.trim());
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
  const description = language !== "en" ? synopses[language][movie.id] ?? movie.description : movie.description;
  const reaction = library.reactions[movie.id];
  const languages = languageList(movie.id, language);
  const art = getArt(movie.id);
  const gallery = posterGallery(movie.id);
  return (
    <SheetBody title={movie.title} onBack={onBack}>
      <div className="film-detail">
        <Poster movie={movie} />
        <div>
          <strong>{meta(movie)}</strong>
          {movie.director && <p>{movie.director}</p>}
          {movie.genres.length > 0 && <p>{movie.genres.map(genreName).join(" · ")}</p>}
          {languages && <p>{languages}</p>}
          {index >= 0 && <strong className="personal-rank">{t("yourRank", { number: index + 1 })}
            {reaction && " · " + t(reaction)}</strong>}
          {!art && gallery && <a className="text-button" target="_blank" rel="noreferrer" href={gallery}>
            {t("openPosters")} <ExternalLink size={15} />
          </a>}
          {movie.source && <a className="text-button" target="_blank" rel="noreferrer" href={movie.source}>
            {t("movieSource")} <ExternalLink size={15} />
          </a>}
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
      {description && <p className="synopsis">{description}</p>}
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
