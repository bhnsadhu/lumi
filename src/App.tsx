import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  Bookmark,
  Check,
  ChevronRight,
  Compass,
  Film,
  Heart,
  ListOrdered,
  Plus,
  Search,
  SlidersHorizontal,
  Sparkles,
  Users,
  X,
} from "lucide-react";
import { Toaster, toast } from "sonner";
import { movies, getMovie, genres } from "./lib/movies";
import type { Movie } from "./lib/movies";
import {
  readLibrary,
  saveLibrary,
  insertRanking,
  getRecommendations,
  compareTaste,
} from "./lib/library";
import type { Library } from "./lib/library";

type View = "discover" | "friends" | "rankings" | "watchlist" | "profile";
const nav = [
  { id: "discover", label: "Discover", icon: Compass },
  { id: "friends", label: "Friends", icon: Users },
  { id: "rankings", label: "My rankings", icon: ListOrdered },
  { id: "watchlist", label: "Watchlist", icon: Bookmark },
] as const;
const people = [
  {
    id: "maya",
    name: "Maya Chen",
    initial: "MC",
    color: "rose",
    tagline: "For the films that stay with you.",
    ranked: ["aftersun", "past-lives", "parasite", "arrival", "whiplash"],
    movie: "past-lives",
    review:
      "Some movies end. This one just stays with you. Already thinking about watching it again.",
    time: "2 hours ago",
  },
  {
    id: "alex",
    name: "Alex Rivera",
    initial: "AR",
    color: "blue",
    tagline: "Big screens. Bigger feelings.",
    ranked: [
      "interstellar",
      "dune-part-two",
      "arrival",
      "parasite",
      "whiplash",
    ],
    movie: "dune-part-two",
    review: "The kind of movie that reminds you why the big screen exists.",
    time: "5 hours ago",
  },
  {
    id: "sophie",
    name: "Sophie Park",
    initial: "SP",
    color: "ochre",
    tagline: "Finding beauty in the everyday.",
    ranked: [
      "perfect-days",
      "the-grand-budapest-hotel",
      "aftersun",
      "parasite",
      "arrival",
    ],
    movie: "perfect-days",
    review:
      "A quiet reminder to pay a little more attention. Nothing happens, and everything happens.",
    time: "Yesterday",
  },
];

function currentView(): View {
  const hash = window.location.hash.slice(1);
  return ["discover", "friends", "rankings", "watchlist", "profile"].includes(
    hash,
  )
    ? (hash as View)
    : "discover";
}

function Poster({
  movie,
  className = "",
  eager = false,
}: {
  movie: Movie;
  className?: string;
  eager?: boolean;
}) {
  const [failed, setFailed] = useState(false);
  return failed ? (
    <div className={`poster-fallback ${className}`}>
      <Film size={28} />
      <span>{movie.title}</span>
    </div>
  ) : (
    <img
      className={className}
      src={movie.poster}
      alt={`${movie.title} poster`}
      loading={eager ? "eager" : "lazy"}
      onError={() => setFailed(true)}
      width="400"
      height="600"
    />
  );
}

function Avatar({
  person,
  small = false,
}: {
  person: (typeof people)[number];
  small?: boolean;
}) {
  return (
    <span
      className={`avatar ${person.color} ${small ? "small" : ""}`}
      aria-label={person.name}
    >
      {person.initial}
    </span>
  );
}

function Modal({
  open,
  onOpenChange,
  title,
  description,
  children,
  className = "",
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  children: ReactNode;
  className?: string;
}) {
  const returnFocus = useRef<HTMLElement | null>(null);
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay
          className={`dialog-overlay ${className === "search-dialog" ? "instant" : ""}`}
        />
        <Dialog.Content
          className={`dialog-content ${className}`}
          onOpenAutoFocus={() => {
            returnFocus.current = document.activeElement as HTMLElement;
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            const target = returnFocus.current?.isConnected
              ? returnFocus.current
              : document.querySelector<HTMLButtonElement>(".search-trigger");
            target?.focus();
          }}
        >
          <Dialog.Title className="dialog-title">{title}</Dialog.Title>
          <Dialog.Description className="dialog-description">
            {description}
          </Dialog.Description>
          <Dialog.Close
            className="icon-button dialog-close"
            aria-label="Close dialog"
          >
            <X size={20} />
          </Dialog.Close>
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function MovieCard({
  movie,
  library,
  openMovie,
  toggleSave,
  index,
}: {
  movie: Movie;
  library: Library;
  openMovie: (movie: Movie) => void;
  toggleSave: (id: string) => void;
  index?: number;
}) {
  const saved = library.watchlist.includes(movie.id);
  const ranked = library.ranked.includes(movie.id);
  return (
    <article className="movie-card">
      <div className="poster-wrap">
        <button
          className="poster-button"
          onClick={() => openMovie(movie)}
          aria-label={`View ${movie.title}`}
        >
          <Poster movie={movie} eager={index !== undefined && index < 5} />
        </button>
        <button
          className={`save-button ${saved || ranked ? "saved" : ""}`}
          onClick={() => toggleSave(movie.id)}
          aria-label={
            ranked
              ? `${movie.title} is already ranked`
              : `${saved ? "Remove" : "Save"} ${movie.title} ${saved ? "from" : "to"} watchlist`
          }
          disabled={ranked}
        >
          {ranked || saved ? <Check size={17} /> : <Plus size={18} />}
        </button>
      </div>
      <button
        className="movie-name"
        onClick={() => openMovie(movie)}
        title={movie.title}
      >
        {movie.title}
      </button>
      <div className="movie-meta">
        <span>{movie.year}</span>
        <span className="meta-dot" />
        <span>{movie.genres[0]}</span>
      </div>
    </article>
  );
}

function RankDialog({
  movie,
  library,
  complete,
  cancel,
}: {
  movie: Movie | null;
  library: Library;
  complete: (id: string, index: number) => void;
  cancel: () => void;
}) {
  const candidates = library.ranked.filter((id) => id !== movie?.id);
  const [range, setRange] = useState({
    low: 0,
    high: candidates.length,
    step: 0,
  });
  const busy = useRef(false);
  useEffect(() => {
    setRange({ low: 0, high: candidates.length, step: 0 });
    busy.current = false;
  }, [movie?.id, candidates.length]);
  if (!movie) return null;
  const middle = Math.floor((range.low + range.high) / 2);
  const opponent = getMovie(candidates[middle]);
  function choose(preferNew: boolean) {
    if (busy.current || !movie) return;
    busy.current = true;
    const next = {
      low: preferNew ? range.low : middle + 1,
      high: preferNew ? middle : range.high,
      step: range.step + 1,
    };
    if (next.low >= next.high) complete(movie.id, next.low);
    else {
      setRange(next);
      setTimeout(() => {
        busy.current = false;
      }, 180);
    }
  }
  return (
    <Modal
      open={!!movie}
      onOpenChange={(open) => !open && cancel()}
      title={opponent ? "Which would you watch again?" : "Your first favorite."}
      description={
        opponent
          ? "Go with your gut. A few picks will find its place in your list."
          : "Every movie story starts somewhere. Make this your first ranked film."
      }
      className="rank-dialog"
    >
      <div className="rank-step">
        <ListOrdered size={15} />
        {opponent ? `Comparison ${range.step + 1}` : "Start your ranking"}
      </div>
      {opponent ? (
        <div className="comparison">
          <button className="compare-movie" onClick={() => choose(true)}>
            <Poster movie={movie} eager />
            <strong>{movie.title}</strong>
            <span>{movie.year}</span>
            <span className="compare-choice">
              This one <ArrowRight size={15} />
            </span>
          </button>
          <span className="versus">or</span>
          <button className="compare-movie" onClick={() => choose(false)}>
            <Poster movie={opponent} eager />
            <strong>{opponent.title}</strong>
            <span>{opponent.year}</span>
            <span className="compare-choice">
              This one <ArrowRight size={15} />
            </span>
          </button>
        </div>
      ) : (
        <div className="first-rank">
          <Poster movie={movie} eager />
          <button
            className="button primary"
            onClick={() => complete(movie.id, 0)}
          >
            Rank {movie.title} #1 <Check size={17} />
          </button>
        </div>
      )}
      {opponent && (
        <button
          className="text-button tie-button"
          onClick={() => {
            if (!busy.current) {
              busy.current = true;
              complete(movie.id, middle + 1);
            }
          }}
        >
          Too close to call — place them together
        </button>
      )}
      <p className="fine-print">
        Your list changes only when you finish. You can re-rank any time.
      </p>
    </Modal>
  );
}

function SectionHeading({
  title,
  subtitle,
  action,
  onAction,
}: {
  title: string;
  subtitle?: string;
  action?: string;
  onAction?: () => void;
}) {
  return (
    <div className="section-heading">
      <div>
        <h2>{title}</h2>
        {subtitle && <p>{subtitle}</p>}
      </div>
      {action && (
        <button className="text-button" onClick={onAction}>
          {action}
          <ArrowRight size={15} />
        </button>
      )}
    </div>
  );
}

export default function App() {
  const [view, setView] = useState<View>(currentView);
  const [library, setLibrary] = useState<Library>(readLibrary);
  const currentLibrary = useRef(library);
  const [selected, setSelected] = useState<Movie | null>(null);
  const [ranking, setRanking] = useState<Movie | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [genre, setGenre] = useState("All films");
  const [sort, setSort] = useState("recommended");
  const [discoverTab, setDiscoverTab] = useState("For you");
  const [note, setNote] = useState("");
  const [resetOpen, setResetOpen] = useState(false);
  const [person, setPerson] = useState<(typeof people)[number] | null>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const hash = () => {
      setView(currentView());
      setGenre("All films");
      window.scrollTo(0, 0);
    };
    const shortcut = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key === "k") {
        event.preventDefault();
        setSearchOpen(true);
      }
    };
    window.addEventListener("hashchange", hash);
    window.addEventListener("keydown", shortcut);
    return () => {
      window.removeEventListener("hashchange", hash);
      window.removeEventListener("keydown", shortcut);
    };
  }, []);
  useEffect(() => {
    if (selected) setNote(library.notes[selected.id] || "");
  }, [selected, library.notes]);
  useEffect(() => {
    document.title = `${view === "rankings" ? "My rankings" : view[0].toUpperCase() + view.slice(1)} · Lumi`;
  }, [view]);

  function update(next: Library) {
    currentLibrary.current = next;
    setLibrary(next);
    if (!saveLibrary(next))
      toast.error("Your browser could not save this change.", {
        description:
          "Your changes will last for this visit. Free some browser storage to keep them.",
      });
  }
  function navigate(next: View) {
    window.location.hash = next;
    setView(next);
    setGenre("All films");
    window.scrollTo(0, 0);
  }
  function toggleSave(id: string) {
    if (library.ranked.includes(id)) return;
    const saved = library.watchlist.includes(id);
    update({
      ...library,
      watchlist: saved
        ? library.watchlist.filter((item) => item !== id)
        : [...library.watchlist, id],
    });
    toast(saved ? "Removed from your watchlist" : "Saved for a movie night", {
      description: getMovie(id)?.title,
      id: `save-${id}`,
    });
  }
  function startRanking(movie: Movie) {
    setSelected(null);
    setSearchOpen(false);
    setPerson(null);
    setRanking(movie);
  }
  function completeRanking(id: string, index: number) {
    update({
      ...library,
      ranked: insertRanking(library.ranked, id, index),
      watchlist: library.watchlist.filter((item) => item !== id),
    });
    setRanking(null);
    toast.success(`${getMovie(id)?.title} is your #${index + 1}`, {
      description: "Your rankings are a little more you.",
      action: { label: "View list", onClick: () => navigate("rankings") },
    });
  }
  function toggleFollow(id: string) {
    const followed = library.following.includes(id);
    update({
      ...library,
      following: followed
        ? library.following.filter((item) => item !== id)
        : [...library.following, id],
    });
  }
  const recommendations = getRecommendations(library);
  const featured = getMovie("interstellar") || movies[0];
  const matchingMovies = movies.filter((movie) =>
    `${movie.title} ${movie.director} ${movie.year} ${movie.genres.join(" ")}`
      .toLowerCase()
      .includes(search.trim().toLowerCase()),
  );
  const follows = people.filter((friend) =>
    library.following.includes(friend.id),
  );
  const shelfMovies = (
    discoverTab === "For you"
      ? recommendations
      : discoverTab === "From your circle"
        ? [...new Set(follows.flatMap((friend) => friend.ranked))]
            .map(getMovie)
            .filter(
              (movie): movie is Movie =>
                !!movie && !library.ranked.includes(movie.id),
            )
        : [...movies].sort((a, b) => b.year - a.year)
  ).filter((movie) => genre === "All films" || movie.genres.includes(genre));
  const listMovies = (view === "watchlist" ? library.watchlist : library.ranked)
    .map(getMovie)
    .filter((movie): movie is Movie => !!movie)
    .filter((movie) => genre === "All films" || movie.genres.includes(genre));
  if (view === "watchlist" && sort === "title")
    listMovies.sort((a, b) => a.title.localeCompare(b.title));
  if (view === "watchlist" && sort === "shortest")
    listMovies.sort((a, b) => a.runtime - b.runtime);
  const topGenres = Object.entries(
    library.ranked.reduce<Record<string, number>>((acc, id) => {
      getMovie(id)?.genres.forEach((item) => {
        acc[item] = (acc[item] || 0) + 1;
      });
      return acc;
    }, {}),
  )
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4);

  function renderActivity({ compact = false }: { compact?: boolean }) {
    return (
      <div className={compact ? "activity-list compact" : "activity-list"}>
        {follows.length ? (
          follows.map((friend) => {
            const movie = getMovie(friend.movie);
            if (!movie) return null;
            const liked = library.likes.includes(friend.id);
            return (
              <article className="activity" key={friend.id}>
                <div className="activity-person">
                  <button
                    className="avatar-button"
                    onClick={() => setPerson(friend)}
                  >
                    <Avatar person={friend} />
                  </button>
                  <div>
                    <button
                      className="person-name"
                      onClick={() => setPerson(friend)}
                    >
                      {friend.name}
                    </button>
                    <span>
                      ranked a film{" "}
                      <span className="activity-time">· {friend.time}</span>
                    </span>
                  </div>
                  <span className="rank-pill">
                    #{friend.ranked.indexOf(movie.id) + 1}
                  </span>
                </div>
                <div className="activity-body">
                  <button
                    className="activity-poster"
                    onClick={() => setSelected(movie)}
                  >
                    <Poster movie={movie} />
                  </button>
                  <div>
                    <button
                      className="movie-name"
                      onClick={() => setSelected(movie)}
                    >
                      {movie.title}
                    </button>
                    <p className="movie-meta">
                      {movie.year} · {movie.director}
                    </p>
                    <p className="review">“{friend.review}”</p>
                    <div className="activity-actions">
                      <button
                        aria-label={`${liked ? "Unlike" : "Like"} ${friend.name}'s review`}
                        aria-pressed={liked}
                        className={liked ? "liked" : ""}
                        onClick={() =>
                          update({
                            ...library,
                            likes: liked
                              ? library.likes.filter((id) => id !== friend.id)
                              : [...library.likes, friend.id],
                          })
                        }
                      >
                        <Heart
                          size={16}
                          fill={liked ? "currentColor" : "none"}
                        />
                        {liked ? "Liked" : "Like"}
                      </button>
                      <button
                        onClick={() => toggleSave(movie.id)}
                        disabled={library.ranked.includes(movie.id)}
                      >
                        {library.watchlist.includes(movie.id) ||
                        library.ranked.includes(movie.id) ? (
                          <Check size={16} />
                        ) : (
                          <Bookmark size={16} />
                        )}
                        {library.ranked.includes(movie.id)
                          ? "Ranked"
                          : library.watchlist.includes(movie.id)
                            ? "Saved"
                            : "Watchlist"}
                      </button>
                    </div>
                  </div>
                </div>
              </article>
            );
          })
        ) : (
          <Empty
            title="A quieter corner of Lumi."
            text="Follow a sample profile to explore the friends feed."
            action="Meet the circle"
            onAction={() => setPerson(people[0])}
          />
        )}
      </div>
    );
  }

  return (
    <>
      <a
        className="skip-link"
        href="#main"
        onClick={(event) => {
          event.preventDefault();
          document.getElementById("main")?.focus();
        }}
      >
        Skip to content
      </a>
      <aside className="sidebar" aria-label="Lumi navigation and library">
        <a className="wordmark" href="#discover" aria-label="Lumi home">
          <span className="brand-mark">
            <i />
            <i />
            <i />
            <i />
          </span>
          lumi<span className="logo-period">.</span>
        </a>
        <p className="brand-caption">A life in movies.</p>
        <nav aria-label="Main navigation">
          {nav.map((item) => (
            <a
              href={`#${item.id}`}
              key={item.id}
              className={`nav-item ${view === item.id ? "active" : ""}`}
              aria-current={view === item.id ? "page" : undefined}
            >
              <item.icon size={19} strokeWidth={1.65} />
              {item.label}
            </a>
          ))}
        </nav>
        <div className="sidebar-collection">
          <span className="sidebar-label">Your collection</span>
          <button onClick={() => navigate("rankings")}>
            <span>Watched & ranked</span>
            <span>{library.ranked.length}</span>
          </button>
          <button onClick={() => navigate("watchlist")}>
            <span>For another night</span>
            <span>{library.watchlist.length}</span>
          </button>
        </div>
        <div className="sidebar-bottom">
          <div className="little-note">
            <Film size={23} strokeWidth={1.3} />
            <p>
              Life’s too short
              <br />
              for forgettable films.
            </p>
            <button
              onClick={() => {
                setSearch("");
                setSearchOpen(true);
              }}
            >
              Find your next favorite <ArrowRight size={14} />
            </button>
          </div>
          <button
            className="profile-button"
            onClick={() => navigate("profile")}
          >
            <span className="avatar self">Y</span>
            <span>
              <strong>Your movie world</strong>
              <small>Local demo · Saved here</small>
            </span>
            <ChevronRight size={16} />
          </button>
        </div>
      </aside>
      <main id="main" className="main-content" tabIndex={-1}>
        <header className="topbar">
          <a className="wordmark mobile-logo" href="#discover">
            lumi.
          </a>
          <button
            aria-label="Search films by title or director"
            className="search-trigger"
            onClick={() => {
              setSearch("");
              setSearchOpen(true);
            }}
          >
            <Search size={18} />
            <span>Search films by title or director</span>
            <kbd aria-hidden="true">⌘ K</kbd>
          </button>
          <div className="topbar-right">
            <span className="local-label">
              <span />
              Your own little film club
            </span>
            <button
              className="button primary log-button"
              onClick={() => {
                setSearch("");
                setSearchOpen(true);
              }}
            >
              <Plus size={17} />
              Log a film
            </button>
          </div>
        </header>
        {view === "discover" && (
          <>
            <div className="page-heading">
              <div>
                <h1>Your next great watch.</h1>
                <p>A little less scrolling. A little more cinema.</p>
              </div>
              <span className="heading-note">
                <Sparkles size={16} />
                Made for your taste
              </span>
            </div>
            <div
              className="discover-tabs"
              role="group"
              aria-label="Discovery source"
            >
              {["For you", "From your circle", "Explore all"].map((tab) => (
                <button
                  aria-pressed={discoverTab === tab}
                  className={discoverTab === tab ? "selected" : ""}
                  key={tab}
                  onClick={() => {
                    setDiscoverTab(tab);
                    setGenre("All films");
                  }}
                >
                  {tab}
                </button>
              ))}
            </div>
            {discoverTab === "For you" && (
              <div className="feature-grid">
                <section className="featured-film" aria-label="Featured film">
                  <img
                    className="feature-image"
                    src={featured.backdrop || featured.poster}
                    alt="Cooper on the ocean planet in Interstellar"
                    fetchPriority="high"
                  />
                  <div className="feature-shade" />
                  <div className="feature-content">
                    <div className="feature-top">
                      <span>
                        <Film size={15} />
                        Tonight’s pick
                      </span>
                      <span>2014 · 2h 49m · Sci-fi</span>
                    </div>
                    <div className="feature-bottom">
                      <h2>
                        Some things
                        <br />
                        transcend time.
                      </h2>
                      <p>Interstellar</p>
                      <span className="feature-description">
                        For the part of you that still looks up.
                      </span>
                      <div className="feature-actions">
                        <button
                          className="button light"
                          onClick={() => setSelected(featured)}
                        >
                          Meet your next favorite <ArrowRight size={16} />
                        </button>
                        <button
                          className="feature-save"
                          aria-label={
                            library.watchlist.includes(featured.id)
                              ? "Remove Interstellar from watchlist"
                              : "Save Interstellar to watchlist"
                          }
                          onClick={() => toggleSave(featured.id)}
                          disabled={library.ranked.includes(featured.id)}
                        >
                          {library.watchlist.includes(featured.id) ||
                          library.ranked.includes(featured.id) ? (
                            <Check size={20} />
                          ) : (
                            <Bookmark size={20} />
                          )}
                        </button>
                      </div>
                    </div>
                  </div>
                </section>
                <aside className="circle-panel">
                  <div className="circle-heading">
                    <h2>
                      Good taste.
                      <br />
                      Better together.
                    </h2>
                    <span className="sample-label">Sample circle</span>
                  </div>
                  <p>
                    A great recommendation starts
                    <br className="desktop-br" /> with someone you get.
                  </p>
                  <div className="circle-people">
                    {people.map((friend) => {
                      const match = compareTaste(library.ranked, friend.ranked);
                      return (
                        <button
                          key={friend.id}
                          className="circle-person"
                          onClick={() => setPerson(friend)}
                        >
                          <Avatar person={friend} />
                          <span>
                            <strong>{friend.name}</strong>
                            <small>
                              {match === null
                                ? "Compare your favorites"
                                : `${match}% taste match`}
                            </small>
                          </span>
                          <ChevronRight size={15} />
                        </button>
                      );
                    })}
                  </div>
                  <button
                    className="circle-link"
                    onClick={() => navigate("friends")}
                  >
                    Find your people <ArrowRight size={15} />
                  </button>
                </aside>
              </div>
            )}
            <section className="recommendation-section">
              <SectionHeading
                title={
                  discoverTab === "For you"
                    ? "A feeling you’ll love."
                    : discoverTab === "From your circle"
                      ? "Passed from friend to friend."
                      : "There’s a whole world out there."
                }
                subtitle={
                  discoverTab === "For you"
                    ? "A few films that fit right into your world."
                    : discoverTab === "From your circle"
                      ? "Favorites from the sample profiles you follow."
                      : `${movies.length} films. Countless ways to feel something.`
                }
                action={discoverTab === "For you" ? "Explore all" : undefined}
                onAction={() => setDiscoverTab("Explore all")}
              />
              <div
                className="genre-filters"
                aria-label="Filter movies by genre"
              >
                {[
                  "All films",
                  "Drama",
                  "Sci-Fi",
                  "Romance",
                  "Comedy",
                  "Thriller",
                  "Animation",
                ]
                  .filter(
                    (item) => item === "All films" || genres.includes(item),
                  )
                  .map((item) => (
                    <button
                      key={item}
                      className={genre === item ? "active" : ""}
                      aria-pressed={genre === item}
                      onClick={() => setGenre(item)}
                    >
                      {item}
                    </button>
                  ))}
              </div>
              {shelfMovies.length ? (
                <div
                  className={`movie-grid ${discoverTab === "For you" ? "home-shelf" : ""}`}
                >
                  {(discoverTab === "For you"
                    ? shelfMovies.slice(0, 5)
                    : shelfMovies
                  ).map((movie, index) => (
                    <MovieCard
                      key={movie.id}
                      movie={movie}
                      library={library}
                      openMovie={setSelected}
                      toggleSave={toggleSave}
                      index={index}
                    />
                  ))}
                </div>
              ) : (
                <Empty
                  title="A fresh start for your next watch."
                  text="Try another genre, or explore all films to find something new."
                  action="Explore all films"
                  onAction={() => {
                    setDiscoverTab("Explore all");
                    setGenre("All films");
                  }}
                />
              )}
            </section>
            <section className="home-activity">
              <SectionHeading
                title="The word in your circle."
                subtitle="Sample activity from a few kindred movie lovers."
                action="See the feed"
                onAction={() => navigate("friends")}
              />
              {renderActivity({ compact: true })}
            </section>
          </>
        )}
        {(view === "rankings" || view === "watchlist") && (
          <>
            <div className="page-heading">
              <div>
                <h1>
                  {view === "rankings"
                    ? "Entirely your kind of cinema."
                    : "For another movie night."}
                </h1>
                <p>
                  {view === "rankings"
                    ? "Your favorites, in your order. There are no wrong answers."
                    : "All the films you promised yourself you’d watch."}
                </p>
              </div>
              <span className="collection-count">
                {listMovies.length} {listMovies.length === 1 ? "film" : "films"}
              </span>
            </div>
            <div className="list-toolbar">
              <label>
                <SlidersHorizontal size={16} />
                <span className="sr-only">Filter by genre</span>
                <select
                  value={genre}
                  onChange={(event) => setGenre(event.target.value)}
                >
                  <option>All films</option>
                  {genres.map((item) => (
                    <option key={item}>{item}</option>
                  ))}
                </select>
              </label>
              {view === "watchlist" ? (
                <label>
                  <span className="sr-only">Sort watchlist</span>
                  <select
                    value={sort}
                    onChange={(event) => setSort(event.target.value)}
                  >
                    <option value="recommended">Date saved</option>
                    <option value="title">Title A–Z</option>
                    <option value="shortest">Shortest first</option>
                  </select>
                </label>
              ) : (
                <p>Your order, one comparison at a time.</p>
              )}
            </div>
            <p className="library-disclosure">
              This edition starts with sample films.{" "}
              <button onClick={() => navigate("profile")}>
                Make this library your own <ArrowRight size={12} />
              </button>
            </p>
            {listMovies.length ? (
              view === "watchlist" ? (
                <div className="movie-grid library-grid">
                  {listMovies.map((movie) => (
                    <MovieCard
                      key={movie.id}
                      movie={movie}
                      library={library}
                      openMovie={setSelected}
                      toggleSave={toggleSave}
                    />
                  ))}
                </div>
              ) : (
                <div className="ranking-list">
                  {listMovies.map((movie) => {
                    const position = library.ranked.indexOf(movie.id);
                    return (
                      <article className="ranking-row" key={movie.id}>
                        <span className="rank-number">
                          {String(position + 1).padStart(2, "0")}
                        </span>
                        <button
                          className="ranking-poster"
                          onClick={() => setSelected(movie)}
                        >
                          <Poster movie={movie} />
                        </button>
                        <div className="ranking-info">
                          <button
                            className="movie-name"
                            onClick={() => setSelected(movie)}
                          >
                            {movie.title}
                          </button>
                          <span>
                            {movie.year}{" "}
                            <span className="meta-separator">·</span>{" "}
                            {movie.director}
                          </span>
                          <small>{movie.genres.join(" / ")}</small>
                        </div>
                        <button
                          className="text-button rerank-button"
                          onClick={() => startRanking(movie)}
                        >
                          Re-rank <ListOrdered size={16} />
                        </button>
                        <div className="rank-move">
                          <button
                            className="icon-button"
                            disabled={position === 0}
                            aria-label={`Move ${movie.title} up`}
                            onClick={() =>
                              update({
                                ...library,
                                ranked: insertRanking(
                                  library.ranked,
                                  movie.id,
                                  position - 1,
                                ),
                              })
                            }
                          >
                            <ArrowUp size={17} />
                          </button>
                          <button
                            className="icon-button"
                            disabled={position === library.ranked.length - 1}
                            aria-label={`Move ${movie.title} down`}
                            onClick={() =>
                              update({
                                ...library,
                                ranked: insertRanking(
                                  library.ranked,
                                  movie.id,
                                  position + 1,
                                ),
                              })
                            }
                          >
                            <ArrowDown size={17} />
                          </button>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )
            ) : (
              <Empty
                title={
                  genre !== "All films"
                    ? "No films in this genre yet."
                    : view === "watchlist"
                      ? "A good movie night starts here."
                      : "Your first favorite is waiting."
                }
                text={
                  genre !== "All films"
                    ? "Choose another genre to see the rest of your collection."
                    : "Find a film you love, or one you can’t wait to see."
                }
                action={
                  genre !== "All films" ? "Show all films" : "Find a film"
                }
                onAction={() =>
                  genre !== "All films"
                    ? setGenre("All films")
                    : setSearchOpen(true)
                }
              />
            )}
          </>
        )}
        {view === "friends" && (
          <>
            <div className="page-heading">
              <div>
                <h1>Good movies travel by word of mouth.</h1>
                <p>What your people are watching, loving, and talking about.</p>
              </div>
            </div>
            <div className="sample-notice">
              <Users size={17} />
              <span>
                You’re exploring a sample circle. Follows and likes stay on this
                device.
              </span>
            </div>
            <div className="friends-layout">
              <section>
                <SectionHeading
                  title="From your circle"
                  subtitle={`${follows.length} ${follows.length === 1 ? "profile" : "profiles"} followed`}
                />
                {renderActivity({})}
              </section>
              <aside className="people-panel">
                <SectionHeading title="Kindred movie lovers" />
                {people.map((friend) => (
                  <div className="suggested-person" key={friend.id}>
                    <button
                      className="avatar-button"
                      onClick={() => setPerson(friend)}
                    >
                      <Avatar person={friend} />
                    </button>
                    <button
                      className="person-name"
                      onClick={() => setPerson(friend)}
                    >
                      {friend.name}
                      <small>{friend.tagline}</small>
                    </button>
                    <button
                      className="follow-button"
                      onClick={() => toggleFollow(friend.id)}
                      aria-label={`${library.following.includes(friend.id) ? "Unfollow" : "Follow"} ${friend.name}`}
                    >
                      {library.following.includes(friend.id) ? (
                        <Check size={16} />
                      ) : (
                        <Plus size={16} />
                      )}
                    </button>
                  </div>
                ))}
              </aside>
            </div>
          </>
        )}
        {view === "profile" && (
          <>
            <div className="page-heading">
              <div>
                <h1>A life in movies. Yours.</h1>
                <p>A small picture of the stories you come back to.</p>
              </div>
            </div>
            <div className="profile-summary">
              <span className="avatar profile-avatar self">Y</span>
              <div>
                <h2>Your movie world</h2>
                <p>A personal library, saved in this browser.</p>
              </div>
              <div className="profile-stats">
                <span>
                  <strong>{library.ranked.length}</strong>ranked
                </span>
                <span>
                  <strong>{library.watchlist.length}</strong>to watch
                </span>
              </div>
            </div>
            <section className="taste-section">
              <SectionHeading
                title="The shape of your taste"
                subtitle="Genres that turn up in your ranked films. A film can belong to more than one."
              />
              {topGenres.length ? (
                <div className="taste-bars">
                  {topGenres.map(([name, count]) => (
                    <div key={name}>
                      <span>{name}</span>
                      <div className="taste-track">
                        <div
                          style={{
                            width: `${(count / library.ranked.length) * 100}%`,
                          }}
                        />
                      </div>
                      <span>
                        {count} {count === 1 ? "film" : "films"}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="muted">
                  Rank your first film to start discovering your taste.
                </p>
              )}
            </section>
            <section>
              <SectionHeading
                title="Your front row"
                subtitle="The films at the very top of your list."
                action="All rankings"
                onAction={() => navigate("rankings")}
              />
              <div className="movie-grid profile-films">
                {library.ranked
                  .slice(0, 5)
                  .map(getMovie)
                  .filter((movie): movie is Movie => !!movie)
                  .map((movie) => (
                    <MovieCard
                      key={movie.id}
                      movie={movie}
                      library={library}
                      openMovie={setSelected}
                      toggleSave={toggleSave}
                    />
                  ))}
              </div>
            </section>
            <section className="data-settings">
              <div>
                <h2>Your library stays with you.</h2>
                <p>
                  This first edition starts with a sample library. Your changes
                  are saved on this device, with no account or cloud sync.
                </p>
              </div>
              <button
                className="button secondary"
                onClick={() => {
                  const blob = new Blob([JSON.stringify(library, null, 2)], {
                    type: "application/json",
                  });
                  const url = URL.createObjectURL(blob);
                  const link = document.createElement("a");
                  link.href = url;
                  link.download = "lumi-library.json";
                  link.click();
                  URL.revokeObjectURL(url);
                  toast.success("Your library is ready to keep");
                }}
              >
                Export library <ArrowDown size={16} />
              </button>
              <button
                className="text-button danger"
                onClick={() => setResetOpen(true)}
              >
                Start with an empty library
              </button>
            </section>
          </>
        )}
        <footer className="page-footer">
          <span>A life in movies.</span>
          <a
            href="https://github.com/bhnsadhu/lumi"
            target="_blank"
            rel="noreferrer"
          >
            Lumi on GitHub <ArrowRight size={13} />
          </a>
        </footer>
      </main>
      <nav className="mobile-nav" aria-label="Mobile navigation">
        {nav.map((item) => (
          <a
            key={item.id}
            href={`#${item.id}`}
            className={view === item.id ? "active" : ""}
            aria-current={view === item.id ? "page" : undefined}
          >
            <item.icon size={20} strokeWidth={1.6} />
            <span>{item.id === "rankings" ? "Rankings" : item.label}</span>
          </a>
        ))}
        <a href="#profile" className={view === "profile" ? "active" : ""}>
          <span className="mobile-profile">Y</span>
          <span>You</span>
        </a>
      </nav>

      <Modal
        open={searchOpen}
        onOpenChange={setSearchOpen}
        title="Find your next story."
        description={`Search ${movies.length} films by title, director, year, or genre.`}
        className="search-dialog"
      >
        <div className="search-field">
          <Search size={20} />
          <input
            ref={searchInput}
            aria-label="Search films"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="A film, a director, a feeling…"
            autoFocus
          />
          {search && (
            <button
              className="icon-button"
              aria-label="Clear search"
              onClick={() => {
                setSearch("");
                searchInput.current?.focus();
              }}
            >
              <X size={16} />
            </button>
          )}
        </div>
        <div className="search-result-meta" aria-live="polite">
          {search
            ? `${matchingMovies.length} ${matchingMovies.length === 1 ? "film" : "films"} found`
            : "A few places to start"}
        </div>
        <div className="search-results">
          {matchingMovies.length ? (
            matchingMovies.map((movie) => (
              <button
                key={movie.id}
                className="search-result"
                onClick={() => {
                  setSearchOpen(false);
                  setSelected(movie);
                }}
              >
                <Poster movie={movie} />
                <span>
                  <strong>{movie.title}</strong>
                  <small>
                    {movie.year} · {movie.director}
                  </small>
                </span>
                {library.ranked.includes(movie.id) ? (
                  <span className="search-state">Ranked</span>
                ) : library.watchlist.includes(movie.id) ? (
                  <Bookmark size={16} />
                ) : (
                  <ChevronRight size={16} />
                )}
              </button>
            ))
          ) : (
            <Empty
              title="No film by that name. Yet."
              text="Try a director, a year, or a shorter title. This edition has a small, curated catalog."
              action="Browse every film"
              onAction={() => setSearch("")}
            />
          )}
        </div>
      </Modal>

      <Modal
        open={!!selected}
        onOpenChange={(open) => !open && setSelected(null)}
        title={selected?.title || "Film details"}
        description={
          selected
            ? `${selected.year} · ${Math.floor(selected.runtime / 60)}h ${selected.runtime % 60}m · ${selected.director}`
            : ""
        }
        className="detail-dialog"
      >
        {selected && (
          <>
            <div className="film-detail">
              <Poster movie={selected} eager />
              <div>
                <div className="detail-genres">
                  {selected.genres.map((item) => (
                    <span key={item}>{item}</span>
                  ))}
                </div>
                <p className="film-synopsis">{selected.description}</p>
                <div className="detail-actions">
                  <button
                    className="button primary"
                    onClick={() => startRanking(selected)}
                  >
                    <ListOrdered size={17} />
                    {library.ranked.includes(selected.id)
                      ? "Re-rank this film"
                      : "I’ve seen this"}
                  </button>
                  <button
                    className="button secondary"
                    disabled={library.ranked.includes(selected.id)}
                    onClick={() => toggleSave(selected.id)}
                  >
                    {library.watchlist.includes(selected.id) ||
                    library.ranked.includes(selected.id) ? (
                      <Check size={17} />
                    ) : (
                      <Bookmark size={17} />
                    )}
                    {library.ranked.includes(selected.id)
                      ? `Your #${library.ranked.indexOf(selected.id) + 1} film`
                      : library.watchlist.includes(selected.id)
                        ? "On your watchlist"
                        : "Want to watch"}
                  </button>
                </div>
              </div>
            </div>
            <div className="film-notes">
              <label htmlFor="film-note">A note for your future self</label>
              <textarea
                id="film-note"
                value={note}
                onChange={(event) => setNote(event.target.value)}
                maxLength={1000}
                rows={3}
                placeholder="A favorite scene, who you watched with, how it made you feel…"
              />
              <div>
                <span>Just for you · {note.length}/1,000</span>
                <button
                  className="text-button"
                  disabled={note === (library.notes[selected.id] || "")}
                  onClick={() => {
                    update({
                      ...library,
                      notes: { ...library.notes, [selected.id]: note },
                    });
                    toast.success("Note saved");
                  }}
                >
                  Save note <Check size={15} />
                </button>
              </div>
            </div>
            {library.ranked.includes(selected.id) && (
              <button
                className="text-button remove-ranked"
                onClick={() => {
                  const id = selected.id;
                  const oldIndex = library.ranked.indexOf(id);
                  update({
                    ...library,
                    ranked: library.ranked.filter((item) => item !== id),
                  });
                  setSelected(null);
                  toast("Removed from your rankings", {
                    action: {
                      label: "Undo",
                      onClick: () => {
                        const latest = currentLibrary.current;
                        update({
                          ...latest,
                          ranked: insertRanking(latest.ranked, id, oldIndex),
                          watchlist: latest.watchlist.filter(
                            (item) => item !== id,
                          ),
                        });
                      },
                    },
                  });
                }}
              >
                Remove from rankings
              </button>
            )}
          </>
        )}
      </Modal>
      <RankDialog
        movie={ranking}
        library={library}
        complete={completeRanking}
        cancel={() => setRanking(null)}
      />
      <Modal
        open={!!person}
        onOpenChange={(open) => !open && setPerson(null)}
        title={person?.name || "Movie lover"}
        description="Sample movie lover · Explore a different point of view"
        className="person-dialog"
      >
        {person && (
          <>
            <div className="person-intro">
              <Avatar person={person} />
              <p>{person.tagline}</p>
              <button
                className="button secondary"
                onClick={() => toggleFollow(person.id)}
              >
                {library.following.includes(person.id) ? (
                  <Check size={16} />
                ) : (
                  <Plus size={16} />
                )}
                {library.following.includes(person.id) ? "Following" : "Follow"}
              </button>
            </div>
            <h3>Their front row</h3>
            <div className="person-rankings">
              {person.ranked.map((id, index) => {
                const movie = getMovie(id);
                return (
                  movie && (
                    <button
                      key={id}
                      className="search-result"
                      onClick={() => {
                        setPerson(null);
                        setSelected(movie);
                      }}
                    >
                      <span className="person-rank">{index + 1}</span>
                      <Poster movie={movie} />
                      <span>
                        <strong>{movie.title}</strong>
                        <small>{movie.year}</small>
                      </span>
                      <ChevronRight size={16} />
                    </button>
                  )
                );
              })}
            </div>
            <p className="fine-print">
              Taste match compares the order of films you’ve both ranked. It
              appears after at least two films in common.
            </p>
          </>
        )}
      </Modal>
      <Modal
        open={resetOpen}
        onOpenChange={setResetOpen}
        title="Make room for your own story?"
        description="This clears your rankings, watchlist, notes, likes, and follows on this device. Export your library first if you want a copy."
        className="reset-dialog"
      >
        <div className="reset-actions">
          <button
            className="button secondary"
            onClick={() => setResetOpen(false)}
          >
            Keep my library
          </button>
          <button
            className="button primary"
            onClick={() => {
              update({
                ranked: [],
                watchlist: [],
                notes: {},
                likes: [],
                following: [],
              });
              setResetOpen(false);
              toast.success("A fresh start. Make it yours.");
            }}
          >
            Start fresh
          </button>
        </div>
      </Modal>
      <Toaster
        position="bottom-right"
        toastOptions={{
          style: {
            fontFamily: "Instrument Sans Variable, sans-serif",
            background: "#fff",
            color: "#252b27",
            borderColor: "#e4e5df",
          },
        }}
        offset={24}
        mobileOffset={{ bottom: 88, left: 16, right: 16 }}
      />
    </>
  );
}

function Empty({
  title,
  text,
  action,
  onAction,
}: {
  title: string;
  text: string;
  action: string;
  onAction: () => void;
}) {
  return (
    <div className="empty-state">
      <Film size={28} strokeWidth={1.3} />
      <h3>{title}</h3>
      <p>{text}</p>
      <button className="button secondary" onClick={onAction}>
        {action} <ArrowRight size={16} />
      </button>
    </div>
  );
}
