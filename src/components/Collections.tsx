import { browseFilms, filmLanguages, indianIds, languageList } from "../lib/catalog";
import { languageName } from "../lib/film-languages";
import { RecentReleases } from "./Streaming";
import { useMemo, useRef, useState } from "react";
import { ArrowDown, ArrowRight, ArrowUp, ArrowUpDown, ChevronDown, Clock3, RefreshCw, Share2 } from "lucide-react";
import { useLocale } from "../lib/i18n";
import { discoverCatalog, getRecommendations, insertRanking } from "../lib/library";
import { getMovie, movies, type Movie } from "../lib/movies";
import { savedReleases } from "../lib/releases";
import { Empty, lookup, meta, MovieRow, Poster, Save, type Actions } from "./Common";

const catalogFilms = browseFilms(movies);
const pageSize = 36;
const firstSuggestions = ["la-la-land", "dune-part-two", "parasite"];

function Starter({ actions }: { actions: Actions }) {
  const { t } = useLocale();
  const { ranked, watchlist } = actions.library;
  const [offset, setOffset] = useState(0);
  const choices = lookup([...new Set([...firstSuggestions, ...movies.map((movie) => movie.id)])])
    .filter(({ id }) => !ranked.includes(id) && !watchlist.includes(id));
  const personal = ranked.length >= 3;
  const trio = personal ? lookup(ranked.slice(0, 3))
    : Array.from({ length: Math.min(3, choices.length) }, (_, i) => choices[(i + offset) % choices.length]);
  if (!trio.length) return <h1>{t("discover")}</h1>;
  return (
    <section className="starter">
      <div className="starter-heading">
        <div>
          <h1>{t(personal ? "yourTop" : "starter")}</h1>
          {personal ? <a className="text-button" href="#rankings">{t("viewRankings")}</a>
            : <p>{t(ranked.length ? "continueStarter" : "starterHint")}</p>}
        </div>
        {!personal && choices.length > 3 && (
          <button className="icon-button shuffle" aria-label={t("shuffle")} onClick={() => setOffset(offset + 3)}>
            <RefreshCw size={19} /><span>{t("shuffle")}</span>
          </button>
        )}
      </div>
      <div className="movie-trio" aria-live="polite">
        {trio.map((movie, index) => (
          <button key={movie.id} aria-label={t(personal ? "viewTitle" : "rankTitle", { movie: (personal ? "#" + (index + 1) + " " : "") + movie.title })}
            onClick={() => personal ? actions.viewMovie(movie) : actions.rank(movie)}>
            <Poster movie={movie} />
            <span>{personal && "#" + (index + 1) + " "}{movie.title}</span>
          </button>
        ))}
      </div>
    </section>
  );
}

function MovieCard({ movie, actions }: { movie: Movie; actions: Actions }) {
  const { t, language } = useLocale();
  const subtitle = [meta(movie), languageList(movie.id, language)].filter(Boolean).join(" · ");
  return (
    <article className="movie-card">
      <button className="movie-open" onClick={() => actions.viewMovie(movie)}
        aria-label={t("viewTitle", { movie: [movie.title, subtitle].filter(Boolean).join(" ") })}>
        <Poster movie={movie} />
        <strong className="movie-name">{movie.title}</strong>{" "}
        <small>{subtitle}</small>
      </button>
      <Save movie={movie} actions={actions} />
    </article>
  );
}

type Surface = "discover" | "watchlist" | "rankings";
export function Collections({ actions, view, onShare, onSearch, onRank }: {
  actions: Actions; view: Surface; onShare: () => void; onSearch: () => void; onRank: () => void;
}) {
  const { t, language, genreName } = useLocale();
  const { library } = actions;
  const [recent, setRecent] = useState(false);
  const recentButton = useRef<HTMLButtonElement>(null);
  const [genre, setGenre] = useState("");
  const [region, setRegion] = useState(false);
  const [filmLanguage, setFilmLanguage] = useState("");
  const [limit, setLimit] = useState(pageSize);
  const [duration, setDuration] = useState(0);
  const [sort, setSort] = useState("default");
  const isRanked = view === "rankings";
  const discover = view === "discover";
  // Keep the grid stable while browsing. New bookmarks stay in place for undo
  // until the next visit. Ranking a title still updates personal picks immediately.
  function candidates(fresh?: Movie[]) {
    return discover ? discoverCatalog(library.watchlist, fresh ?? savedReleases(language), catalogFilms) : [];
  }
  const [catalog, setCatalog] = useState(candidates);
  const forYou = library.ranked.some((id) => library.reactions[id] === "liked" && (getMovie(id)?.genres.length || getMovie(id)?.director));
  const list = useMemo(() => discover ? catalog.filter(({ id }) => !library.ranked.includes(id))
    : lookup(isRanked ? library.ranked : library.watchlist), [discover, isRanked, library, catalog]);
  const inRegion = region ? list.filter(({ id }) => indianIds.has(id)) : list;
  const languages = [...new Set(inRegion.flatMap(({ id }) => filmLanguages(id)))].map((code) => ({
    code, name: languageName(code, language),
  })).sort((a, b) => a.name.localeCompare(b.name, language));
  if (filmLanguage && !languages.some(({ code }) => code === filmLanguage)) {
    languages.unshift({ code: filmLanguage, name: languageName(filmLanguage, language) });
  }
  const genres = [...new Set(inRegion.flatMap((movie) => movie.genres))].sort((a, b) =>
    genreName(a).localeCompare(genreName(b), language));
  if (genre && !genres.includes(genre)) genres.unshift(genre);
  const filtered = useMemo(() => {
    const matches = list.filter((movie) => (!region || indianIds.has(movie.id)) &&
      (!filmLanguage || filmLanguages(movie.id).includes(filmLanguage)) &&
      (!genre || movie.genres.includes(genre)) && (!duration || (movie.runtime > 0 && movie.runtime <= duration)));
    if (discover && sort === "default" && forYou) return getRecommendations(library, matches);
    if (discover && sort === "default" && library.ranked.length === 0) {
      // Put the three films in the header at the end of page one. They
      // remain easy to bookmark without taking up both first rows.
      const firstPage = matches.splice(0, pageSize);
      firstPage.sort((a, b) => Number(firstSuggestions.includes(a.id)) - Number(firstSuggestions.includes(b.id)));
      matches.unshift(...firstPage);
    }
    if (sort === "title") matches.sort((a, b) => a.title.localeCompare(b.title, language));
    if (sort === "shortest") matches.sort((a, b) => (a.runtime || Infinity) - (b.runtime || Infinity));
    if (sort === "newest") matches.sort((a, b) => b.year - a.year);
    if (sort === "default" && view === "watchlist") matches.reverse();
    return matches;
  }, [list, region, filmLanguage, genre, duration, discover, sort, forYou, library, language, view]);
  function changeRegion(india: boolean) {
    setRegion(india);
    setFilmLanguage("");
    setLimit(pageSize);
  }


  if (discover && recent) {
    return <RecentReleases actions={actions} onBack={(fresh) => {
      setCatalog(candidates(fresh));
      setRecent(false);
      requestAnimationFrame(() => recentButton.current?.focus());
    }} />;
  }

  function move(movie: Movie, index: number) {
    actions.update({ ...library, ranked: insertRanking(library.ranked, movie.id, index) });
  }
  return (
    <>
      {discover ? (
        <>
          <Starter actions={actions} />
          <div className="page-heading">
            <div className="title-row">
              <h2>{t(forYou && sort === "default" ? "forYou" : "picks")}</h2>
              <button ref={recentButton} className="text-button" onClick={() => setRecent(true)}>
                {t("recent")} <ArrowRight size={16} />
              </button>
            </div>
            {forYou && sort === "default" && <p>{t("forYouReason")}</p>}
          </div>
        </>
      ) : (
        <div className="page-heading">
          <div className="title-row">
            <h1>{t(isRanked ? "rankingsTitle" : "watchlist")}</h1>
            {isRanked && list.length > 0 && <button className="button secondary" onClick={onShare}>
              <Share2 size={17} /> {t("shareList")}
            </button>}
          </div>
          {list.length > 0 && <p>{isRanked ? t("howRankingsWork") : t("savedCount", { count: list.length })}</p>}
        </div>
      )}
      {discover && !!list.length && (
        <div className="cinema-switch">
          <button aria-pressed={!region} onClick={() => changeRegion(false)}>{t("allFilms")}</button>
          <button aria-pressed={region} onClick={() => changeRegion(true)}>{t("indianCinema")}</button>
          <small role="status">{t("filmCount", { count: filtered.length.toLocaleString(language) })}</small>
        </div>
      )}
      {list.length > 0 && (
        <div className="filters" role="group" aria-label={t("filter")} onChange={() => setLimit(pageSize)}>
          {!!languages.length && <label className={filmLanguage ? "filtered" : ""}>
            <span aria-hidden="true">{filmLanguage ? languageName(filmLanguage, language) : t("language")}</span>
            <select aria-label={t("filmLanguage")} value={filmLanguage} onChange={(event) => setFilmLanguage(event.target.value)}>
              <option value="">{t("allLanguages")}</option>
              {languages.map(({ code, name }) => <option key={code} value={code}>{name}</option>)}
            </select>
            <ChevronDown size={16} />
          </label>}
          <label className={genre ? "filtered" : ""}>
            <span aria-hidden="true">{genre ? genreName(genre) : t("genre")}</span>
            <select aria-label={t("genre")} value={genre} onChange={(event) => setGenre(event.target.value)}>
              <option value="">{t("allGenres")}</option>
              {genres.map((name) => <option key={name} value={name}>{genreName(name)}</option>)}
            </select>
            <ChevronDown size={16} />
          </label>
          <label className={duration ? "filtered" : ""}>
            <Clock3 size={16} />
            <span aria-hidden="true">{duration ? "≤ " + duration + " min" : t("runtime")}</span>
            <select aria-label={t("runtime")} value={duration} onChange={(event) => setDuration(+event.target.value)}>
              <option value={0}>{t("anyLength")}</option>
              {[105, 120, 150, 180].map((minutes) =>
                <option key={minutes} value={minutes}>{t("maxMinutes", { minutes })}</option>)}
            </select>
            <ChevronDown size={16} />
          </label>
          {!isRanked && <label className={"sort " + (sort !== "default" ? "filtered" : "")}>
            <ArrowUpDown size={18} />
            <select value={sort} aria-label={t("sortBy")} onChange={(event) => setSort(event.target.value)}>
              <option value="default">{t(discover ? "recommended" : "recentlySaved")}</option>
              <option value="title">{t("alphabetical")}</option>
              <option value="shortest">{t("shortest")}</option>
              <option value="newest">{t("newest")}</option>
            </select>
          </label>}
        </div>
      )}
      {!list.length ? (
        <Empty title={t(discover ? "catalogComplete" : isRanked ? "emptyRankings" : "emptyWatchlist")}
          text={discover ? "" : t(isRanked ? "emptyRankingsHint" : "emptyWatchlistHint")}
          action={t(isRanked ? "rankMovie" : "search")} onAction={isRanked ? onRank : onSearch} />
      ) : !filtered.length ? (
        <Empty title={t("noMatches")} text={t("noMatchesTip")} action={t("clearFilters")}
          onAction={() => { setGenre(""); setDuration(0); setFilmLanguage(""); setLimit(pageSize); }} />
      ) : isRanked ? (
        <ol className="row-list rankings">
          {filtered.map((movie) => {
            const index = library.ranked.indexOf(movie.id);
            const reaction = library.reactions[movie.id];
            const canMove = (offset: number) => {
              const other = library.ranked[index + offset];
              return other && reaction === library.reactions[other] && !genre && !duration && !filmLanguage;
            };
            return (
              <li className="ranking-row" key={movie.id}>
                <MovieRow movie={movie} onOpen={actions.viewMovie} position={index + 1}
                  subtitle={[reaction && t(reaction), movie.year].filter(Boolean).join(" · ")}>
                  {(canMove(-1) || canMove(1)) && <div className="adjust">
                    <button className="icon-button" disabled={!canMove(-1)} onClick={() => move(movie, index - 1)}
                      aria-label={t("moveUp", { movie: movie.title })}><ArrowUp size={18} /></button>
                    <button className="icon-button" disabled={!canMove(1)} onClick={() => move(movie, index + 1)}
                      aria-label={t("moveDown", { movie: movie.title })}><ArrowDown size={18} /></button>
                  </div>}
                </MovieRow>
              </li>
            );
          })}
        </ol>
      ) : (
        <div className="library-grid">
          {filtered.slice(0, limit).map((movie) => <MovieCard key={movie.id} movie={movie} actions={actions} />)}
        </div>
      )}
      {!isRanked && filtered.length > limit && <button className="button secondary load-films"
        onClick={() => setLimit(limit + pageSize)}>{t("moreFilms")}</button>}
    </>
  );
}
