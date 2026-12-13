import { compareTaste } from "../lib/library";
import { useLocale } from "../lib/i18n";
import type { Movie } from "../lib/movies";
import { MovieRow, Save, type Actions } from "./Common";

export function SharedList({ actions, list }: { actions: Actions; list: Movie[] }) {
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
