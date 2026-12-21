import React, { useEffect, useState } from "react";
import { api, when, finish, fields, seatList } from "./shared";
const posters = [
  "Берегись автомобиля",
  "Иван Васильевич меняет профессию",
  "Кин-дза-дза!",
  "Бриллиантовая рука",
  "Солярис",
  "Карнавальная ночь",
];

function PosterField({ film }) {
  const [choice, setChoice] = useState(
    film.uploaded ? "current" : String(film.poster || 1),
  );
  const [preview, setPreview] = useState("");
  const [error, setError] = useState("");
  const [reading, setReading] = useState(false);
  async function load(e) {
    const file = e.target.files[0];
    if (!file) return;

    setError("");
    setReading(true);
    try {
      if (file.size > 10 * 1024 * 1024)
        throw Error("Размер файла превышает 10 МБ.");
      if (!["image/jpeg", "image/png", "image/webp"].includes(file.type))
        throw Error("Выберите JPG, PNG или WebP.");
      const img = await createImageBitmap(file);
      const canvas = document.createElement("canvas");
      const scale = Math.min(1, 1200 / img.width, 1800 / img.height);
      canvas.width = Math.max(1, Math.round(img.width * scale));
      canvas.height = Math.max(1, Math.round(img.height * scale));
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      img.close();
      setPreview(canvas.toDataURL("image/jpeg", 0.9));
      setChoice("new");
    } catch (err) {
      e.target.value = "";
      setError(
        err.name === "Error"
          ? err.message
          : "Файл повреждён. Выберите другое изображение.",
      );
    } finally {
      setReading(false);
    }
  }
  return (
    <div className="upload">
      <img
        alt="Предпросмотр плаката"
        src={
          choice === "new"
            ? preview
            : choice === "current"
              ? "/api/posters/" + film.id
              : "/posters/" + choice + ".jpg"
        }
      />
      <div>
        <label>
          Плакат
          <select
            name="choice"
            value={choice}
            disabled={reading}
            onChange={(e) => {
              setChoice(e.target.value);
              setError("");
            }}
          >
            {preview && <option value="new">Новый плакат</option>}
            {!!film.uploaded && <option value="current">Текущий плакат</option>}
            {posters.map((title, i) => (
              <option key={title} value={i + 1}>
                {title}
              </option>
            ))}
          </select>
        </label>
        <label>
          Загрузить с компьютера
          <input
            type="file"
            disabled={reading}
            accept="image/jpeg,image/png,image/webp"
            onChange={load}
          />
        </label>
        <small>
          {reading ? "Чтение файла…" : "JPG, PNG или WebP до 10 МБ"}
        </small>
        <input
          type="hidden"
          name="image"
          value={choice === "new" ? preview.split(",")[1] : ""}
        />
        <p role="alert">{error}</p>
      </div>
    </div>
  );
}

export default function Admin() {
  const [films, setFilms] = useState([]),
    [shows, setShows] = useState([]),
    [orders, setOrders] = useState(null);
  const [tab, setTab] = useState("Афиша"),
    [edit, setEdit] = useState(null),
    [err, setError] = useState("");
  const [query, setQuery] = useState("");
  const [halls, setHalls] = useState([]);
  const [room, setRoom] = useState(0);
  const [scheduleDay, setScheduleDay] = useState("");
  const [includePast, setIncludePast] = useState(false);
  const [filter, setFilter] = useState({ film: 0, show: 0, day: "" });
  const [confirming, confirmRow] = useState(null);
  const [notice, notify] = useState("");
  const [pending, setPending] = useState(false);
  const [saving, setSaving] = useState(false);
  async function refresh(action) {
    notify("");
    confirmRow(null);
    setError("");
    try {
      if (action) await action();
      const [list, all, calendar, filters] = await Promise.all([
        api("admin/bookings"),
        api("films"),
        api("admin/shows"),
        api("filters"),
      ]);
      setHalls(filters.halls);
      setFilms(all);
      setShows(calendar);
      setOrders(list);
    } catch (e) {
      if (e.message === "Проверьте пароль") setOrders(null);
      if (action || e.message !== "Проверьте пароль") setError(e.message);
    }
  }
  useEffect(() => {
    refresh();
  }, []);
  if (!orders)
    return (
      <form
        className="panel login"
        onSubmit={(e) => {
          e.preventDefault();
          const data = fields(e);
          refresh(() => api("login", "POST", data));
        }}
      >
        <h2>Вход в кассу</h2>
        <label>
          Пароль
          <input required type="password" name="password" />
        </label>
        <button>Войти</button>
        <p role="alert">{err}</p>
      </form>
    );
  const movie = tab === "Афиша",
    bookings = tab === "Брони";
  const path = bookings ? "bookings" : movie ? "films" : "shows";
  const title = (id) => films.find((f) => f.id === id)?.title || "";
  const term = query.trim().toLowerCase();
  const matches = (text) => text.toLowerCase().includes(term);
  const rows = bookings
    ? orders.filter(
        (r) =>
          (!filter.film ||
            shows.some((s) => s.id === r.show && s.film === filter.film)) &&
          (!filter.show || r.show === filter.show) &&
          r.starts.startsWith(filter.day) &&
          (matches([r.name, r.code, r.email, r.phone].join(" ")) ||
            (/^[+0-9 ()-]+$/.test(term) &&
              term.match(/\d/) &&
              r.phone.replace(/\D/g, "").includes(term.replace(/\D/g, "")))),
      )
    : movie
      ? films.filter((f) => matches(f.title))
      : shows.filter(
          (s) =>
            (includePast || !s.past) &&
            s.starts.startsWith(scheduleDay) &&
            (!room || room === s.hall) &&
            matches(title(s.film)),
        );
  function save(e) {
    e.preventDefault();
    const data = fields(e);
    if (movie) {
      if (!data.choice) return setError("Дождитесь загрузки плаката.");
      data.poster = Number(data.choice) || edit.poster || 1;
      data.resetPoster = !!Number(data.choice);
      if (!data.image) delete data.image;
      delete data.choice;
    }
    for (const key of ["film", "hall", "minutes", "age"])
      if (key in data) data[key] = Number(data[key]);
    if (saving) return;
    setSaving(true);
    refresh(async () => {
      await api(
        "admin/" + path + (edit.id ? "/" + edit.id : ""),
        edit.id ? "PUT" : "POST",
        data,
      );
      setEdit(null);
      setQuery("");
      if (!movie) {
        setRoom(0);
        setScheduleDay(data.starts.slice(0, 10));
        setIncludePast(false);
      }
      notify(movie ? "Фильм сохранён." : "Сеанс сохранён.");
    }).finally(() => setSaving(false));
  }
  const options = films.map((f) => (
    <option key={f.id} value={f.id}>
      {f.title}
    </option>
  ));

  return (
    <>
      <div className="filters tabs">
        <h2>Касса</h2>
        {["Афиша", "Сеансы", "Брони"].map((x) => (
          <button
            key={x}
            className={x === tab ? "" : "staff"}
            onClick={() => {
              setTab(x);
              setQuery("");
              setFilter({ film: 0, show: 0, day: "" });
              refresh();
              notify("");
              confirmRow(null);
              setEdit(null);
              setError("");
            }}
          >
            {x}
          </button>
        ))}
        <button
          className="staff"
          onClick={async () => {
            await api("admin/logout", "POST");
            setEdit(null);
            confirmRow(null);
            setError("");
            notify("");
            setQuery("");
            setFilms([]);
            setShows([]);
            setOrders(null);
          }}
        >
          Выйти
        </button>
      </div>
      <div className="filters tools">
        <input
          type="search"
          aria-label="Поиск в кассе"
          value={query}
          placeholder={
            bookings ? "Код, имя, телефон или почта" : "Название фильма"
          }
          onChange={(e) => {
            setQuery(e.target.value);
            confirmRow(null);
          }}
        />
        {!movie && !bookings && (
          <>
            <select
              aria-label="Зал"
              value={room}
              onChange={(e) => setRoom(+e.target.value)}
            >
              <option value={0}>Все залы</option>
              {halls.map((h) => (
                <option key={h.id} value={h.id}>
                  {h.name}
                </option>
              ))}
            </select>
            <input
              type="date"
              aria-label="День показа"
              value={scheduleDay}
              onChange={(e) => {
                setScheduleDay(e.target.value);
                setIncludePast(!!e.target.value);
              }}
            />
            <label>
              <input
                type="checkbox"
                checked={includePast}
                onChange={(e) => setIncludePast(e.target.checked)}
              />{" "}
              Прошедшие
            </label>
          </>
        )}
        {query ||
        filter.film ||
        filter.day ||
        filter.show ||
        (!movie && !bookings && (scheduleDay || room || includePast)) ? (
          <button
            className="link"
            onClick={() => {
              setFilter({ film: 0, day: "", show: 0 });
              setQuery("");
              setRoom(0);
              setScheduleDay("");
              setIncludePast(false);
              confirmRow(null);
            }}
          >
            Сбросить
          </button>
        ) : null}
        <button className="staff" onClick={() => refresh()}>
          Обновить
        </button>
      </div>
      {bookings ? (
        <div className="filters booking-filters">
          <select
            aria-label="Фильм"
            value={filter.film}
            onChange={(e) =>
              setFilter({ ...filter, film: +e.target.value, show: 0 })
            }
          >
            <option value="0">Все фильмы</option>
            {options}
          </select>
          <select
            aria-label="Сеанс"
            value={filter.show}
            onChange={(e) => setFilter({ ...filter, show: +e.target.value })}
          >
            <option value="0">Все сеансы</option>
            {shows
              .filter(
                (s) =>
                  (!filter.film || s.film === filter.film) &&
                  s.starts.startsWith(filter.day),
              )
              .map((s) => (
                <option key={s.id} value={s.id}>
                  {title(s.film)} · {when(s.starts)} · {s.room}
                </option>
              ))}
          </select>
          <input
            type="date"
            aria-label="Дата сеанса"
            value={filter.day}
            onChange={(e) =>
              setFilter({ ...filter, show: 0, day: e.target.value })
            }
          />
        </div>
      ) : (
        <button
          onClick={() => {
            setEdit({});
            setError("");
            notify("");
          }}
        >
          + Добавить {movie ? "фильм" : "сеанс"}
        </button>
      )}
      {edit && (
        <form key={edit.id || 0} className="panel editor" onSubmit={save}>
          {movie ? (
            <>
              {[
                ["title", "Название"],
                ["genre", "Жанр"],
                ["minutes", "Минуты"],
                ["age", "Возраст (0, 6, 12, 16, 18)"],
              ].map(([key, label], i) => (
                <label key={key}>
                  {label}
                  <input
                    required
                    name={key}
                    min={i === 2 ? 1 : i === 3 ? 0 : undefined}
                    max={i === 2 ? 600 : i === 3 ? 18 : undefined}
                    type={i > 1 ? "number" : "text"}
                    defaultValue={edit[key]}
                  />
                </label>
              ))}
              <PosterField film={edit} />
              <label>
                Описание
                <textarea
                  required
                  name="description"
                  defaultValue={edit.description}
                />
              </label>
            </>
          ) : (
            <>
              <label>
                Фильм
                <select name="film" required defaultValue={edit.film}>
                  {edit.id ? (
                    <option value={edit.film}>{title(edit.film)}</option>
                  ) : (
                    options
                  )}
                </select>
              </label>
              <label>
                Зал
                <select
                  name="hall"
                  required
                  defaultValue={edit.hall || room || 1}
                >
                  {halls.map((h) => (
                    <option key={h.id} value={h.id}>
                      {h.name} · {h.capacity} мест
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Начало
                <input
                  required
                  type="datetime-local"
                  name="starts"
                  defaultValue={
                    edit.starts || (scheduleDay ? scheduleDay + "T12:00" : "")
                  }
                />
              </label>
            </>
          )}
          <button disabled={saving}>
            {saving ? "Сохранение…" : "Сохранить"}
          </button>
          <button type="button" className="staff" onClick={() => setEdit(null)}>
            Закрыть
          </button>
        </form>
      )}
      <p role="alert">{err}</p>
      {notice && <p role="status">{notice}</p>}
      <div className="scroll records">
        <table>
          <thead>
            <tr>
              {(bookings
                ? [
                    "Фильм и сеанс",
                    "Зритель",
                    "Ряд и место",
                    "Код и дата заказа",
                  ]
                : movie
                  ? ["Фильм", "Жанр", "Минуты", "Возраст"]
                  : ["Фильм", "Начало", "Окончание", "Занято"]
              ).map((h) => (
                <th key={h}>{h}</th>
              ))}
              <th />
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const reserved =
                !bookings &&
                (movie
                  ? shows.some((s) => s.film === r.id && s.occupied)
                  : r.occupied > 0);
              return (
                <tr key={r.code || r.id}>
                  {bookings ? (
                    <>
                      <td>
                        {r.title}
                        <small>
                          {when(r.starts)} · {r.room} зал
                        </small>
                      </td>
                      <td>
                        {r.name}
                        <small>
                          {r.phone}
                          <br />
                          {r.email}
                        </small>
                      </td>
                      <td>
                        {seatList(r.places.split(",").map(Number), r.width)}
                      </td>
                      <td>
                        {r.code}
                        <small>
                          {new Date(r.created).toLocaleString("ru")}
                        </small>
                      </td>
                    </>
                  ) : movie ? (
                    <>
                      <td>{r.title}</td>
                      <td>{r.genre}</td>
                      <td data-label="Минуты">{r.minutes}</td>
                      <td>{r.age}+</td>
                    </>
                  ) : (
                    <>
                      <td>
                        {title(r.film)}
                        <small>{r.room} зал</small>
                      </td>
                      <td data-label="Начало">
                        {when(r.starts)}
                        {r.past ? <small>Начался</small> : null}
                      </td>
                      <td data-label="Окончание">
                        {finish(
                          r.starts,
                          films.find((f) => f.id === r.film)?.minutes || 0,
                        )}
                      </td>
                      <td data-label="Занято">
                        {r.occupied ? (
                          <button
                            className="link"
                            onClick={() => {
                              setFilter({
                                film: r.film,
                                show: r.id,
                                day: r.starts.slice(0, 10),
                              });
                              setTab("Брони");
                              setEdit(null);
                              setQuery("");
                              refresh();
                              window.scrollTo(0, 0);
                            }}
                          >
                            {r.occupied} из {r.capacity}
                          </button>
                        ) : (
                          "0 из " + r.capacity
                        )}
                      </td>
                    </>
                  )}
                  <td>
                    {!bookings && (movie || (!r.past && !reserved)) && (
                      <button
                        className="staff"
                        onClick={() => {
                          setEdit(r);
                          window.scrollTo(0, 0);
                        }}
                      >
                        Изменить
                      </button>
                    )}
                    {reserved ? (
                      <small>Есть брони</small>
                    ) : confirming === r ? (
                      <div className="confirm">
                        <span>
                          {bookings
                            ? "Отменить бронь " + r.code + "?"
                            : movie
                              ? "Удалить фильм «" +
                                r.title +
                                "» и все его сеансы (" +
                                shows.filter((s) => s.film === r.id).length +
                                ")?"
                              : "Удалить сеанс " +
                                when(r.starts) +
                                " (" +
                                r.room +
                                " зал)" +
                                "?"}
                        </span>
                        <button
                          disabled={pending}
                          onClick={async () => {
                            setPending(true);
                            await refresh(async () => {
                              await api(
                                "admin/" + path + "/" + (r.code || r.id),
                                "DELETE",
                              );
                              setEdit(null);
                              if (bookings) {
                                setOrders((prev) =>
                                  prev.filter((item) => item.code !== r.code),
                                );
                                notify(
                                  "Бронь " +
                                    r.code +
                                    " отменена. Места освобождены.",
                                );
                              }
                            });
                            setPending(false);
                          }}
                        >
                          {bookings ? "Да, отменить" : "Да, удалить"}
                        </button>
                        <button
                          className="staff"
                          onClick={() => confirmRow(null)}
                        >
                          Нет
                        </button>
                      </div>
                    ) : (
                      <button
                        disabled={pending}
                        className="link"
                        onClick={() => {
                          confirmRow(r);
                          notify("");
                          setError("");
                        }}
                      >
                        {bookings ? "Отменить бронь" : "Удалить"}
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {!rows.length && (
        <p>
          {bookings && !orders.length
            ? "Бронирований нет"
            : "Ничего не найдено. Проверьте фильтры."}
        </p>
      )}
    </>
  );
}
