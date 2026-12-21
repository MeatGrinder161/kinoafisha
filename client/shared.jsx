import React from "react";
function Poster({ film }) {
  return (
    <img
      className="poster"
      src={
        film.uploaded
          ? "/api/posters/" + film.id
          : "/posters/" + film.poster + ".jpg"
      }
      alt={`Плакат фильма «${film.title}»`}
    />
  );
}

async function api(path, method = "GET", data) {
  const res = await fetch("/api/" + path, {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  }).catch(() => {
    throw Error("Нет связи с кинотеатром. Проверьте подключение.");
  });
  const text = await res.text();
  if (!res.ok)
    throw Error(
      res.status === 401
        ? "Проверьте пароль"
        : text.startsWith('"')
          ? JSON.parse(text)
          : res.status === 404
            ? "Запись уже удалена. Обновите список."
            : "Проверьте данные",
    );
  return text ? JSON.parse(text) : null;
}
const date = (s) =>
  new Date(s).toLocaleDateString("ru", { day: "numeric", month: "long" });
const when = (s) => date(s) + " · " + s.slice(11, 16);
function finish(start, minutes) {
  const end = new Date(start + "Z");
  end.setUTCMinutes(end.getUTCMinutes() + minutes);
  const iso = end.toISOString();
  return (
    iso.slice(11, 16) +
    (iso.slice(0, 10) === start.slice(0, 10) ? "" : " (+1 день)")
  );
}
const weekday = (s) =>
  new Date(s).toLocaleDateString("ru", { weekday: "short" });
const place = (n, width) =>
  Math.ceil(n / width) + " ряд, " + (((n - 1) % width) + 1) + " место";
const fields = (e) => Object.fromEntries(new FormData(e.target));
function seatList(seats, width) {
  const rows = new Map();
  for (const n of [...seats].sort((a, b) => a - b)) {
    const row = Math.ceil(n / width);
    if (!rows.has(row)) rows.set(row, []);
    rows.get(row).push(((n - 1) % width) + 1);
  }
  return Array.from(rows, ([row, nums]) => (
    <div key={row}>
      Ряд <b>{row}</b>
      <span> · </span>
      <span>{nums.length === 1 ? "место" : "места"}</span>{" "}
      <b>{nums.join(", ")}</b>
    </div>
  ));
}

export { api, Poster, date, when, weekday, finish, place, fields, seatList };
