import { useState } from "react";
import { Frown, Meh, Smile, Undo2 } from "lucide-react";
import { useLocale } from "../lib/i18n";
import { compareNext, midpoint, rankingRange, reactions, type Library, type Range, type Reaction } from "../lib/library";
import { getMovie, type Movie } from "../lib/movies";
import { meta, Poster, SheetBody } from "./Common";

const faces = { liked: Smile, okay: Meh, disliked: Frown };

export function Ranking({ movie, library, onComplete, onBack }: {
  movie: Movie;
  library: Library;
  onComplete: (reaction: Reaction, position: number) => void;
  onBack?: () => void;
}) {
  const { t } = useLocale();
  const [session, setSession] = useState<{ reaction: Reaction; history: Range[] }>();
  function advance(reaction: Reaction, next: Range) {
    if (next.low === next.high) {
      onComplete(reaction, next.low);
    } else {
      setSession({ reaction, history: [...(session?.history ?? []), next] });
    }
  }

  const range = session?.history.at(-1);
  if (!session || !range) {
    return (
      <SheetBody title={t("reactionPrompt")} onBack={onBack}>
        <div className="rank-intro">
          <Poster movie={movie} eager />
          <h3>{movie.title}</h3>
          <p>{meta(movie, true)}</p>
        </div>
        <div className="reactions">
          {reactions.map((reaction) => {
            const Icon = faces[reaction];
            return <button key={reaction} className={reaction}
              aria-pressed={library.reactions[movie.id] === reaction}
              onClick={() => advance(reaction, rankingRange(library, movie.id, reaction))}>
              <Icon size={30} strokeWidth={1.7} />
              {t(reaction)}
            </button>;
          })}
        </div>
        <p className="fine-print">{t("howRankingsWork")}</p>
      </SheetBody>
    );
  }

  const middle = midpoint(range);
  const opponent = getMovie(library.ranked.filter((id) => id !== movie.id)[middle])!;
  function back() {
    setSession((current) => current && current.history.length > 1
      ? { ...current, history: current.history.slice(0, -1) } : undefined);
  }
  return (
    <SheetBody title={t("chooseFavorite")} onBack={back}>
      <div className="comparison-header">
        <span aria-live="polite" aria-atomic="true">
          {t("comparison", { number: session.history.length })}
          <span className="sr-only">{movie.title}, {opponent.title}</span>
        </span>
        <button className="text-button" onClick={() => setSession(undefined)}>{t("changedMind")}</button>
      </div>
      <div className="comparison">
        {[movie, opponent].map((candidate) =>
          <button key={candidate.id} className="compare-movie"
            aria-label={t("prefer", { movie: [candidate.title, meta(candidate)].filter(Boolean).join(" ") })}
            onClick={() => advance(session.reaction, compareNext(range, candidate.id === movie.id))}>
            <Poster movie={candidate} eager />
            <strong>{candidate.title}</strong>{" "}
            <small>{meta(candidate)}</small>
          </button>
        )}
      </div>
      <button className="button secondary too-close" onClick={() => onComplete(session.reaction, middle + 1)}>
        {t("tooClose", { movie: movie.title, other: opponent.title })}
      </button>
      {session.history.length > 1 && <button className="text-button undo" onClick={back}>
        <Undo2 size={18} /> {t("undo")}
      </button>}
    </SheetBody>
  );
}
