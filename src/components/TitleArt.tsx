import { getArt, illustratedCell } from "../lib/artwork";
import indiaAtlas from "../art/indian-cinema.jpg";
import { memo, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { useLocale } from "../lib/i18n";
import { tmdbEnabled, tmdbImage, useTmdbFilm } from "../lib/tmdb";
import type { Movie } from "../lib/movies";
import "./FilmMedia.css";

// Artwork shares a 240 × 360 canvas. The upper right can be covered by the save control.
type Cover = {
  sky: string;
  base: string;
  ink: string;
  size: number;
  art: ReactNode;
  lines?: string;
};

function flare(x: number, y: number, size: number, fill = "#fff5c4") {
  return <path transform={`translate(${x} ${y}) scale(${size / 20})`} fill={fill}
    d="M0-20Q1-2 15 0Q1 2 0 20Q-1 2-15 0Q-1-2 0-20" />;
}

const stars = <g fill="#fff6cf">
  {Array.from({ length: 38 }, (_, i) =>
    <circle key={i} cx={(i * 79 + 9) % 241} cy={(i * i * 23 + 15) % 211} r={i % 3 === 0 ? 1.8 : 1} />)}
</g>;

function rays(count: number, outer: number, inner: number, fill: string) {
  return Array.from({ length: count }, (_, i) => <path key={i}
    d={`M-2 -${inner} L0 -${outer} L2 -${inner} Z`} transform={`rotate(${i * 360 / count})`} fill={fill} />);
}

const covers: Record<string, Cover> = {
  "la-la-land": {
    sky: "#281c90", base: "#fd6696", ink: "#fff7ca", size: 23, lines: "La La\nLand",
    art: <>
      {stars}
      <path fill="#9852e4" d="M0 102L233 200H0Z" />
      <path fill="#ff9079" d="M240 96L52 193H240Z" />
      <path fill="#5432b3" d="M0 158L27 151V134H34V151H47V117H53V104H57V117H63V151H90V140H105V160H134V149H154V131H174V166H210V137H229V150H240V247H0Z" />
      <path fill="#201562" d="M0 208Q82 167 240 194V360H0Z" />
      <g transform="translate(0 -28) rotate(-20 126 150)">
        {Array.from({ length: 14 }, (_, i) => <g key={i} transform={`translate(${-34+i*22} ${155+Math.round(Math.sin(i*.42)*12)})`}>
          <rect width="21" height="50" fill="#fff7cb" />
          {![2, 6].includes(i % 7) && <path fill="#21175e" d="M16 0H27V30H16Z" />}
        </g>)}
      </g>
      {flare(97, 68, 50)}
      {flare(140, 60, 13)}
      {flare(178, 82, 16)}
      {flare(31, 91, 12)}
    </>,
  },
  "dune-part-two": {
    sky: "#ffb34f", base: "#ff6843", ink: "#fff1bf", size: 17.5, lines: "DUNE\nPART TWO",
    art: <>
      <circle fill="#ffeb99" cx="111" cy="113" r="84" />
      <circle fill="#f64e2b" cx="111" cy="113" r="58" />
      <circle fill="#7e233d" cx="62" cy="53" r="15" />
      <path fill="#ffd168" d="M0 104Q74 168 240 124V360H0Z" />
      <path fill="#ec6328" d="M0 150C139 154 206 65 240 111V360H0Z" />
      <path fill="#ff9841" d="M0 101C84 95 132 187 240 160V360H0Z" />
      <path fill="#c03f27" d="M0 126C57 114 149 200 240 169V360H0Z" />
      <path fill="#7f1e2b" d="M0 198C85 233 175 128 240 114V360H0Z" />
      <path fill="#471529" d="M0 174C67 153 135 236 240 178V360H0Z" />
    </>,
  },
  parasite: {
    sky: "#bcf6b4", base: "#1d9d83", ink: "#e5ffae", size: 21,
    art: <>
      <path fill="#83d29a" d="M0 0H64V196H0Z" />
      <path fill="#05584c" d="M0 0L66 63V220H0Z" />
      <path fill="#143d3a" d="M20 53H149V174H20Z" />
      <path fill="#081f25" d="M20 53L68 86V202H20Z" />
      <path fill="#ffe684" d="M68 85H124V173H68Z" />
      <path fill="#eb9a44" d="M68 85L83 98V173H68Z" />
      <path fill="#218865" d="M124 85L240 44V205H124Z" />
      <path fill="#143d3a" d="M0 152H240V360H0Z" />
      <path fill="#d4f582" d="M68 152H124L240 227H213Z" />
      <path fill="#64bd83" d="M0 153H74V165H94V177H114V189H134V201H154V213H174V225H194V237H0Z" />
      <path fill="#08262b" d="M0 164H74V176H94V188H114V200H134V212H154V224H174V236H194V248H214V260H240V360H0Z" />
      <circle fill="#fff9d4" cx="183" cy="188" r="9" />
    </>,
  },
  interstellar: {
    sky: "#071234", base: "#5862b9", ink: "#f1faff", size: 17,
    art: <>
      {stars}
      {flare(41, 54, 16)}
      {flare(81, 27, 9)}
      <g transform="rotate(-28 119 146)">
        {[110, 138, 154].map(radius => <ellipse key={radius} cx="119" cy="146" rx={radius} ry={radius*.37}
          stroke="#8bdcfb" fill="none" strokeWidth="2" />)}
        <circle cx="119" cy="146" r="77" fill="#fff3c2" />
        <circle cx="119" cy="146" r="71" fill="#99e6fc" />
        <circle cx="119" cy="146" r="64" fill="#081235" />
        <path d="M-44 146Q119 233 282 146" stroke="#ffe9a5" fill="none" strokeWidth="10" />
        <path d="M-42 145Q119 197 280 145" stroke="#fff" fill="none" strokeWidth="3" />
      </g>
      <path d="M-12 273Q112 198 251 256V360H-12Z" fill="#0b1948" />
      <path d="M-5 274Q106 201 244 256" fill="none" stroke="#bffbff" strokeWidth="4" />
      {flare(69, 242, 26)}
    </>,
  },
  "spirited-away": {
    sky: "#fb6c54", base: "#ffcd8b", ink: "#ffeabc", size: 20, lines: "Spirited\nAway",
    art: <>
      <circle cx="89" cy="94" r="56" fill="#fff4aa" />
      <path fill="#fdaf71" d="M0 74H54L80 82H0ZM160 93H240V108H113Z" />
      <path fill="#467c7a" d="M0 123L28 111L57 134L86 128L122 139L200 112L240 128V193H0Z" />
      <path fill="#095760" d="M0 173Q118 82 240 173V211H0Z" />
      <path fill="#68b6a2" d="M0 181H240V360H0Z" />
      <path d="M-20 182Q120 88 260 182" stroke="#a42d30" strokeWidth="18" fill="none" />
      <path d="M-20 165Q120 68 260 165" stroke="#fb4235" strokeWidth="7" fill="none" />
      {[12, 43, 75, 106, 138, 169, 202, 233].map(x => <path key={x} d={`M${x} ${107+((x-120)**2/415)}v36`} stroke="#bb3037" strokeWidth="5" />)}
      <path fill="#073e48" d="M0 207H57L83 212H0ZM0 226Q83 211 240 224V360H0Z" />
      <path d="M144 198H222M56 192H115M94 208H146" stroke="#fae9b3" strokeWidth="4" strokeLinecap="round" />
      <path d="M34 149V85M209 160V87" stroke="#713338" strokeWidth="4" />
      {[34,209].map(x => <rect key={x} x={x-11} y="77" width="22" height="32" rx="8" stroke="#ae2832" strokeWidth="5" fill="#ffd86d" />)}
    </>,
  },
  "the-grand-budapest-hotel": {
    sky: "#fdbaa7", base: "#f67897", ink: "#fff3be", size: 16, lines: "The Grand\nBudapest\nHotel",
    art: <>
      <path fill="#ae375e" d="M0 102H37V83H80V52H160V83H203V102H240V360H0Z" />
      <path fill="#ffc3b8" d="M7 109H48V91H88V60H152V91H192V109H233V204H7Z" />
      <path fill="#ff8093" d="M80 91H160V201H80Z" />
      <circle cx="120" cy="76" r="13" fill="#66234b" />
      <path d="M120 66V76L127 81" stroke="#ffdc92" strokeWidth="3" fill="none" />
      {[19,48,91,128,175,204].map(x => <g key={x} fill="#582447">
        <rect x={x} y="118" width="18" height="26" rx="7" />
        <rect x={x} y="156" width="18" height="26" rx="7" />
      </g>)}
      <path fill="#6c2247" d="M0 185H240V360H0Z" />
      <path d="M0 191H240" stroke="#f9bd74" strokeWidth="4" />
    </>,
  },
  "the-truman-show": {
    sky: "#2182ea", base: "#a2f0f4", ink: "#fffecd", size: 17.2, lines: "The Truman\nShow",
    art: <>
      <g fill="#fff7db">
        <path d="M-30 86Q0 49 26 68Q43 35 76 60Q96 58 108 86ZM151 137Q160 112 191 118Q228 85 260 137Z" />
        <circle cx="116" cy="139" r="47" />
      </g>
      <path fill="#1644a1" d="M0 188H240V360H0Z" />
      <path fill="#061e52" d="M98 106H137V188H98Z" />
      <path fill="#f4ae64" d="M137 106L159 121V199L137 188Z" />
      <path fill="#fffcf0" d="M98 188H137L45 231H-15Z" />
      <path fill="#092d7f" d="M0 222H240V360H0Z" />
    </>,
  },
  "past-lives": {
    sky: "#fad092", base: "#ff966a", ink: "#271a5c", size: 22, lines: "Past\nLives",
    art: <>
      <circle cx="83" cy="104" r="67" fill="#f25c51" />
      <circle cx="155" cy="104" r="67" fill="#8d67c9" />
      <path fill="#4b3177" d="M119 48A67 67 0 0 1 119 160A67 67 0 0 1 119 48" />
      <path fill="#372052" d="M0 139L90 161V187L0 168ZM240 139L151 161V187L240 168Z" />
      <path fill="#ffeeaf" d="M0 134L90 157V163L0 142ZM240 134L151 157V163L240 142Z" />
      <path d="M119 160V201" stroke="#fff5d9" strokeWidth="3" strokeDasharray="5 5" />
      {flare(119, 103, 27)}
    </>,
  },
  whiplash: {
    sky: "#ffad31", base: "#ffce75", ink: "#201427", size: 19,
    art: <>
      <circle cx="114" cy="148" r="95" fill="#251329" />
      <g transform="translate(114 148)">{rays(42,88,46,"#ff8b36")}</g>
      <circle cx="114" cy="148" r="37" fill="#f45632" />
      <circle cx="114" cy="148" r="13" fill="#272039" />
      <path d="M-17 77L115 144M250 28L147 119" stroke="#fff7d1" strokeWidth="9" strokeLinecap="round" />
      <circle cx="114" cy="146" r="8" fill="#fff7d1" />
    </>,
  },
  "perfect-days": {
    sky: "#9be8c1", base: "#fff6a6", ink: "#074938", size: 20, lines: "Perfect\nDays",
    art: <>
      <circle cx="127" cy="106" r="78" fill="#fff9bd" />
      <g stroke="#145544" fill="none" strokeWidth="6">
        <path d="M-3 203Q25 104 174 36M44 128L65 17M235 187L174 141L133 83" />
      </g>
      {[[29,154,-128],[42,114,-48],[80,92,-65],[113,69,23],[158,47,-61],[87,90,49],
        [153,110,-31],[182,145,185],[202,163,-74],[51,60,-135]].map(([x,y,angle],i) =>
        <path key={x} transform={`translate(${x} ${y}) rotate(${angle})`}
          fill={["#1b6545","#50a65e","#058e65"][i%3]} d="M0 0Q15-34 60-10Q36 21 0 0" />)}
      {flare(124,135,20,"#eaa237")}
    </>,
  },
  aftersun: {
    sky: "#eafbc7", base: "#218eb9", ink: "#fbf7b9", size: 21,
    art: <>
      <circle cx="101" cy="88" r="48" fill="#ff5f48" />
      <path fill="#1da8bb" d="M0 105H240V360H0Z" />
      {Array.from({length: 6}, (_, i) => <path key={i} transform={`translate(${i%2 ? 0 : -27} ${i*21})`}
        d="M-20 114Q0 102 20 114T60 114T100 114T140 114T180 114T220 114T260 114T300 114" stroke="#95e0c9" strokeWidth="5" fill="none" />)}
      <path fill="#046690" d="M0 239H240V360H0Z" />
      <path d="M74 253V168a13 13 0 0 0-26 0M150 253V168a13 13 0 0 0-26 0M74 191H150M74 222H150"
        fill="none" stroke="#fff8db" strokeWidth="8" strokeLinecap="round" />
    </>,
  },
  "everything-everywhere-all-at-once": {
    sky: "#301058", base: "#160d34", ink: "#fff1bc", size: 14.5, lines: "Everything\nEverywhere\nAll at Once",
    art: <>
      {stars}
      <g transform="translate(120 121)">
        {rays(35,117,61,"#ff839a")}
        {["#8371ff","#71e4c9","#ff7149","#f8eb75","#6f57fb"].map((fill,i) =>
          <circle key={fill} r={76-i*11} fill={fill} />)}
        <circle r="30" fill="#1b1129" />
        {flare(0,0,15)}
      </g>
    </>,
  },
  arrival: {
    sky: "#f8e9c1", base: "#a2b6a4", ink: "#f0edcc", size: 24,
    art: <>
      <path fill="#8ba294" d="M0 198L66 127L104 158L154 112L240 177V360H0Z" />
      <path fill="#427674" d="M0 154L128 199L240 142V360H0Z" />
      <circle cx="116" cy="114" r="64" stroke="#13302d" strokeWidth="14" fill="none" strokeDasharray="181 4 112 5 72 8 6 3 12" />
      {Array.from({ length: 18 }, (_, i) => <circle key={i} transform={`rotate(${i*29} 116 114)`}
        cx="116" cy={34+i%5*5} r={2+i%4} fill="#13302d" />)}
      <path fill="#194143" d="M0 206Q111 229 240 182V360H0Z" />
      <path fill="#132e37" d="M0 212L240 262V360H0Z" />
    </>,
  },
  "in-the-mood-for-love": {
    sky: "#f24449", base: "#660d2f", ink: "#ffd995", size: 16.5, lines: "In the Mood\nfor Love",
    art: <>
      <g transform="translate(118 123)">
        {Array.from({length:12},(_,i) => <ellipse key={i} cx="43" rx="56" ry="18" transform={`rotate(${i*30})`}
          stroke="#ffc473" strokeWidth="2" fill={i%2 ? "#bd142c" : "#7a133c"} />)}
        <circle r="25" fill="#ee6e49" />
        {flare(0,0,22)}
      </g>
      <path d="M0 227H240V360H0Z" fill="#5d0a2a" />
    </>,
  },
  "the-social-network": {
    sky: "#13175d", base: "#3843b8", ink: "#f9f9ff", size: 18, lines: "The Social\nNetwork",
    art: <>
      <path d="M-6 43L165 194L185 69L45 123L116 75L215 148L81 191L49 58L165 194L246 84M45 123L116 148L215 148L165 194"
        stroke="#9086ff" strokeWidth="3" fill="none" />
      {[[45,123],[49,58],[81,191],[116,75],[116,148],[165,194],[185,69],[215,148]].map(([cx,cy],i) =>
        <circle key={i} cx={cx} cy={cy} r={i%3===0?17:10} fill={i%4===0?"#ffe680":"#90dbff"} />)}
    </>,
  },
  "eternal-sunshine": {
    sky: "#c0f6ff", base: "#189ec4", ink: "#092f55", size: 12.5, lines: "Eternal\nSunshine of the\nSpotless Mind",
    art: <>
      <circle cx="115" cy="107" r="67" fill="#ff7141" />
      <path fill="#f6ffff" d="M0 159L47 141L84 153L126 109L162 130L201 110L240 116V360H0Z" />
      <path fill="#5cc9ee" d="M0 179L76 163L131 129L146 149L95 154L190 189L240 153V360H0Z" />
      <path fill="#8cdef9" d="M0 206L71 175L138 211L200 172L240 195V360H0Z" />
      <path d="M95 0L128 42L94 100L130 129L74 177L126 222" stroke="#f4fff4" strokeWidth="6" fill="none" />
    </>,
  },
  "portrait-of-a-lady-on-fire": {
    sky: "#153940", base: "#0a2425", ink: "#ffda94", size: 15, lines: "Portrait of a\nLady on Fire",
    art: <>
      <path fill="#e74930" d="M111 231C-8 206 79 99 48 58C135 101 80 137 108 148C99 75 166 86 144 12C242 79 152 106 176 153L199 107C240 163 187 243 111 231Z" />
      <path fill="#ff9335" d="M112 231C60 216 93 169 77 143L119 173Q125 133 153 108C146 161 214 221 112 231Z" />
      <path fill="#fff09a" d="M115 231Q91 219 121 180C120 198 160 213 135 230Z" />
      {flare(72,48,15)}
    </>,
  },
  "the-worst-person-in-the-world": {
    sky: "#fdb8cc", base: "#f991a4", ink: "#311547", size: 14.5, lines: "The Worst\nPerson in the\nWorld",
    art: <>
      <g transform="translate(120 115)">
        {Array.from({length:10},(_,i) => <path key={i} transform={`rotate(${i*36})`} fill={["#531773","#f23751","#ffe474"][i%3]}
          d="M-10 0L-10-69L-29-69L0-107L29-69H10V0Z" />)}
        <circle r="23" fill="#35183c" />
      </g>
    </>,
  },
  moonlight: {
    sky: "#041963", base: "#2189cc", ink: "#b4fffa", size: 18,
    art: <>
      {stars}
      <circle cx="108" cy="92" r="59" fill="#ceffd8" />
      <circle cx="130" cy="72" r="50" fill="#0b3782" />
      <path fill="#0650a7" d="M0 163H240V360H0Z" />
      {Array.from({length:8},(_,i) => <path key={i} d={`M${65+i*4-10*(i%2)} ${169+i*11}h${99-i*12}`}
        stroke={i%2 ? "#4fc9d3" : "#aeffe1"} strokeWidth="6" />)}
      <path fill="#0c2266" d="M0 208L177 260H240V360H0ZM240 173L175 219L240 245Z" />
    </>,
  },
  "little-women": {
    sky: "#ffd69e", base: "#ff966b", ink: "#571f3d", size: 21, lines: "Little\nWomen",
    art: <>
      {["#a02b45","#1c5d57","#ae4d2f","#602440"].map((fill,i) =>
        <g key={fill} transform={`translate(${31+(i%2)*12} ${68+33*i})`}>
          <rect width="165" height="32" rx="15" fill={fill} />
          <path fill="#fff1cd" d="M60 7H165V25H60Q35 16 60 7Z" />
          <path d="M19 6V26M26 6V26" stroke="#ffc054" strokeWidth="3" />
        </g>)}
      <path fill="#ef3425" d="M150 151H172V208L161 198L150 208Z" />
      {flare(97,36,19,"#a34537")}
    </>,
  },
};

// A stable visual cue for newly found and manually entered films, independent of network access.
const palettes = [
  ["#1c195b", "#513ac9", "#ffc16b", "#fff5db"],
  ["#133e42", "#096367", "#80e0a6", "#fff8cd"],
  ["#6e153f", "#b42239", "#ffb579", "#fff0c5"],
  ["#f98661", "#ffbf74", "#bc2d47", "#431431"],
  ["#3436b4", "#1e2279", "#f39dbf", "#fff6cc"],
  ["#a9dce5", "#b1ecdc", "#0f7481", "#073439"],
];

function catalogCover(id: string, title: string): Cover {
  let hash = 0;
  for (const c of id) hash = (Math.imul(hash, 31) + c.charCodeAt(0)) >>> 0;
  const [sky, base, accent, ink] = palettes[hash % palettes.length];
  const variant = (hash >>> 8) % 4;
  const petals = 5 + (hash >>> 12) % 8;
  return {
    sky, base, ink, size: title.length > 26 ? 10 : title.length > 13 ? 14 : 18,
    art: <g transform={`translate(120 123) rotate(${hash % 90})`}>
      {Array.from({ length: petals }, (_, i) => <g key={i} transform={`rotate(${i*360/petals})`}>
        {variant === 0 ? <rect x="-8" y="-94" width="16" height="85" rx="8" fill={accent} />
          : variant === 1 ? <ellipse cy="-34" rx="32" ry="64" fill="none" stroke={accent} strokeWidth="7" />
          : variant === 2 ? <path d="M0 0Q-44-80 0-95Q28-52 0 0" fill={accent} />
          : <path d="M0-97L21-40L0 0L-14-45Z" fill={accent} />}
      </g>)}
      <circle r="26" fill={sky} />
      {flare(0, 0, 20, ink)}
    </g>,
  };
}

// A landscape print needs room for its full composition inside the portrait grid.
const landscapePrints = new Map([
  ["wd-Q3521964", { title: "Devadasu", paper: "#4a1f19", ink: "#ffdd89" }],
  ["wd-Q151599", { title: "Metropolis", paper: "#1c2830", ink: "#ffe6ba" }],
  ["wd-Q1156836", { title: "October", paper: "#161c34", ink: "#f3e9d3" }],
]);

function PosterImage({ id, size }: { id: string; size: "w342" | "w500" }) {
  const { language } = useLocale();
  const [loaded, setLoaded] = useState("");
  const [failed, setFailed] = useState("");
  const film = useTmdbFilm(id, language, true);
  const src = film?.poster && tmdbImage(film.poster, size);
  if (!src || src === failed) return null;
  return <img key={src} className="tmdb-poster" src={src} alt=""
    loading="lazy" decoding="async" crossOrigin="anonymous" referrerPolicy="no-referrer" data-loaded={loaded === src}
    onLoad={() => setLoaded(src)} onError={() => setFailed(src)} />;
}

// Release the subscription when a poster leaves the viewport. Long lists
// must not keep requesting evicted entries as the reader scrolls.
function RemotePoster({ id }: { id: string }) {
  const frame = useRef<HTMLSpanElement>(null);
  const [size, setSize] = useState<"w342" | "w500">();
  useEffect(() => {
    if (!frame.current || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver((entries) => {
      const latest = entries[entries.length - 1];
      const width = latest.boundingClientRect.width * window.devicePixelRatio;
      setSize(latest.isIntersecting ? (width > 400 ? "w500" : "w342") : undefined);
    }, { rootMargin: "120px 0px" });
    observer.observe(frame.current);
    return () => observer.disconnect();
  }, []);
  return <span className="poster-overlay" ref={frame}>
    {size && <PosterImage id={id} size={size} />}
  </span>;
}

export const TitleArt = memo(function TitleArt({ movie }: { movie: Movie }) {
  const id = useId();
  const art = getArt(movie.id);
  const frame = landscapePrints.get(movie.id);
  if (art && frame) return <span className="poster printed landscape" aria-hidden="true"
    style={{ color: frame.ink, backgroundColor: frame.paper }}>
    <span className="print-year" data-year={movie.year} />
    <img src={art.src} alt="" loading="lazy" decoding="async" />
    <span className="poster-title" data-title={frame.title} />
  </span>;
  if (art) return <span className="poster printed" aria-hidden="true">
    <img src={art.src} alt="" loading="lazy" decoding="async" />
  </span>;
  const cell = illustratedCell(movie.id);
  if (cell) return <span className="poster illustrated" aria-hidden="true" style={{
    backgroundImage: `url(${indiaAtlas})`, backgroundPosition: cell,
  }}>
    <span className="poster-title dynamic" data-title={movie.title}
      style={{ fontSize: movie.title.length > 16 ? "12cqi" : movie.title.length < 5 ? "26cqi" : "17cqi" }} />
    {tmdbEnabled && <RemotePoster key={movie.id} id={movie.id} />}
  </span>;
  const starter = Object.hasOwn(covers, movie.id);
  const cover = starter ? covers[movie.id] : catalogCover(movie.id, movie.title);
  return <span className="poster" aria-hidden="true" style={{ backgroundColor: cover.base, color: cover.ink }}>
    <svg viewBox="0 0 240 360" focusable="false">
      <defs><linearGradient id={id} x2="0" y2="1">
        <stop stopColor={cover.sky} />
        <stop offset="1" stopColor={cover.base} />
      </linearGradient></defs>
      <rect width="240" height="360" fill={`url(#${id})`} />
      {cover.art}
    </svg>
    <span className={starter ? "poster-title" : "poster-title dynamic"} data-title={cover.lines ?? movie.title}
      style={{ fontSize: `${cover.size}cqi` }} />
    {tmdbEnabled && !movie.id.startsWith("custom-") && <RemotePoster key={movie.id} id={movie.id} />}
  </span>;
});
