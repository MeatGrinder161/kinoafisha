import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { api, Poster, date, when, finish, weekday } from "./shared";
import { Hall, Ticket } from "./booking";
import Admin from "./admin";

function App() {
  const [search, setSearch] = useState("");
  const [day, setDay] = useState(""),
    [genre, setGenre] = useState("");
  const [page, setPage] = useState(history.state || { view: "home" });
  const { view, film, show, ticket } = page;
  useEffect(() => {
    const back = () => setPage(history.state || { view: "home" });
    window.addEventListener("popstate", back);
    return () => window.removeEventListener("popstate", back);
  }, []);
  function go(view, extra = {}) {
    const next = { view, ...extra };
    if (view === "film" || view === "hall") next.film = extra.film || film;
    if (view === "ticket") {
      next.film = film;
      history.replaceState(next, "");
    } else if (view !== page.view) history.pushState(next, "");
    setPage(next);
    window.scrollTo(0, 0);
  }
  function open(f) {
    go("film", { film: f });
  }
  return (
    <>
      <header>
        <div className="wrap bar">
          <button className="logo" onClick={() => go("home")}>
            <span>Кинотеатр</span>Миръ
          </button>
          <button
            className="nav"
            aria-current={view === "home" ? "page" : undefined}
            onClick={() => go("home")}
          >
            Афиша
          </button>

          <button
            className="staff"
            aria-current={view === "admin" ? "page" : undefined}
            onClick={() => go("admin")}
          >
            Касса
          </button>
        </div>
      </header>
      <main className="wrap">
        {view === "home" && (
          <Home
            search={search}
            setSearch={setSearch}
            open={open}
            day={day}
            setDay={setDay}
            genre={genre}
            setGenre={setGenre}
          />
        )}
        {view === "film" && (
          <Film
            film={film}
            day={day}
            clearDay={() => setDay("")}
            go={go}
            book={(show) => go("hall", { show })}
          />
        )}
        {view === "hall" && !show.width && (
          <button onClick={() => go("film")}>Обновить расписание</button>
        )}
        {view === "hall" && show.width && (
          <Hall
            film={film}
            show={show}
            go={go}
            done={(ticket) => go("ticket", { ticket })}
          />
        )}
        {view === "ticket" && <Ticket ticket={ticket} film={film} go={go} />}
        {view === "admin" && <Admin />}
      </main>
    </>
  );
}

function Home({ search, setSearch, open, day, setDay, genre, setGenre }) {
  const [films, setFilms] = useState(null);

  const [{ genres, days }, setFilters] = useState({ genres: [], days: [] });
  useEffect(() => {
    api("filters")
      .then(setFilters)
      .catch(() => setError("Ошибка загрузки фильтров"));
  }, []);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    setError("");
    setFilms(null);
    api("films?" + new URLSearchParams({ genre, day }))
      .then((items) => {
        if (!active) return;
        setFilms(items);
      })
      .catch(() => {
        if (active) setError("Не удалось загрузить афишу. Обновите страницу.");
      });
    return () => {
      active = false;
    };
  }, [genre, day]);
  const results = films?.filter((f) =>
    f.title.toLowerCase().includes(search.trim().toLowerCase()),
  );
  const feature = films?.find((item) => item.title === "Берегись автомобиля");
  return (
    <>
      {feature?.next && !genre && !day && (
        <section className="hero">
          <div className="premiere">
            <div className="tag">Ретроспектива &nbsp; ◆ &nbsp; 1966</div>
            <h1>
              Берегись
              <br />
              автомобиля
            </h1>
            <p>
              Фильм Эльдара Рязанова · {feature.minutes} мин · {feature.age}+
            </p>
            <button onClick={() => open(feature)}>Выбрать сеанс</button>
          </div>
          <div className="reel">
            <img
              src="/detochkin.jpg"
              alt="Иннокентий Смоктуновский в роли Юрия Деточкина"
            />
          </div>
        </section>
      )}
      <div className="filters program">
        <h2>Афиша</h2>
        <input
          aria-label="Поиск фильма"
          type="search"
          placeholder="Название фильма"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <select
          aria-label="Дата"
          value={day}
          onChange={(e) => setDay(e.target.value)}
        >
          <option value="">Все даты</option>
          {days.map((v) => (
            <option key={v} value={v}>
              {weekday(v + "T12:00")}, {date(v + "T12:00")}
            </option>
          ))}
        </select>
        <select
          aria-label="Жанр"
          value={genre}
          onChange={(e) => setGenre(e.target.value)}
        >
          <option value="">Все жанры</option>
          {genres.map((v) => (
            <option key={v}>{v}</option>
          ))}
        </select>
      </div>
      {(search || genre || day) && (
        <button
          className="link"
          onClick={() => {
            setSearch("");
            setDay("");
            setGenre("");
          }}
        >
          Сбросить фильтры
        </button>
      )}
      <section className="shelf">
        {results?.map((f) => (
          <button key={f.id} onClick={() => open(f)}>
            <div className="art">
              <Poster film={f} />
            </div>
            <strong>{f.title}</strong>
            <small>
              {f.genre} · {f.age}+ · {f.minutes} мин
            </small>
            <small className="next">
              {f.next ? when(f.next) : "Нет доступных сеансов"}
            </small>
          </button>
        ))}
      </section>
      {error ? (
        <p role="alert">{error}</p>
      ) : (
        results?.length === 0 && <p>Сеансов по этим условиям нет.</p>
      )}
    </>
  );
}

function Film({ film: f, day, clearDay, go, book }) {
  const [hall, setHall] = useState(0);
  const [shows, setShows] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => {
    api("shows?film=" + f.id)
      .then((items) =>
        setShows(items.filter((item) => item.starts.startsWith(day))),
      )
      .catch(() => setError("Ошибка загрузки сеансов"));
  }, [f.id, day]);
  return (
    <>
      <button className="link" onClick={() => go("home")}>
        ← Афиша
      </button>
      <section className="detail">
        <Poster film={f} />
        <div>
          <div className="tag">
            {f.genre} · {f.minutes} мин · {f.age}+
          </div>
          <h1>{f.title}</h1>
          <p>{f.description}</p>
          <h2>Сеансы</h2>
          <div className="room-filter">
            <select
              aria-label="Зал"
              value={hall}
              onChange={(e) => setHall(+e.target.value)}
            >
              <option value="0">Все залы</option>
              {Array.from(new Map(shows?.map((s) => [s.hall, s])).values())
                .sort((a, b) => a.hall - b.hall)
                .map((s) => (
                  <option key={s.hall} value={s.hall}>
                    {s.room} · {s.capacity} мест
                  </option>
                ))}
            </select>
            Оплата в кассе
          </div>
          <div className="times">
            {shows
              ?.filter((s) => !hall || s.hall === hall)
              .map((s) => (
                <button key={s.id} disabled={!s.free} onClick={() => book(s)}>
                  <small>
                    {weekday(s.starts)}, {date(s.starts)}
                  </small>
                  {s.starts.slice(11, 16)} – {finish(s.starts, f.minutes)}
                  <small>{s.room} зал</small>
                  <small>
                    {s.free
                      ? "Свободно " + s.free + " из " + s.capacity
                      : "Мест нет"}
                  </small>
                </button>
              ))}
          </div>
          {error || (!shows ? "Загрузка…" : !shows.length && "Сеансов нет")}
          {day && (
            <button className="link" onClick={clearDay}>
              Показать все даты
            </button>
          )}
        </div>
      </section>
    </>
  );
}

createRoot(document.getElementById("root")).render(<App />);
