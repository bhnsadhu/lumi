import { canShareRankingLink, shareRankingLink } from "../lib/platform";
import { useEffect, useState } from "react";
import { Check, ChevronRight, Copy, Heart, Plus, Share2 } from "lucide-react";
import { compareTaste, type Library } from "../lib/library";
import { useLocale } from "../lib/i18n";
import { lookupMovies } from "../lib/movie-search";
import { getMovie, movies, wikidataId, type Movie } from "../lib/movies";
import { lookup, MovieRow, Save, SheetBody, type Actions } from "./Common";

const samples = [
  { id: "maya", name: "Maya Chen", initials: "MC", review: "reviewMaya", movie: "past-lives",
    ranked: ["aftersun", "past-lives", "parasite", "arrival", "whiplash"] },
  { id: "alex", name: "Alex Rivera", initials: "AR", review: "reviewAlex", movie: "dune-part-two",
    ranked: ["interstellar", "dune-part-two", "arrival", "parasite", "whiplash"] },
  { id: "sophie", name: "Sophie Park", initials: "SP", review: "reviewSophie", movie: "perfect-days",
    ranked: ["perfect-days", "the-grand-budapest-hotel", "aftersun", "parasite", "arrival"] },
] as const;
export type Sample = typeof samples[number];

function toggle(list: string[], id: string) {
  return list.includes(id) ? list.filter((item) => item !== id) : [...list, id];
}

function shareable(id: string) {
  return wikidataId.test(id) || movies.some((movie) => movie.id === id);
}

function SharedList({ actions, list }: { actions: Actions; list: Movie[] }) {
  const { t } = useLocale();
  const own = actions.library.ranked;
  const ids = list.map(({ id }) => id);
  const shared = ids.filter((id) => own.includes(id)).length;
  const percent = compareTaste(own, ids);
  return (
    <>
      <div className="comparison-summary">
        <strong>{t("sharedCount")} · {shared}</strong>
        <p>{percent === null ? t("needTwo") : t("agreement", { percent })}</p>
      </div>
      <div className="row-list">
        {list.map((movie, index) => (
          <MovieRow key={movie.id} position={index + 1} movie={movie} onOpen={actions.viewMovie}>
            <Save movie={movie} actions={actions} />
          </MovieRow>
        ))}
      </div>
    </>
  );
}

function FromLink({ actions, hash }: { actions: Actions; hash: string }) {
  const { t, language } = useLocale();
  const [list, setList] = useState<Movie[]>();
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const ids = hash.slice("#friends/".length).split(",");
    if (ids.length > 10 || ids.length !== new Set(ids).size || !ids.every(shareable)) {
      setList([]);
      return;
    }
    const controller = new AbortController();
    setList(undefined);
    lookupMovies(ids, language, controller.signal).then((results) => {
      if (!controller.signal.aborted) setList(results.length === ids.length ? results : []);
    }).catch(() => { if (!controller.signal.aborted) setList([]); });
    return () => controller.abort();
  }, [hash, language, attempt]);
  return (
    <section className="shared">
      <h2>{t("sharedRankings")}</h2>
      {!list ? <p role="status">{t("searching")}</p> : list.length ?
        <SharedList actions={actions} list={list} /> :
        <div role="status"><p>{t("invalidLink")}</p>
          <button className="text-button" onClick={() => setAttempt(attempt + 1)}>{t("retry")}</button>
        </div>}
    </section>
  );
}

function Follow({ sample, actions }: { sample: Sample; actions: Actions }) {
  const { t } = useLocale();
  const { library, update } = actions;
  const active = library.following.includes(sample.id);
  return <button className="button secondary" aria-pressed={active} onClick={() => update({
    ...library, following: toggle(library.following, sample.id),
  })}>
    {active ? <Check size={16} /> : <Plus size={16} />}{t(active ? "following" : "follow")}
  </button>;
}

export function SampleProfile({ actions, sample }: { actions: Actions; sample: Sample }) {
  const { t } = useLocale();
  return (
    <SheetBody title={sample.name}>
      <div className="title-row"><p>{t("sampleProfile")}</p><Follow actions={actions} sample={sample} /></div>
      <SharedList list={lookup([...sample.ranked])} actions={actions} />
    </SheetBody>
  );
}

export function Friends({ hash, actions, onShare, onSample, onRank }: {
  hash: string; actions: Actions; onShare: () => void; onSample: (sample: Sample) => void; onRank: () => void;
}) {
  const { t } = useLocale();
  const { library, update } = actions;
  const following = samples.filter((person) => library.following.includes(person.id));
  return (
    <>
      <h1>{t("friends")}</h1>
      {hash.startsWith("#friends/") && <FromLink key={hash} actions={actions} hash={hash} />}
      <section className="tinted compare-invite">
        <h2>{t("compareTitle")}</h2>
        <p>{t("compareHint")}</p>
        {library.ranked.length ? <button className="button primary" onClick={onShare}>
          <Share2 size={18} /> {t("shareList")}
        </button> : <button className="button primary" onClick={onRank}>{t("rankMovie")}</button>}
      </section>
      <details className="examples">
        <summary>{t("example")}</summary>
      <section className="samples">
        <h2>{t("samples")}</h2><p>{t("samplesHint")}</p>
        {samples.map((sample) => (
          <div key={sample.id} className="person-row">
            <button className="person" onClick={() => onSample(sample)}>
              <span aria-hidden="true" className={"avatar " + sample.id}>{sample.initials}</span>
              {sample.name}<ChevronRight size={17} />
            </button>
            <Follow sample={sample} actions={actions} />
          </div>
        ))}
      </section>
      {following.length > 0 && <section className="feed">
        <h2>{t("sampleFeed")}</h2>
        {following.map((sample) => {
          const movie = getMovie(sample.movie)!;
          const liked = library.likes.includes(sample.id);
          return (
            <article key={sample.id}>
              <MovieRow movie={movie} onOpen={actions.viewMovie}>
                <Save movie={movie} actions={actions} />
              </MovieRow>
              <p><strong>{sample.name}</strong> {t(sample.review)}</p>
              <button className="text-button" aria-pressed={liked}
                onClick={() => update({ ...library, likes: toggle(library.likes, sample.id) })}>
                <Heart size={18} fill={liked ? "currentColor" : "none"} /> {t(liked ? "likedReview" : "like")}
              </button>
            </article>
          );
        })}
      </section>}
      </details>
    </>
  );
}

export function ShareRankings({ library }: { library: Library }) {
  const { t } = useLocale();
  const [status, setStatus] = useState<"copied" | "copyManually">();
  const ids = library.ranked.filter(shareable).slice(0, 10);
  const base = location.protocol === "capacitor:" ? "https://lumi.bhanusadhu.com" : location.origin;
  const url = base + "/#friends/" + ids.join(",");
  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setStatus("copied");
    } catch {
      setStatus("copyManually");
    }
  }
  async function share() {
    try {
      await shareRankingLink(url, t("shareTitle"));
    } catch (error) {
      if (!(error instanceof DOMException && error.name === "AbortError")) setStatus("copyManually");
    }
  }
  return (
    <SheetBody title={t("shareList")}>
      {library.ranked.some((id) => !shareable(id)) && <p>{t("publicTitles")}</p>}
      {ids.length > 0 && <>
        <p>{t("shareHint")}</p>
        <ol className="share-list">{lookup(ids).map((movie) =>
          <li key={movie.id}>{movie.title}</li>
        )}</ol>
        <p>{t("linkExplanation")}</p>
        <div className="detail-actions">
          {canShareRankingLink() && <button className="button primary" onClick={share}>
            <Share2 size={18} />{t("share")}</button>}
          <button className="button secondary" onClick={copy}><Copy size={18} />{t("copyLink")}</button>
        </div>
        {status && <p role="status">{t(status)}</p>}
        {status === "copyManually" && <input className="link" readOnly value={url} aria-label={t("sharedLink")}
          onFocus={(event) => event.currentTarget.select()} />}
      </>}
    </SheetBody>
  );
}
