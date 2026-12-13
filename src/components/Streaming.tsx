import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowUpRight, ChevronDown, ChevronRight, ExternalLink } from "lucide-react";
import { useLocale } from "../lib/i18n";
import { getRecommendations, recommendationReason, type Library, type WatchSource } from "../lib/library";
import type { Movie } from "../lib/movies";
import { currentReleases, recentMovies, recentReleaseFallback } from "../lib/releases";
import { providers, providerLink, type ProviderId } from "../lib/streaming";
import { MovieRow, Save, SheetBody, type Actions } from "./Common";

export function ServicePicker({ selected, onSave, onBack }: {
  selected: ProviderId[];
  onSave: (services: ProviderId[]) => void;
  onBack?: () => void;
}) {
  const { t } = useLocale();
  const [services, setServices] = useState(selected);
  return (
    <SheetBody title={t("services")} onBack={onBack}>
      <p>{t("servicesHint")}</p>
      <div className="service-picker">
        {providers.map(({ id, name }) => (
          <label key={id}>
            <input type="checkbox" checked={services.includes(id)} onChange={(event) =>
              setServices(event.target.checked ? [...services, id] : services.filter((service) => service !== id))} />
            {name}
          </label>
        ))}
      </div>
      <div className="service-save">
        <button className="button primary" onClick={() => onSave(services)}>{t("saveServices")}</button>
      </div>
    </SheetBody>
  );
}

function preferred(library: Library) {
  return providers.filter(({ id }) => library.services?.includes(id));
}

export function ProfileServices({ actions }: { actions: Actions }) {
  const { t } = useLocale();
  const selected = preferred(actions.library);
  return <button className="profile-services" onClick={actions.editServices}>
    <span>{t("services")}</span>
    {!!selected.length && <small>{selected.map((service) => service.name).join(", ")}</small>}
    <ChevronRight size={19} />
  </button>;
}

export function WatchOptions({ movie, actions }: { movie: Movie; actions: Actions }) {
  const { t } = useLocale();
  const { library, editServices, update } = actions;
  const selected = preferred(library);
  const source = library.watchedOn?.[movie.id];
  return (
    <section className="watch-options">
      {library.ranked.includes(movie.id) && <label className="watched-on">
        {t("watchedOn")}
        <span>
          <select value={source || ""} onChange={(event) => {
            const watchedOn = { ...library.watchedOn };
            if (event.target.value) watchedOn[movie.id] = event.target.value as WatchSource;
            else delete watchedOn[movie.id];
            update({ ...library, watchedOn });
          }}>
            <option value="">{t("optional")}</option>
            <option value="cinema">{t("cinema")}</option>
            {[...selected, ...providers.filter(({ id }) => !library.services?.includes(id))]
              .map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
            <option value="other">{t("other")}</option>
          </select>
          <ChevronDown size={16} />
        </span>
      </label>}
      <div className="title-row">
        <h3>{t("watchOptions")}</h3>
        <button className="text-button" onClick={editServices}>
          {t(selected.length ? "editServices" : "chooseServices")} <ChevronRight size={16} />
        </button>
      </div>
      {!!selected.length && <>
        <div className="service-links">
          {selected.map(({ id, name }) => {
            const link = providerLink(movie, id);
            return <a key={id} href={link.url} className="button secondary" target="_blank" rel="noreferrer">
              {t(link.kind === "title" ? "checkProvider" : link.kind === "search" ? "searchProvider" : "openProvider", { name })}
              <ExternalLink size={15} />
            </a>;
          })}
        </div>
        <p>{t("providerTerms")}</p>
      </>}
    </section>
  );
}

export function Reason({ movie, library }: { movie: Movie; library: Library }) {
  const { t, genreName } = useLocale();
  if (library.ranked.includes(movie.id)) return null;
  const reason = recommendationReason(library, movie);
  if (!reason) return null;
  return <p className="reason">{t(reason.genre ? "likedGenre" : "likedDirector", {
    genre: genreName(reason.genre), movie: reason.movie.title,
  })}</p>;
}

export function RecentReleases({ actions, onBack }: { actions: Actions; onBack: (fresh?: Movie[]) => void }) {
  const { t, language } = useLocale();
  const heading = useRef<HTMLHeadingElement>(null);
  const [attempt, setAttempt] = useState(0);
  const [titles, setTitles] = useState<Movie[]>([]);
  const [loading, setLoading] = useState(true);
  const [offline, setOffline] = useState(false);
  useEffect(() => {
    window.scrollTo(0, 0);
    heading.current?.focus({ preventScroll: true });
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    let pending = false;
    async function refresh() {
      // Focus, visibility and Capacitor resume may arrive together. The request
      // cache also applies its normal ten-minute lifetime and provider backoff.
      if (document.visibilityState !== "visible") return;
      setTitles(currentReleases);
      if (pending) return;
      pending = true;
      setOffline(false);
      setLoading(true);
      try {
        const results = await recentMovies(language, controller.signal);
        if (!controller.signal.aborted) setTitles(results);
      } catch {
        if (!controller.signal.aborted) setOffline(true);
      } finally {
        pending = false;
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    setTitles(recentReleaseFallback(language));
    void refresh();
    const options = { signal: controller.signal };
    document.addEventListener("visibilitychange", refresh, options);
    document.addEventListener("resume", refresh, options);
    window.addEventListener("focus", refresh, options);
    window.addEventListener("pageshow", refresh, options);
    window.addEventListener("online", refresh, options);
    return () => controller.abort();
  }, [language, attempt]);

  const { library } = actions;
  const month = new Intl.DateTimeFormat(language, { month: "short", timeZone: "UTC" });
  const linked = preferred(library).filter((provider) => provider.newReleasesUrl);
  const matched = (movie: Movie) => recommendationReason(library, movie);
  const unseen = titles.filter((movie) => !library.ranked.includes(movie.id));
  const recent = unseen.some(matched) ? getRecommendations(library, unseen) : unseen;
  return (
    <section className="new-releases">
      <div className="title-row">
        <h1 ref={heading} tabIndex={-1}>{t("recent")}</h1>
        <button className="text-button"
          onClick={() => onBack(loading || offline ? undefined : currentReleases(titles))}>
          <ArrowLeft size={16} />{t("backToPicks")}
        </button>
      </div>
      <p>{t("releaseRange")}</p>
      {linked.length > 0 && <div className="service-links">
        {linked.map(({ id, name, newReleasesUrl }) =>
          <a key={id} className="button secondary" href={newReleasesUrl} target="_blank" rel="noreferrer">
            {t("providerNew", { name })} <ArrowUpRight size={16} />
          </a>
        )}
      </div>}
      <button className="text-button" onClick={actions.editServices}>
        {t(library.services?.length ? "editServices" : "chooseServices")} <ChevronRight size={16} />
      </button>
      {offline && <div role="status">
        <p>{t(recent.length ? "recentOffline" : "recentError")}</p>
        <button className="text-button" onClick={() => setAttempt(attempt + 1)}>{t("retry")}</button>
      </div>}
      {loading && <p role="status">{t("recentLoading")}</p>}
      {!loading && !offline && !recent.length && <p role="status">{t("recentEmpty")}</p>}
      {!!recent.length && <div className="row-list">
        {recent.map((movie) => {
          const date = movie.releaseDate ? new Date(movie.releaseDate) : null;
          return (
            <div key={movie.id} className="release">
              <MovieRow movie={movie} onOpen={actions.viewMovie}
                leading={date && <time dateTime={movie.releaseDate}>
                  <span>{month.format(date)}</span><strong>{date.getUTCDate()}</strong>
                </time>}
                subtitle={[movie.year, movie.director].filter(Boolean).join(" · ")}>
                <Save movie={movie} actions={actions} />
              </MovieRow>
              <Reason movie={movie} library={library} />
            </div>
          );
        })}
      </div>}
    </section>
  );
}
