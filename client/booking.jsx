import React, { useEffect, useState, useLayoutEffect, useRef } from "react";
import {
  api,
  Poster,
  date,
  when,
  finish,
  fields,
  place,
  seatList,
} from "./shared";
function Ticket({ ticket, film, go }) {
  const { info, code, seats } = ticket;
  const [active, setActive] = useState(null);
  const [copy, setCopy] = useState("Скопировать код");
  useEffect(() => {
    const refresh = () =>
      api("bookings/" + code + "/active")
        .then(setActive)
        .catch(() => setActive("unknown"));
    refresh();
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, [code]);
  if (active === false)
    return (
      <section className="receipt">
        <h2>Бронь отменена</h2>
        <button className="link" onClick={() => go("home")}>
          На афишу
        </button>
      </section>
    );
  return (
    <section className="receipt">
      <h2>
        {active === true
          ? "Бронь оформлена"
          : active === null
            ? "Проверяем бронь…"
            : "Статус брони неизвестен"}
      </h2>
      <div className="ticket">
        <Poster film={film} />
        <div className="coupon">
          <div className="issuer">
            <span>Миръ</span>
            {info.room || "Основной"} зал
          </div>
          <h1>{info.title}</h1>
          <div className="session">
            <div>
              Дата<b>{date(info.starts)}</b>
            </div>
            <div>
              Начало<b>{info.starts.slice(11, 16)}</b>
            </div>
          </div>
          <div className="serial">
            Код брони <strong>{code}</strong>
          </div>
        </div>
        <div className="stub">
          <span>Контроль</span>
          <div>{seatList(seats, info.width || 10)}</div>
          <strong>{code}</strong>
        </div>
      </div>
      <p>Сохраните код и оплатите билеты в кассе до начала сеанса.</p>
      <button className="link" onClick={() => go("home")}>
        ← На афишу
      </button>
      <button
        className="staff"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(code);
            setCopy("Код скопирован");
          } catch {
            setCopy("Выделите код вручную");
          }
        }}
      >
        {copy}
      </button>{" "}
      <button className="staff" onClick={() => window.print()}>
        Распечатать
      </button>
    </section>
  );
}

function Hall({ film, show, go, done }) {
  const [scrollable, setScrollable] = useState(false);
  const [taken, setTaken] = useState(null),
    [seats, setSeats] = useState([]),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const map = useRef(null);
  const rows = Array.from({ length: show.rows }, (_, i) => i + 1);
  const numbers = (
    <div className="numbers" aria-hidden="true">
      {rows.map((n) => (
        <span key={n}>{n}</span>
      ))}
    </div>
  );
  useLayoutEffect(() => {
    const el = map.current;
    const resize = new ResizeObserver(() => {
      el.scrollLeft = (el.scrollWidth - el.clientWidth) / 2;
      setScrollable(el.scrollWidth > el.clientWidth);
    });
    resize.observe(el);
    return () => resize.disconnect();
  }, [show.id]);
  async function load() {
    try {
      const occupied = (await api("shows/" + show.id + "/seats")).map(
        (row) => row.seat,
      );
      setTaken(occupied);
      setSeats((old) => old.filter((n) => !occupied.includes(n)));
    } catch {
      setError("Ошибка загрузки мест. Откройте сеанс ещё раз.");
    }
  }
  useEffect(() => {
    load();
  }, [show.id]);
  async function submit(e) {
    e.preventDefault();
    const data = fields(e);
    if (!data.name.trim()) return setError("Введите имя.");
    if (
      !/^\+?[0-9 ()-]{10,24}$/.test(data.phone) ||
      !/^\d{10,15}$/.test(data.phone.replace(/\D/g, ""))
    )
      return setError("Введите телефон от 10 до 15 цифр.");
    setBusy(true);
    try {
      done(
        await api("bookings", "POST", {
          ...data,
          show: show.id,
          hall: show.hall,
          starts: show.starts,
          seats,
        }),
      );
    } catch (err) {
      setError(err.message);
      setBusy(false);
      load();
    }
  }
  return (
    <>
      <button className="link" onClick={() => go("film")}>
        ← Сеансы
      </button>
      <section className="hall">
        <div className="auditorium">
          <div className="tag">
            ◆　{show.room} зал · {show.capacity} мест　◆
          </div>
          <h2>{film.title}</h2>
          <p>
            {when(show.starts)} – {finish(show.starts, film.minutes)}
          </p>
          <div className={show.wing ? "seating large" : "seating"}>
            <div className="screen">Экран</div>
            {numbers}
            <div
              ref={map}
              className="scroll"
              tabIndex={0}
              role="region"
              aria-label="Схема зала"
            >
              <div className="plan">
                {rows.map((r) => (
                  <div className="row" key={r}>
                    {Array.from({ length: show.width }, (_, i) => {
                      const n = (r - 1) * show.width + i + 1,
                        on = seats.includes(n);
                      return (
                        <button
                          key={n}
                          className={
                            show.wing &&
                            (i === show.wing || i === show.width - show.wing)
                              ? "aisle"
                              : undefined
                          }
                          aria-label={place(n, show.width)}
                          aria-pressed={on}
                          disabled={!taken || taken.includes(n) || busy}
                          onClick={() => {
                            setError("");
                            if (on) setSeats(seats.filter((x) => x !== n));
                            else if (seats.length < 5) setSeats([...seats, n]);
                            else setError("В одном заказе до пяти мест.");
                          }}
                        >
                          {i + 1}
                        </button>
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>
            {numbers}
          </div>
          {scrollable && (
            <div className="pan">← Листайте схему в стороны →</div>
          )}
          <div className="availability" aria-live="polite">
            {!taken
              ? "Загрузка мест…"
              : taken.length === show.capacity
                ? "Мест нет. Выберите другой сеанс."
                : "Свободно: " +
                  (show.capacity - taken.length) +
                  " · Выбрано: " +
                  seats.length +
                  " из 5"}
            {seats.length > 0 && (
              <button
                className="link"
                disabled={busy}
                onClick={() => {
                  setSeats([]);
                  setError("");
                }}
              >
                Снять выбор
              </button>
            )}
          </div>
          <p className="legend">
            <span>Свободно</span>
            <span>Выбрано</span>
            <span>Занято</span>
          </p>
        </div>
        <form className="order" onSubmit={submit}>
          <h3>Заказ мест</h3>
          <div className="payment">Оплата в кассе до начала сеанса</div>
          <div className="selection" aria-live="polite">
            {seats.length
              ? seatList(seats, show.width)
              : "Выберите до пяти мест"}
          </div>
          <label>
            Имя
            <input required name="name" autoComplete="name" maxLength="80" />
          </label>
          <label>
            Электронная почта
            <input type="email" autoComplete="email" required name="email" />
          </label>
          <label>
            Телефон
            <input
              type="tel"
              autoComplete="tel"
              required
              name="phone"
              placeholder="+7 900 000 00 00"
            />
          </label>
          <button disabled={!seats.length || busy}>
            {busy ? "Оформляем…" : "Забронировать"}
          </button>
          <p role="alert">{error}</p>
        </form>
      </section>
    </>
  );
}

export { Hall, Ticket };
