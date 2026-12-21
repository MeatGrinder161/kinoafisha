const { spawn, execFileSync } = require("node:child_process");
const { mkdtempSync, copyFileSync, rmSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const { randomUUID } = require("node:crypto");
const assert = require("node:assert/strict");

const password = randomUUID();
const dir = mkdtempSync(join(tmpdir(), "mir-"));
let url,
  cookie = "";

async function request(
  path,
  data,
  status = 200,
  method = data ? "POST" : "GET",
) {
  const response = await fetch(url + "/api/" + path, {
    method,
    headers: { cookie, "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  const body = await response.text();
  assert.equal(
    response.status,
    status,
    path + " " + response.status + " " + body.slice(0, 150),
  );
  if (path === "login")
    cookie = response.headers.get("set-cookie").split(";")[0];
  return body && JSON.parse(body);
}

async function check() {
  await request("login", { password }, 204);
  const films = await request("films");
  for (let i = films.length; i < 50; i++) {
    await request(
      "admin/films",
      { ...films[0], title: "Тест " + (i + 1) },
      201,
    );
  }
  assert.equal((await request("films")).length, 50);
  console.log("Афиша: 50 фильмов");
  const shows = await request("shows?film=1");
  const order = {
    name: "Тест",
    phone: "70000000000",
    email: "test@example.org",
  };
  const book = (s, seats, status = 201) =>
    request("bookings", { ...order, show: s.id, hall: s.hall, seats }, status);
  const cancel = (code) =>
    request("admin/bookings/" + code, undefined, 204, "DELETE");
  for (const capacity of [48, 80, 200]) {
    const s = shows.find((x) => x.capacity === capacity);
    await book(s, [capacity + 1], 400);
    await cancel((await book(s, [capacity])).code);
    console.log("Зал на", capacity, "мест: граница и отмена проверены");
  }
  const big = shows.find((s) => s.capacity === 200);
  const occupied = () => request("shows/" + big.id + "/seats");
  for (let n = 1; n <= 199; n += 5)
    await book(
      big,
      Array.from({ length: Math.min(5, 200 - n) }, (_, i) => n + i),
    );
  assert.equal((await occupied()).length, 199);
  const responses = await Promise.all(
    [1, 2].map(() =>
      fetch(url + "/api/bookings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...order,
          show: big.id,
          hall: big.hall,
          seats: [200],
        }),
      }),
    ),
  );
  assert.deepEqual(responses.map((r) => r.status).sort(), [201, 409]);
  assert.equal((await occupied()).length, 200);
  const free = async () =>
    (await request("shows?film=1")).find((s) => s.id === big.id).free;
  assert.equal(await free(), 0);
  console.log("Место 200: два запроса, один заказ. Свободно 0 из 200");
  for (const path of ["films", "shows/" + big.id + "/seats"]) {
    const times = [];
    for (let i = 0; i < 20; i++) {
      const t = performance.now();
      await request(path);
      times.push(performance.now() - t);
    }
    times.sort((a, b) => a - b);
    console.log(
      path,
      "медиана / максимум, мс:",
      ((times[9] + times[10]) / 2).toFixed(2),
      "/",
      times[19].toFixed(2),
    );
  }
  await cancel((await responses.find((r) => r.ok).json()).code);
  assert.equal(await free(), 1);
  await book(big, [200]);
  assert.equal(await free(), 0);
  const session = { film: 1, starts: "2099-12-01T10:00" };
  for (const hall of [1, 2, 3])
    await request("admin/shows", { ...session, hall }, 201);
  await request(
    "admin/shows",
    { ...session, hall: 3, starts: "2099-12-01T10:10" },
    409,
  );
  console.log("Повторная бронь и пересечения сеансов проверены");
}

async function run() {
  execFileSync("dotnet", ["build", "-c", "Debug", "--nologo"], {
    cwd: __dirname,
    stdio: "inherit",
  });
  for (const name of ["schema.sql", "halls.sql"])
    copyFileSync(join(__dirname, name), join(dir, name));
  const app = spawn(
    "dotnet",
    [
      join(__dirname, "bin/Debug/net9.0/Prokat.dll"),
      "--urls",
      "http://127.0.0.1:0",
    ],
    {
      cwd: dir,
      env: { ...process.env, PROKAT_PASSWORD: password },
      stdio: ["ignore", "pipe", "inherit"],
    },
  );
  const closed = new Promise((resolve) => app.once("close", resolve));
  try {
    url = await new Promise((resolve, reject) => {
      app.stdout.on("data", (buf) => {
        const match = buf.toString().match(/http:\/\/127\.0\.0\.1:\d+/);
        if (match) resolve(match[0]);
      });
      app.on("error", reject);
      app.on("exit", () => reject(Error("Сервер остановлен")));
      setTimeout(() => reject(Error("Сервер не запустился")), 15000).unref();
    });
    await check();
  } finally {
    app.kill();
    await closed;
  }
}
run()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => rmSync(dir, { recursive: true, force: true }));
