import { useId, useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { toast } from "sonner";
import { useAccount } from "../lib/account";
import { accountMessages } from "../lib/account-messages";
import { useLocale } from "../lib/i18n";
import { Sheet, SheetBody } from "./Common";
import "./Account.css";

function useAccountMessages() {
  return accountMessages[useLocale().language];
}

type Copy = ReturnType<typeof useAccountMessages>;

function ContactSupport() {
  const label = useAccountMessages();
  return <a className="text-button" href="mailto:sadhubhanu07@gmail.com">{label.contact}</a>;
}

function accountError(error: unknown, labels: Copy) {
  const code = error && typeof error === "object" && "code" in error ? error.code :
    error instanceof Error ? error.message : error;
  switch (code) {
    case "auth/invalid-email":
    case "auth/missing-email":
      return labels.invalidEmail;
    case "auth/invalid-credential":
    case "auth/invalid-login-credentials":
    case "auth/user-not-found":
    case "auth/wrong-password":
    case "auth/user-disabled":
      return labels.invalidLogin;
    case "auth/email-already-in-use":
      return labels.signupFailed;
    case "auth/password-does-not-meet-requirements":
    case "auth/weak-password":
      return labels.weakPassword;
    case "auth/too-many-requests":
    case "rate_limited":
      return labels.tooMany;
    case "auth/network-request-failed":
    case "offline":
    case "unavailable":
      return labels.unavailable;
    case "auth/requires-recent-login":
    case "auth/user-token-expired":
    case "reauthenticate":
    case "unauthorized":
      return labels.expired;
    case "verify_email":
      return labels.notVerified;
    case "erasure_pending":
      return labels.deletionPendingInfo;
    case "invalid":
      return labels.invalid;
    case "too_large":
      return labels.tooLarge;
    default:
      return labels.failed;
  }
}

function Password({ create = false }: { create?: boolean }) {
  const label = useAccountMessages();
  const id = useId();
  const [visible, setVisible] = useState(false);
  return (
    <div className="password-field">
      <label htmlFor={id}>{label.password}</label>
      <div>
        <input id={id} name="password" required type={visible ? "text" : "password"}
          autoComplete={create ? "new-password" : "current-password"} autoCapitalize="none"
          autoCorrect="off" spellCheck={false} />
        <button type="button" className="icon-button" aria-controls={id}
          aria-label={visible ? label.hidePassword : label.showPassword}
          onClick={() => setVisible(!visible)}>
          {visible ? <EyeOff size={19} /> : <Eye size={19} />}
        </button>
      </div>
    </div>
  );
}

type Entry = "signIn" | "signUp" | "reset";

function Credentials({ screen, navigate, submit }: {
  screen: Entry;
  navigate: (screen: Entry) => void;
  submit: (screen: Entry, email: string, password: string) => Promise<void>;
}) {
  const label = useAccountMessages();
  const { t } = useLocale();
  const [email, setEmail] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);
  const reset = screen === "reset";
  const create = screen === "signUp";
  function open(next: Entry) {
    setSent(false);
    setError("");
    navigate(next);
  }
  return (
    <SheetBody title={label[screen]} onBack={reset && !pending ? () => open("signIn") : undefined}>
      {sent ? <div className="account-actions">
        <p role="status">{label.resetSent}</p>
        <button className="button primary" onClick={() => open("signIn")}>{label.signIn}</button>
      </div> : <>
        <p>{reset ? label.resetInfo : label.syncInfo}</p>
        <form key={screen} className="manual account-form" method="post" aria-busy={pending} onSubmit={async (event) => {
          event.preventDefault();
          if (pending) return;
          const form = new FormData(event.currentTarget);
          setPending(true);
          setError("");
          try {
            await submit(screen, email.trim(), String(form.get("password") || ""));
            if (reset) setSent(true);
          } catch (error) {
            if (reset && typeof error === "object" && error && "code" in error && error.code === "auth/user-not-found") {
              setSent(true);
            } else {
              setError(accountError(error, label));
            }
          } finally {
            setPending(false);
          }
        }}>
          <label>{label.email}
            <input type="email" name="email" required value={email} autoComplete="username" readOnly={pending}
              autoCapitalize="none" autoCorrect="off" spellCheck={false} inputMode="email"
              onChange={(event) => setEmail(event.target.value)} />
          </label>
          {!reset && <Password key={screen} create={create} />}
          {error && <p role="alert" className="danger">{error}</p>}
          <button className="button primary" disabled={pending}>
            {pending ? label.busy : reset ? label.resetAction : label[screen]}
          </button>
        </form>
        <div className="account-links">
          {!reset && <button className="text-button" disabled={pending}
            onClick={() => open(create ? "signIn" : "signUp")}>
            {create ? label.signIn : label.signUp}
          </button>}
          {screen === "signIn" && <button className="text-button" disabled={pending}
            onClick={() => open("reset")}>{label.forgot}</button>}
          {create && <a href="/privacy.html" className="text-button">{t("privacy")}</a>}
        </div>
      </>}
    </SheetBody>
  );
}

function GuestAccount() {
  const label = useAccountMessages();
  const account = useAccount();
  const [screen, setScreen] = useState<Entry | "">("");
  async function submit(entry: Entry, email: string, password: string) {
    if (entry === "reset") return account.resetPassword(email);
    if (entry === "signUp") await account.createAccount(email, password);
    else await account.signIn(email, password);
    setScreen("");
  }
  return (
    <section className="account-panel">
      <h2>{label.guest}</h2>
      <p>{label.guestInfo}</p>
      {account.hasGuestLibrary && <p>{label.signInFirst}</p>}
      <div className="detail-actions">
        <button className="button primary" onClick={() => setScreen("signIn")}>{label.signIn}</button>
        <button className="button secondary" onClick={() => setScreen("signUp")}>{label.signUp}</button>
      </div>
      <Sheet screen={screen ? "account" : ""} onClose={() => setScreen("")}>
        {screen && <Credentials screen={screen} navigate={setScreen} submit={submit} />}
      </Sheet>
    </section>
  );
}

function Verification() {
  const label = useAccountMessages();
  const account = useAccount();
  const [checking, setChecking] = useState(false);
  const [unverified, setUnverified] = useState(false);
  const [error, setError] = useState("");
  const { delivery } = account;
  const sending = delivery?.state === "sending";
  const failed = delivery?.state === "failed" || delivery?.state === "limited";
  async function check() {
    if (checking || sending) return;
    setError("");
    setUnverified(false);
    setChecking(true);
    try {
      await account.refreshVerification();
      setUnverified(true);
    } catch (error) {
      setError(accountError(error, label));
    } finally {
      setChecking(false);
    }
  }
  return (
    <>
      {failed ? <p role="alert" className="danger">
        {label.sendFailed} {delivery.state === "limited" && label.tooMany}
      </p> : <p role="status">
        {sending ? label.sending : unverified ? label.notVerified :
          delivery?.state === "sent" ? label.resent : label.verifyInfo}
        {delivery?.cooldown && " " + label.resendWait}
      </p>}
      {error && <p role="alert" className="danger">{error}</p>}
      <div className="detail-actions">
        <button className="button primary" disabled={checking || sending} onClick={check}>
          {checking ? label.busy : label.checkEmail}
        </button>
        <button className="button secondary" disabled={checking || sending || delivery?.cooldown} onClick={() => {
          setError("");
          setUnverified(false);
          void account.sendVerification();
        }}>
          {label.resend}
        </button>
      </div>
    </>
  );
}

type Decision = "delete" | "signOut" | "import" | "cloud" | "device";

function LibrarySync({ choose }: { choose: (decision: Decision) => void }) {
  const { t } = useLocale();
  const label = useAccountMessages();
  const { syncStatus, errorCode, retrySync, hasGuestLibrary } = useAccount();
  const [retrying, setRetrying] = useState(false);
  const [error, setError] = useState("");
  const rejected = syncStatus === "error" && (errorCode === "invalid" || errorCode === "too_large");
  if (syncStatus === "conflict" || rejected) return (
    <>
      <h3>{label.conflict}</h3>
      <p role="alert">{rejected ? accountError(errorCode, label) : label.conflictInfo}</p>
      {rejected && <p>{label.retrySnapshot}</p>}
      <div className="detail-actions">
        <button className="button secondary" onClick={() => choose("cloud")}>{label.useCloud}</button>
        <button className="button secondary" onClick={() => choose("device")}>{label.useLocal}</button>
      </div>
    </>
  );
  const status = {
    local: label.ready, loading: label.loading, pending: label.syncing, synced: label.synced,
    offline: label.offline, error: errorCode ? accountError(errorCode, label) : label.syncError,
  }[syncStatus];
  async function retry() {
    setRetrying(true);
    setError("");
    try {
      await retrySync();
    } catch (error) {
      setError(accountError(error, label));
    } finally {
      setRetrying(false);
    }
  }
  const interrupted = syncStatus === "offline" || syncStatus === "error";
  return (
    <>
      <p role="status">{(interrupted && error) || status}</p>
      {interrupted && <button className="button secondary" disabled={retrying} onClick={retry}>
        {retrying ? label.busy : t("retry")}
      </button>}
      {hasGuestLibrary && syncStatus === "synced" && <div>
        <button className="text-button" onClick={() => choose("import")}>{label.importGuest}</button>
      </div>}
    </>
  );
}

function ConfirmAccountAction({ decision, close }: { decision: Decision; close: () => void }) {
  const account = useAccount();
  const label = useAccountMessages();
  const { t } = useLocale();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [title, info, action] = {
    delete: [label.deleteConfirm, label.deleteInfo, label.deleteAction],
    signOut: [label.signOutConfirm, label.signOutInfo, label.signOut],
    import: [label.importConfirm, label.importInfo, label.importGuest],
    cloud: [label.discardLocal, label.useCloudInfo, label.useCloud],
    device: [label.discardCloud, label.useLocalInfo, label.useLocal],
  }[decision];
  const deleting = decision === "delete";
  const signingOut = decision === "signOut";
  const unsynced = account.pendingCount > 0 || account.syncStatus === "conflict" || account.syncStatus === "pending";
  return (
    <SheetBody title={title}>
      <p>{info}</p>
      {(deleting || signingOut) && account.hasGuestLibrary && <p>{label.guestKept}</p>}
      {signingOut && unsynced && <p className="danger">{label.unsynced}</p>}
      <form className="manual account-form" method="post" aria-busy={pending} onSubmit={async (event) => {
        event.preventDefault();
        if (pending) return;
        setPending(true);
        setError("");
        try {
          if (deleting) {
            const form = new FormData(event.currentTarget);
            await account.deleteAccount(String(form.get("password") || ""));
            toast.success(label.deleted);
          } else if (signingOut) {
            await account.signOut();
          } else if (decision === "import") {
            await account.importGuestLibrary();
          } else {
            await account.resolveConflict(decision);
          }
          close();
        } catch (error) {
          setError(accountError(error, label));
        } finally {
          setPending(false);
        }
      }}>
        {deleting && <>
          <p>{label.reenter}</p>
          <input readOnly hidden name="email" autoComplete="username" value={account.user?.email ?? ""} />
          <Password />
        </>}
        {error && <p className="danger" role="alert">{error}</p>}
        {deleting && error && account.errorCode === "erasure_pending" && <ContactSupport />}
        <button className={"button " + (deleting ? "destructive" : "primary")} disabled={pending}>
          {pending ? label.busy : action}
        </button>
        <button type="button" className="text-button" disabled={pending} onClick={close}>{t("cancel")}</button>
      </form>
    </SheetBody>
  );
}

function SignedIn() {
  const account = useAccount();
  const label = useAccountMessages();
  const recovering = account.errorCode === "erasure_pending";
  const [decision, choose] = useState<Decision | null>(null);
  const close = () => choose(null);
  return (
    <section className="account-panel">
      {recovering ? <h1>{label.deletionPending}</h1> :
        <h2>{account.user?.emailVerified ? label.account : label.verify}</h2>}
      <strong>{account.user?.email}</strong>
      {recovering ? <>
        <p role="alert">{label.deletionPendingInfo}</p>
        <ContactSupport />
      </> : <>
        {!account.user?.emailVerified && <Verification />}
        <LibrarySync choose={choose} />
      </>}
      <div className="account-links">
        <button className="text-button" onClick={() => choose("signOut")}>{label.signOut}</button>
        <button className="text-button danger" onClick={() => choose("delete")}>{label.deleteAccount}</button>
      </div>
      <Sheet screen={decision ? "account" : ""} onClose={close}>
        {decision && <ConfirmAccountAction decision={decision} close={close} />}
      </Sheet>
    </section>
  );
}

export function Account() {
  const { enabled, ready, user } = useAccount();
  const labels = useAccountMessages();
  if (!enabled) return null;
  if (!ready) return <p role="status">{labels.loading}</p>;
  return user ? <SignedIn key={user.uid} /> : <GuestAccount />;
}
