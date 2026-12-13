export interface Movie {
  id: string;
  title: string;
  year: number;
  runtime: number;
  director: string;
  genres: string[];
  poster: string;
  description: string;
  backdrop?: string;
  source?: string;
  releaseDate?: string;
}

export const movies: Movie[] = [
  {
    id: "interstellar",
    title: "Interstellar",
    year: 2014,
    runtime: 169,
    director: "Christopher Nolan",
    genres: ["Sci-Fi", "Adventure", "Drama"],
    poster: "/posters/interstellar.webp",
    description:
      "A pilot leaves his family and a dying Earth to search beyond the solar system for a place humanity can call home.",
    backdrop: "/backdrops/interstellar.webp",
  },
  {
    id: "dune-part-two",
    title: "Dune: Part Two",
    year: 2024,
    runtime: 165,
    director: "Denis Villeneuve",
    genres: ["Sci-Fi", "Adventure"],
    poster: "/posters/dune-part-two.webp",
    description:
      "Paul Atreides joins the Fremen on Arrakis, where love, revenge, and a dangerous prophecy pull him toward power.",
  },
  {
    id: "past-lives",
    title: "Past Lives",
    year: 2023,
    runtime: 106,
    director: "Celine Song",
    genres: ["Romance", "Drama"],
    poster: "/posters/past-lives.webp",
    description:
      "Childhood friends Nora and Hae Sung reconnect across continents, confronting the lives they chose and the one they might have shared.",
  },
  {
    id: "perfect-days",
    title: "Perfect Days",
    year: 2023,
    runtime: 124,
    director: "Wim Wenders",
    genres: ["Drama"],
    poster: "/posters/perfect-days.webp",
    description:
      "A Tokyo toilet cleaner finds small pleasures in music, books, and trees as unexpected encounters interrupt his daily routine.",
  },
  {
    id: "aftersun",
    title: "Aftersun",
    year: 2022,
    runtime: 101,
    director: "Charlotte Wells",
    genres: ["Drama"],
    poster: "/posters/aftersun.webp",
    description:
      "An adult daughter revisits the home videos and fragmented memories of a summer holiday with her young father.",
  },
  {
    id: "the-grand-budapest-hotel",
    title: "The Grand Budapest Hotel",
    year: 2014,
    runtime: 100,
    director: "Wes Anderson",
    genres: ["Comedy", "Adventure"],
    poster: "/posters/the-grand-budapest-hotel.webp",
    description:
      "A devoted concierge and his lobby boy become entangled in a stolen painting, a family fortune, and a changing Europe.",
  },
  {
    id: "the-truman-show",
    title: "The Truman Show",
    year: 1998,
    runtime: 103,
    director: "Peter Weir",
    genres: ["Comedy", "Drama", "Sci-Fi"],
    poster: "/posters/the-truman-show.webp",
    description:
      "An ordinary man begins to suspect that his picture-perfect hometown and everyone in it are part of an elaborate production.",
  },
  {
    id: "everything-everywhere-all-at-once",
    title: "Everything Everywhere All at Once",
    year: 2022,
    runtime: 139,
    director: "Daniel Kwan & Daniel Scheinert",
    genres: ["Sci-Fi", "Adventure", "Comedy"],
    poster: "/posters/everything-everywhere-all-at-once.webp",
    description:
      "A laundromat owner discovers alternate versions of herself while trying to save her family and the multiverse.",
  },
  {
    id: "parasite",
    title: "Parasite",
    year: 2019,
    runtime: 132,
    director: "Bong Joon Ho",
    genres: ["Thriller", "Drama"],
    poster: "/posters/parasite.webp",
    description:
      "A struggling family works its way into a wealthy household, until a hidden secret threatens their carefully constructed new life.",
  },
  {
    id: "arrival",
    title: "Arrival",
    year: 2016,
    runtime: 116,
    director: "Denis Villeneuve",
    genres: ["Sci-Fi", "Drama"],
    poster: "/posters/arrival.webp",
    description:
      "A linguist must learn to communicate with mysterious visitors before fear and political tensions turn first contact into conflict.",
  },
  {
    id: "in-the-mood-for-love",
    title: "In the Mood for Love",
    year: 2000,
    runtime: 98,
    director: "Wong Kar-wai",
    genres: ["Romance", "Drama"],
    poster: "/posters/in-the-mood-for-love.webp",
    description:
      "Two neighbors in 1960s Hong Kong form a quiet bond after discovering their spouses are having an affair.",
  },
  {
    id: "whiplash",
    title: "Whiplash",
    year: 2014,
    runtime: 106,
    director: "Damien Chazelle",
    genres: ["Drama", "Music"],
    poster: "/posters/whiplash.webp",
    description:
      "An ambitious young jazz drummer pushes himself to the edge under a teacher whose pursuit of greatness turns cruel.",
  },
  {
    id: "the-social-network",
    title: "The Social Network",
    year: 2010,
    runtime: 120,
    director: "David Fincher",
    genres: ["Drama"],
    poster: "/posters/the-social-network.webp",
    description:
      "A Harvard student builds a social network that changes the world while friendships and questions of ownership unravel around him.",
  },
  {
    id: "la-la-land",
    title: "La La Land",
    year: 2016,
    runtime: 128,
    director: "Damien Chazelle",
    genres: ["Romance", "Music", "Drama"],
    poster: "/posters/la-la-land.webp",
    description:
      "An aspiring actor and a jazz pianist fall in love in Los Angeles as their ambitions begin to pull them in different directions.",
  },
  {
    id: "eternal-sunshine",
    title: "Eternal Sunshine of the Spotless Mind",
    year: 2004,
    runtime: 108,
    director: "Michel Gondry",
    genres: ["Romance", "Sci-Fi", "Drama"],
    poster: "/posters/eternal-sunshine.webp",
    description:
      "After a painful breakup, a man has his memories of a relationship erased and discovers he wants to hold on to them.",
  },
  {
    id: "spirited-away",
    title: "Spirited Away",
    year: 2001,
    runtime: 124,
    director: "Hayao Miyazaki",
    genres: ["Animation", "Fantasy", "Adventure"],
    poster: "/posters/spirited-away.webp",
    description:
      "A young girl enters a spirit world and takes a job in a magical bathhouse to rescue her parents and find her way home.",
  },
  {
    id: "portrait-of-a-lady-on-fire",
    title: "Portrait of a Lady on Fire",
    year: 2019,
    runtime: 120,
    director: "Céline Sciamma",
    genres: ["Romance", "Drama"],
    poster: "/posters/portrait-of-a-lady-on-fire.webp",
    description:
      "A painter secretly observes a reluctant bride-to-be on an isolated island, and their growing intimacy changes the portrait.",
  },
  {
    id: "the-worst-person-in-the-world",
    title: "The Worst Person in the World",
    year: 2021,
    runtime: 128,
    director: "Joachim Trier",
    genres: ["Romance", "Comedy", "Drama"],
    poster: "/posters/the-worst-person-in-the-world.webp",
    description:
      "A young woman in Oslo moves between relationships and careers while trying to work out what kind of life she wants.",
  },
  {
    id: "moonlight",
    title: "Moonlight",
    year: 2016,
    runtime: 111,
    director: "Barry Jenkins",
    genres: ["Drama"],
    poster: "/posters/moonlight.webp",
    description:
      "Three chapters follow a young man growing up in Miami as he searches for connection, identity, and the freedom to be himself.",
  },
  {
    id: "little-women",
    title: "Little Women",
    year: 2019,
    runtime: 135,
    director: "Greta Gerwig",
    genres: ["Drama", "Romance"],
    poster: "/posters/little-women.webp",
    description:
      "The March sisters grow up, fall in love, and pursue their ambitions while discovering what family and independence mean to each of them.",
  },
];

export const genres = [
  ...new Set(movies.flatMap((movie) => movie.genres)),
].sort();
const knownGenres = new Set([...genres, "Action"]);

// Keep the original slugs when a translated search finds a bundled film.
const aliases = new Map([
  ["wd-Q111668106", "aftersun"],
  ["wd-Q20382729", "arrival"],
  ["wd-Q109228991", "dune-part-two"],
  ["wd-Q208269", "eternal-sunshine"],
  ["wd-Q83808444", "everything-everywhere-all-at-once"],
  ["wd-Q1056853", "in-the-mood-for-love"],
  ["wd-Q13417189", "interstellar"],
  ["wd-Q20856802", "la-la-land"],
  ["wd-Q56881140", "little-women"],
  ["wd-Q21527875", "moonlight"],
  ["wd-Q61448040", "parasite"],
  ["wd-Q116025865", "past-lives"],
  ["wd-Q117663112", "perfect-days"],
  ["wd-Q63246568", "portrait-of-a-lady-on-fire"],
  ["wd-Q155653", "spirited-away"],
  ["wd-Q3521099", "the-grand-budapest-hotel"],
  ["wd-Q185888", "the-social-network"],
  ["wd-Q214801", "the-truman-show"],
  ["wd-Q107089587", "the-worst-person-in-the-world"],
  ["wd-Q15648198", "whiplash"],
]);

const bundled = new Map(movies.map((film) => [film.id, film]));
const added = new Map<string, Movie>();
export function clearRegisteredMovies(): void {
  added.clear();
}
const manualId = /^custom-[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
export const wikidataId = /^wd-Q[1-9]\d{0,10}$/;

export function isReleaseDate(date: unknown): date is string {
  return typeof date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(date) &&
    Number.isFinite(Date.parse(date)) && new Date(date).toISOString().slice(0, 10) === date;
}

export function getMovie(id: string | undefined): Movie | undefined {
  if (!id) return undefined;
  return bundled.get(aliases.get(id) || id) ?? added.get(id);
}

/** Both manual entries and Wikidata films need metadata in a local backup. */
export function isRemoteMovie(movie: Movie | string | undefined): boolean {
  const id = typeof movie === "string" ? movie : movie?.id;
  return !!id && !aliases.has(id) && (wikidataId.test(id) || manualId.test(id));
}

/** Rebuild the record from plain data. Imported URLs never become requests. */
export function validateMovie(input: unknown): Movie | null {
  if (!input || typeof input !== "object" || Array.isArray(input)) return null;
  const entry = input as Record<string, unknown>;
  const id = entry.id;
  if (typeof id !== "string") return null;
  const original = bundled.get(aliases.get(id) || id);
  if (original) return original;
  if (!isRemoteMovie(id) || typeof entry.title !== "string") return null;
  const title = entry.title.trim();
  const { year = 0, runtime = 0, director = "", description = "", genres = [] } = entry;
  if (
    !title || title.length > 500 ||
    typeof year !== "number" || !Number.isInteger(year) || (year !== 0 && (year < 1800 || year > 2200)) ||
    typeof runtime !== "number" || !Number.isInteger(runtime) || runtime < 0 || runtime > 100_000 ||
    typeof director !== "string" || director.length > 500 ||
    typeof description !== "string" || description.length > 1_000 ||
    !Array.isArray(genres) || genres.length > 20 ||
    !genres.every((genre) => typeof genre === "string" && knownGenres.has(genre))
  ) return null;
  return {
    id, title, year, runtime, director: director.trim(), description: description.trim(),
    genres: [...new Set<string>(genres)], poster: "",
    ...(isReleaseDate(entry.releaseDate) ? { releaseDate: entry.releaseDate } : {}),
    ...(wikidataId.test(id) ? { source: `https://www.wikidata.org/wiki/${id.slice(3)}` } : {}),
  };
}

export function registerMovie(movie: Movie): Movie {
  const validated = validateMovie(movie);
  if (!validated) throw new Error("Invalid movie");
  if (isRemoteMovie(validated)) added.set(validated.id, validated);
  return validated;
}

export function formatRuntime(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const remaining = minutes % 60;
  return hours ? `${hours}h ${remaining}m` : `${remaining}m`;
}
