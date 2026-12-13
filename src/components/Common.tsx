import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { ArrowLeft, Bookmark, BookmarkCheck, ChevronRight, Film, X } from "lucide-react";
import { useLocale } from "../lib/i18n";
import { formatRuntime, getMovie, type Movie } from "../lib/movies";
import type { Library } from "../lib/library";

export interface Actions {
  library: Library;
  viewMovie: (movie: Movie) => void;
  rank: (movie: Movie) => void;
  toggleSave: (movie: Movie) => void;
  editServices: () => void;
  update: (library: Library) => void;
}

export function lookup(ids: string[]): Movie[] {
  return ids.map(getMovie).filter((movie): movie is Movie => !!movie);
}

export function meta(movie: Movie, includeDirector = false) {
  return [movie.year, movie.runtime && formatRuntime(movie.runtime), includeDirector && movie.director]
    .filter(Boolean).join(" · ");
}

export function Poster({ movie, eager = false }: { movie: Movie; eager?: boolean }) {
  const [failed, setFailed] = useState("");
  return !movie.poster || movie.poster === failed ? (
    <span className="poster poster-fallback" aria-hidden="true">
      <Film size={26} /><span>{movie.title}</span>
    </span>
  ) : (
    <img className="poster" src={movie.poster} alt="" loading={eager ? "eager" : "lazy"}
      onError={() => setFailed(movie.poster)} width="400" height="600" />
  );
}

export function Save({ movie, actions }: { movie: Movie; actions: Actions }) {
  const { t } = useLocale();
  const saved = actions.library.watchlist.includes(movie.id);
  const index = actions.library.ranked.indexOf(movie.id);
  if (index >= 0) return <span className="personal-rank">#{index + 1}</span>;
  return (
    <button className="icon-button save-button" aria-pressed={saved}
      aria-label={t(saved ? "unsaveTitle" : "saveTitle", { movie: movie.title })}
      onClick={() => actions.toggleSave(movie)}>
      {saved ? <BookmarkCheck size={21} /> : <Bookmark size={21} />}
    </button>
  );
}

export function MovieRow({ movie, onOpen, position, children, subtitle, leading }: {
  movie: Movie;
  onOpen: (movie: Movie) => void;
  position?: number;
  children?: ReactNode;
  subtitle?: string;
  leading?: ReactNode;
}) {
  const { t } = useLocale();
  return (
    <div className="movie-row">
      {position && <span className="position">{position}</span>}
      {leading}
      <button className="search-result"
        aria-label={t("viewTitle", { movie: [movie.title, subtitle ?? meta(movie)].filter(Boolean).join(" ") })}
        onClick={() => onOpen(movie)}>
        {!leading && <Poster movie={movie} />}
        <span className="row-info">
          <strong>{movie.title}</strong>{" "}
          <small>{subtitle ?? meta(movie)}</small>
        </span>
      </button>
      {children || <ChevronRight size={18} aria-hidden="true" />}
    </div>
  );
}

export function Empty({ title, text, action, onAction }: {
  title: string; text?: string; action: string; onAction: () => void;
}) {
  return (
    <div className="empty">
      <h2>{title}</h2>
      {text && <p>{text}</p>}
      <button className="button primary" onClick={onAction}>{action}</button>
    </div>
  );
}

export function Sheet({ children, onClose, screen }: {
  children: ReactNode;
  onClose: () => void;
  screen: string;
}) {
  const origin = useRef<HTMLElement | null>(null);
  const content = useRef<HTMLDivElement>(null);
  const open = !!screen;
  useLayoutEffect(() => {
    if (open) origin.current = document.activeElement as HTMLElement;
  }, [open]);
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!open || !viewport) return;
    const fitKeyboard = () => {
      content.current?.style.setProperty("--sheet-viewport-height", viewport.height + "px");
      content.current?.style.setProperty("--sheet-viewport-bottom",
        Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop) + "px");
    };
    fitKeyboard();
    viewport.addEventListener("resize", fitKeyboard);
    viewport.addEventListener("scroll", fitKeyboard);
    return () => {
      viewport.removeEventListener("resize", fitKeyboard);
      viewport.removeEventListener("scroll", fitKeyboard);
    };
  }, [open]);
  return (
    <Dialog.Root open={open} onOpenChange={(show) => !show && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="dialog-overlay" />
        <Dialog.Content ref={content} aria-describedby={undefined} className={"dialog-content " + screen}
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            (content.current?.querySelector<HTMLElement>("[data-focus]") || content.current)?.focus();
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            const target = origin.current?.isConnected ? origin.current :
              document.querySelector<HTMLElement>(".search-trigger");
            target?.focus({ preventScroll: true });
          }}>
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export function SheetBody({ title, onBack, children }: {
  title: string; onBack?: () => void; children: ReactNode;
}) {
  const { t } = useLocale();
  const heading = useRef<HTMLHeadingElement>(null);
  const body = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (body.current) body.current.scrollTop = 0;
    const target = body.current?.querySelector<HTMLElement>("[data-focus]") || heading.current;
    target?.focus({ preventScroll: true });
  }, [title]);
  return (
    <>
      <div className="dialog-header">
        {onBack && <button className="icon-button" aria-label={t("back")} onClick={onBack}><ArrowLeft size={22} /></button>}
        <Dialog.Title ref={heading} tabIndex={-1}>{title}</Dialog.Title>
        <Dialog.Close className="icon-button dialog-close" aria-label={t("close")}><X size={21} /></Dialog.Close>
      </div>
      <div className="dialog-body" ref={body}>{children}</div>
    </>
  );
}
