import { ProfileServices } from "./Streaming";
import { exportLibraryFile } from "../lib/platform";
import { useRef } from "react";
import { ChevronRight, Download, Upload } from "lucide-react";
import { toast } from "sonner";
import { languages, useLocale, type Language } from "../lib/i18n";
import { parseBackup, serializeLibrary, type Library } from "../lib/library";
import { lookup, MovieRow, type Actions } from "./Common";
import { Account } from "./Account";
import { InvitationNotice } from "./SocialFriends";

export function Profile({ actions, onReset, onRestore }: {
  actions: Actions; onReset: () => void; onRestore: (library: Library) => void;
}) {
  const { language, changeLanguage, t } = useLocale();
  const { library } = actions;
  const input = useRef<HTMLInputElement>(null);
  const native = location.protocol === "capacitor:";
  const installed = native || window.matchMedia("(display-mode: standalone)").matches;
  async function exportLibrary() {
    try {
      await exportLibraryFile(serializeLibrary(library));
    } catch (error) {
      if (!(error instanceof DOMException && error.name === "AbortError")) toast.error(t("exportError"));
    }
  }
  async function readFile(file: File) {
    try {
      if (file.size > 5 * 1024 * 1024) throw new Error("Backup too large");
      onRestore(parseBackup(await file.text()));
    } catch {
      toast.error(t("invalidBackup"));
    }
  }
  return (
    <>
      <h1>{t("yourLibrary")}</h1>
      <Account />
      <InvitationNotice />
      <section className="personal">
        <a href="#rankings">{t("rankings")}<span>{library.ranked.length}</span><ChevronRight size={18} /></a>
        <a href="#watchlist">{t("watchlist")}<span>{library.watchlist.length}</span><ChevronRight size={18} /></a>
        <ProfileServices actions={actions} />
        <label>{t("language")}
          <select value={language} onChange={(event) => changeLanguage(event.target.value as Language)}>
            {Object.entries(languages).map(([code, name]) => <option key={code} value={code}>{name}</option>)}
          </select>
        </label>
      </section>
      {!!Object.keys(library.notes).length && <section className="notes-list">
        <h2>{t("notes")}</h2>
        <div className="row-list">{lookup(Object.keys(library.notes)).map((movie) =>
          <MovieRow key={movie.id} movie={movie} onOpen={actions.viewMovie} subtitle={library.notes[movie.id]} />
        )}</div>
      </section>}
      <section className="backup">
        <h2>{t("backup")}</h2>
        <p>{t(native ? "storageNative" : "storage")}</p>
        <div className="detail-actions">
          <button className="button primary" onClick={exportLibrary}><Download size={17} />{t("export")}</button>
          <button className="button secondary" onClick={() => input.current?.click()}>
            <Upload size={17} />{t("restore")}
          </button>
          <input ref={input} type="file" hidden aria-label={t("restore")} accept="application/json,.json"
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) void readFile(file);
              event.target.value = "";
            }} />
        </div>
        <button className="text-button danger" onClick={onReset}>{t("startFresh")}</button>
      </section>
      {!installed && <section className="tinted install">
        <h2>{t("homeScreen")}</h2>
        <p>{t("homeScreenHint")}</p>
      </section>}
      <p className="privacy">{t("searchPrivacy")}</p>
    </>
  );
}
