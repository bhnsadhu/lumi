import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Ban, Clapperboard, Copy, Ellipsis, Film, Flag, Pencil, Popcorn, RefreshCw, Share2, Star, Ticket } from "lucide-react";
import type { FriendAction, FriendRanking, Friends, Report } from "../../backend/contracts";
import { useAccount } from "../lib/account";
import { AccountError, accountRequest } from "../lib/account-api";
import { accountMessages } from "../lib/account-messages";
import { socialMessages } from "../lib/social-messages";
import { useLocale } from "../lib/i18n";
import { lookupMovies } from "../lib/movie-search";
import type { Movie } from "../lib/movies";
import { canShareRankingLink, shareRankingLink } from "../lib/platform";
import { Sheet, SheetBody, type Actions } from "./Common";
import { SharedList } from "./SharedList";
import { forgetInvitation, pendingInvitation, rememberInvitation } from "../lib/invitations";
import "./SocialFriends.css";

const inviteRoot = "#friends/user/";
const production = "https://lumi.bhanusadhu.com";
const validCode = /^[0-9a-f]{16}$/;
const reasons = ["spam", "abuse", "other"] as const;
type Change = FriendAction | Report;
type Confirm = "block" | "unblock" | "unfollow" | "remove";
type Panel = { code: string; view: "options" | "report" | "nickname" | Confirm };
type Group = Exclude<keyof Friends, "nicknames">;

function useCopy() {
  const { language, t } = useLocale();
  const copy = socialMessages[language];
  const account = accountMessages[language];
  function message(error: unknown) {
    if (!(error instanceof AccountError)) return copy.unavailable;
    switch (error.code) {
      case "offline": return copy.offline;
      case "invalid": return copy.invalid;
      case "not_found": return copy.notFound;
      case "rate_limited": return copy.limit;
      case "forbidden": return copy.forbidden;
      case "verify_email": return copy.verify;
      case "unauthorized": case "reauthenticate": return account.expired;
      default: return copy.unavailable;
    }
  }
  return { copy, account, message, t, language };
}

function normalizeCode(value: string) {
  let input = value.trim();
  for (const prefix of [production + "/", location.origin + "/", ""]) {
    if (input.startsWith(prefix + inviteRoot)) {
      input = input.slice(prefix.length + inviteRoot.length);
      break;
    }
  }
  const code = input.replace(/[\s-]+/g, "").toLowerCase();
  return validCode.test(code) ? code : "";
}

function formatCode(code: string) {
  return code.toUpperCase().match(/.{4}/g)?.join(" ");
}

function Person({ code, name }: { code: string; name?: string }) {
  const symbols = [Clapperboard, Popcorn, Star, Film, Ticket];
  const Icon = symbols[parseInt(code.slice(0, 2), 16) % symbols.length];
  const shade = parseInt(code.slice(2, 4), 16) % 4;
  return <span className="friend-id">
    <span aria-hidden="true" className={"friend-avatar tint-" + shade}><Icon size={20} /></span>
    {name ? <span className="friend-label"><strong dir="auto">{name}</strong>{" "}
      <small>{formatCode(code)}</small></span> : <strong>{formatCode(code)}</strong>}
  </span>;
}

function Invite({ ownCode }: { ownCode: string }) {
  const { copy, t } = useCopy();
  const [feedback, setFeedback] = useState<"copied" | "copyManually">();
  const [value, setValue] = useState("");
  const [error, setError] = useState<string>();
  const url = (location.protocol === "capacitor:" ? production : location.origin) + "/" + inviteRoot + ownCode;

  async function sendLink(share: boolean) {
    setFeedback(undefined);
    try {
      if (share) await shareRankingLink(url, copy.inviteTitle);
      else {
        await navigator.clipboard.writeText(url);
        setFeedback("copied");
      }
    } catch (error) {
      if (error instanceof Error && (error.name === "AbortError" || /cancel/i.test(error.message))) return;
      setFeedback("copyManually");
    }
  }

  const nativeShare = canShareRankingLink();
  return <>
    <section className="friend-invite">
      <h2>{copy.ownCode}</h2>
      <strong>{formatCode(ownCode)}</strong>
      <p>{copy.inviteHint}</p>
      <div className="friend-buttons">
        {nativeShare && <button className="button primary" onClick={() => sendLink(true)}>
          <Share2 size={17} />{t("share")}
        </button>}
        <button className={"button " + (nativeShare ? "secondary" : "primary")} onClick={() => sendLink(false)}>
          <Copy size={17} />{t("copyLink")}
        </button>
      </div>
      {feedback && <p role="status">{t(feedback)}</p>}
      {feedback === "copyManually" && <input aria-label={copy.inviteLink} className="link" readOnly value={url}
        onFocus={event => event.currentTarget.select()} />}
    </section>
    <form className="friend-entry" onSubmit={event => {
      event.preventDefault();
      const code = normalizeCode(value);
      if (!code || code === ownCode) return setError(code ? copy.self : copy.invalid);
      location.hash = inviteRoot + code;
    }}>
      <label htmlFor="friend-code">{copy.paste}</label>
      <div>
        <input id="friend-code" className="link" value={value} onChange={event => {
          setValue(event.target.value);
          setError(undefined);
        }} autoComplete="off" autoCorrect="off" autoCapitalize="none" spellCheck={false}
          aria-invalid={!!error} aria-describedby={error ? "friend-code-error" : undefined}
          placeholder="0000 0000 0000 0000" maxLength={160} />
        <button className="icon-button" disabled={!value.trim()} aria-label={copy.review}><ArrowRight size={21} /></button>
      </div>
      {error && <p id="friend-code-error" role="alert" className="danger">{error}</p>}
    </form>
  </>;
}

function Ranking({ userId, code, actions, reload }: {
  userId: string; code: string; actions: Actions; reload: () => void;
}) {
  const { copy, language, message, t } = useCopy();
  const [list, setList] = useState<Movie[]>();
  const [error, setError] = useState<string>();
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    async function resolve() {
      const result = await accountRequest<FriendRanking>("/v1/friends/" + code, { signal, userId });
      if (result.code !== code || !Array.isArray(result.ranked) || result.ranked.length > 25) {
        throw new AccountError("unavailable");
      }
      const movies = await lookupMovies(result.ranked, language, signal);
      if (signal.aborted) return;
      if (movies.length !== result.ranked.length) setError(copy.missingMovies);
      else setList(movies);
    }
    resolve().catch(error => {
      if (!signal.aborted) setError(error instanceof AccountError ? message(error) : copy.missingMovies);
    });
    return () => controller.abort();
  }, [userId, code, language]);

  return <section className="shared friend-ranking">
    <h2>{copy.rankings}</h2>
    {error ? <div role="status"><p>{error}</p><button className="text-button" onClick={reload}>{t("retry")}</button></div>
      : !list ? <p role="status">{t("searching")}</p>
      : list.length ? <SharedList actions={actions} list={list} /> : <p>{copy.noMovies}</p>}
  </section>;
}

function Nickname({ code, original, busy, submit }: {
  code: string; original: string; busy: boolean; submit: (change: Change) => void;
}) {
  const { copy } = useCopy();
  const [value, setValue] = useState(original);
  const name = value.trim().normalize();
  const count = Array.from(name).length;
  const invalid = count > 32 || /[\p{Cc}\p{Cs}\p{Bidi_Control}\p{Zl}\p{Zp}\u200B\u2060]/u.test(name)
    || (!!name && !/[\p{L}\p{N}\p{P}\p{S}]/u.test(name));
  const canSave = !busy && !invalid && name && name !== original;
  return <form className="friend-nickname" onSubmit={event => {
    event.preventDefault();
    if (canSave) submit({ action: "nickname", code, name });
  }}>
    <input className="link" data-focus dir="auto" aria-label={copy.nickname} aria-describedby="nickname-info"
      autoComplete="off" aria-invalid={invalid} value={value} onChange={event => setValue(event.target.value)} />
    <div className="friend-row" id="nickname-info">
      <small>{copy.nicknameInfo}</small><small>{count} / 32</small>
    </div>
    {invalid && <p role="alert" className="danger">{copy.nameError}</p>}
    <button className="button primary" disabled={!canSave}>{copy.saveName}</button>
    {original && <button className="text-button danger" type="button" disabled={busy}
      onClick={() => submit({ action: "nickname", code, name: "" })}>{copy.clearName}</button>}
  </form>;
}

function Manage({ friends, panel, open, submit, busy, error }: {
  friends: Friends; panel: Panel; open: (panel?: Panel) => void;
  submit: (change: Change) => void; busy: boolean; error?: string;
}) {
  const { copy, t } = useCopy();
  const [reason, setReason] = useState<Report["reason"]>();
  const { code, view } = panel;
  const blocked = friends.blocked.includes(code);
  const go = (view: Panel["view"]) => open({ code, view });
  const connected = [friends.followers, friends.following, friends.incoming, friends.outgoing]
    .some(group => group.includes(code));
  const action = (action: Confirm) => submit({ action, code });
  return <SheetBody title={copy[view]} onBack={view === "options" ? undefined : () => go("options")}>
    <div className="friend-manage">
      <Person code={code} name={friends.nicknames?.[code]} />
      {view === "options" ? <div className="friend-menu">
        {connected && !blocked && <button disabled={busy} onClick={() => go("nickname")}>
          <Pencil size={18} />{copy.nickname}
        </button>}
        {friends.outgoing.includes(code) && <button disabled={busy} onClick={() => action("unfollow")}>{copy.cancelRequest}</button>}
        {friends.following.includes(code) && <button disabled={busy} onClick={() => go("unfollow")}>{copy.unfollow}</button>}
        {friends.followers.includes(code) && <button disabled={busy} onClick={() => go("remove")}>{copy.remove}</button>}
        <button disabled={busy} onClick={() => go("report")}><Flag size={18} />{copy.report}</button>
        <button disabled={busy} className={blocked ? "" : "danger"} onClick={() => go(blocked ? "unblock" : "block")}>
          <Ban size={18} />{blocked ? copy.unblock : copy.block}
        </button>
      </div> : view === "nickname" ? <Nickname code={code} original={friends.nicknames?.[code] ?? ""}
        busy={busy} submit={submit} /> : view === "report" ? <>
        <fieldset>
          <legend>{copy.reportReason}</legend>
          {reasons.map(item => <label key={item}>
            <input type="radio" name="reason" value={item} checked={item === reason} onChange={() => setReason(item)} />
            {copy[item]}
          </label>)}
        </fieldset>
        <button className="button primary" disabled={!reason || busy} onClick={() => reason && submit({ code, reason })}>
          {copy.sendReport}
        </button>
      </> : <>
        <p>{copy[`${view}Info`]}</p>
        <div className="detail-actions">
          <button className="button secondary" onClick={() => open()}>{t("cancel")}</button>
          <button disabled={busy} className={"button " + (view === "unblock" ? "primary" : "destructive")}
            onClick={() => action(view)}>{copy[view]}</button>
        </div>
      </>}
      {error && <p role="alert" className="danger">{error}</p>}
    </div>
  </SheetBody>;
}

function Directory({ userId, ownCode, profile, actions }: {
  userId: string; ownCode: string; profile?: string; actions: Actions;
}) {
  const { copy, t, account, message } = useCopy();
  const [friends, setFriends] = useState<Friends>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [notice, setNotice] = useState<string>();
  const [panel, setPanel] = useState<Panel>();
  const controller = useRef<AbortController | null>(null);

  const request = useCallback(async (change?: Change) => {
    if (controller.current) return;
    const task = new AbortController();
    controller.current = task;
    const options = { userId, signal: task.signal };
    setBusy(true);
    setError(undefined);
    setNotice(undefined);
    if (!change) setFriends(undefined);
    try {
      if (change && "reason" in change) {
        await accountRequest<void>("/v1/reports", { ...options, method: "POST", body: change });
        if (!task.signal.aborted) setNotice(copy.reported);
      } else {
        const next = await accountRequest<Friends>("/v1/friends", change
          ? { ...options, method: "POST", body: change } : options);
        if (task.signal.aborted) return;
        setFriends(next);
        if (profile && next.following.includes(profile)) forgetInvitation(profile);
        if (change && ["request", "accept", "block", "decline"].includes(change.action)) forgetInvitation(change.code);
        if (change) setNotice(change.action === "request" ? copy.pending : copy.changed);
      }
      if (!task.signal.aborted) setPanel(undefined);
    } catch (error) {
      if (!task.signal.aborted) setError(change && "action" in change && change.action === "nickname"
        && error instanceof AccountError && error.code === "invalid" ? copy.nameError : message(error));
    } finally {
      if (controller.current === task) {
        controller.current = null;
        setBusy(false);
      }
    }
  }, [userId, copy, profile]);

  useEffect(() => {
    void request();
    return () => {
      controller.current?.abort();
      controller.current = null;
    };
  }, [request]);

  useEffect(() => {
    function refresh() {
      if (!panel && document.visibilityState === "visible") void request();
    }
    window.addEventListener("online", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.removeEventListener("online", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [request, panel]);

  function open(next?: Panel) {
    setError(undefined);
    setNotice(undefined);
    setPanel(next);
  }
  function options(code: string) {
    return <button className="icon-button" disabled={busy} onClick={() => open({ code, view: "options" })}
      aria-label={copy.options + " · " + formatCode(code)}><Ellipsis size={20} /></button>;
  }
  function respond(code: string) {
    return <div className="friend-buttons">
      <button className="button primary" disabled={busy} onClick={() => request({ action: "accept", code })}>{copy.accept}</button>
      <button className="button secondary" disabled={busy} onClick={() => request({ action: "decline", code })}>{copy.decline}</button>
    </div>;
  }

  function group(kind: Group) {
    if (!friends) return null;
    const codes = friends[kind];
    if (kind !== "following" && !codes.length) return null;
    const title = kind === "following" ? t("following") : copy[kind];
    return <section className="friend-group" aria-label={title}>
      <div className="title-row">
        <h2>{title} <span>{codes.length}</span></h2>
        {kind === "following" && <button className="icon-button" aria-label={copy.refresh} disabled={busy}
          onClick={() => request()}><RefreshCw size={17} /></button>}
      </div>
      {kind === "incoming" && <p>{copy.privacy}</p>}
      {!codes.length && <p>{copy.empty}</p>}
      {codes.map(code => <div className="friend-line" key={code}>
        <div className="friend-row">
          <a href={inviteRoot + code}><Person code={code} name={friends.nicknames?.[code]} /><ArrowRight size={16} /></a>
          {options(code)}
        </div>
        {kind === "incoming" && respond(code)}
      </div>)}
    </section>;
  }

  function detail(code: string, friends: Friends) {
    const following = friends.following.includes(code);
    const waiting = friends.outgoing.includes(code);
    const blocked = friends.blocked.includes(code);
    return <>
      <div className="friend-row">
        <Person code={code} name={friends.nicknames?.[code]} />
        {options(code)}
      </div>
      {friends.followers.includes(code) && <p>{copy.followsYou}</p>}
      {friends.incoming.includes(code) && <section className="friend-group">
        <h2>{copy.incoming}</h2>
        <p>{copy.privacy}</p>
        {respond(code)}
      </section>}
      {blocked ? <button className="text-button" onClick={() => open({ view: "unblock", code })}>{copy.unblock}</button>
        : following ? <Ranking userId={userId} code={code} actions={actions} reload={() => request()} />
        : waiting ? <div className="friend-row">
          <strong>{copy.pending}</strong>
          <button className="text-button" disabled={busy} onClick={() => request({ action: "unfollow", code })}>
            {copy.cancelRequest}
          </button>
        </div> : <div className="friend-request">
          <p>{copy.requestInfo}</p>
          <button className="button primary" disabled={busy} onClick={() => request({ action: "request", code })}>
            {copy.request}
          </button>
        </div>}
    </>;
  }

  return <section className="social-friends" aria-label={copy.connect}>
    {profile ? <div className="friend-row">
      <a className="text-button" href="#friends"><ArrowLeft size={17} />{copy.back}</a>
      <button className="icon-button" aria-label={copy.refresh} disabled={busy} onClick={() => request()}>
        <RefreshCw size={17} />
      </button>
    </div> : <Invite ownCode={ownCode} />}
    {busy && <p role="status">{friends ? account.busy : copy.loading}</p>}
    {error && !panel && <div role="alert" className="friend-feedback">
      <p className="danger">{error}</p>
      <button className="text-button" onClick={() => request()}>{t("retry")}</button>
    </div>}
    {notice && <p role="status" className="friend-feedback">{notice}</p>}
    {friends && (profile ? detail(profile, friends) : <>
      {group("incoming")}
      {group("following")}
      {group("followers")}
      {group("outgoing")}
      {group("blocked")}
    </>)}
    <Sheet screen={panel ? "friend-sheet" : ""} onClose={() => open()}>
      {panel && friends && <Manage panel={panel} friends={friends} submit={request} open={open}
        busy={busy} error={error} />}
    </Sheet>
  </section>;
}

export function SocialFriends({ hash, actions }: { hash: string; actions: Actions }) {
  const { enabled, user, ready, profileCode, retrySync, syncStatus } = useAccount();
  const { copy, account, language, t } = useCopy();
  const linked = hash.startsWith(inviteRoot);
  const profile = linked ? normalizeCode(hash.slice(inviteRoot.length)) : undefined;
  useEffect(() => {
    if (profile && profile !== profileCode && (!ready || !user?.emailVerified)) rememberInvitation(profile);
  }, [profile, profileCode, ready, user?.emailVerified]);
  if (!enabled && !linked) return null;
  if (linked && (!profile || profile === profileCode || !enabled)) return <section className="social-friends">
    <p role="status">{!profile ? copy.invalid : profile === profileCode ? copy.self : copy.unavailable}</p>
    {profile && profile !== profileCode && <OpenInstalledApp code={profile} />}
    <a href="#friends" className="text-button"><ArrowLeft size={17} />{copy.back}</a>
  </section>;
  if (!ready) return <p role="status">{account.loading}</p>;
  if (!user?.emailVerified) return <section className="friend-gate">
    <h2>{linked ? copy.invited : copy.connect}</h2>
    <p>{linked ? copy.inviteInfo : user ? copy.verify : copy.signedOut}</p>
    {profile && <strong>{formatCode(profile)}</strong>}
    <a className="button primary" href={profile ? "#profile/invite/" + profile : "#profile"}>{user ? account.verify : account.signIn}</a>
    {profile && <OpenInstalledApp code={profile} />}
  </section>;
  if (!profileCode) return <section className="social-friends">
    {syncStatus === "loading" ? <p role="status">{copy.loading}</p> : <>
      <p role="alert">{syncStatus === "offline" ? copy.offline : copy.unavailable}</p>
      <button className="text-button" onClick={() => retrySync().catch(() => undefined)}>{t("retry")}</button>
    </>}
  </section>;

  return <>
    {!profile && <InvitationNotice />}
    {profile && <OpenInstalledApp code={profile} />}
    <Directory key={[user.uid, profileCode, language, profile].join(":")} actions={actions}
      userId={user.uid} ownCode={profileCode} profile={profile} />
  </>;
}

const inviteLabels = {
  en: { open: "Open Lumi on iPhone", installed: "Already installed Lumi?", pending: "Your movie invitation", review: "View invitation", dismiss: "Dismiss invitation" },
  es: { open: "Abrir Lumi en el iPhone", installed: "¿Ya tienes Lumi instalado?", pending: "Tu invitación de cine", review: "Ver invitación", dismiss: "Descartar invitación" },
  fr: { open: "Ouvrir Lumi sur l’iPhone", installed: "Lumi est déjà installé ?", pending: "Ton invitation cinéma", review: "Voir l’invitation", dismiss: "Ignorer l’invitation" },
};

function OpenInstalledApp({ code }: { code: string }) {
  const { language } = useLocale();
  const copy = inviteLabels[language];
  if (location.protocol === "capacitor:" || !/iPhone|iPod/.test(navigator.userAgent)) return null;
  return <p className="native-invite">{copy.installed}{" "}
    <a className="text-button" href={"com.bhanusadhu.lumi://friends/" + code}>{copy.open}</a>
  </p>;
}

export function InvitationNotice() {
  const { language } = useLocale();
  const { profileCode } = useAccount();
  const [code, setCode] = useState(pendingInvitation);
  const copy = inviteLabels[language];
  if (!code || code === profileCode) return null;
  return <section className="friend-invite">
    <h2>{copy.pending}</h2>
    <strong>{formatCode(code)}</strong>
    <div className="friend-buttons">
      <a className="button secondary" href={inviteRoot + code}>{copy.review}</a>
      <button className="text-button" onClick={() => { forgetInvitation(code); setCode(null); }}>{copy.dismiss}</button>
    </div>
  </section>;
}
