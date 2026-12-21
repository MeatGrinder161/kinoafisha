using Microsoft.Data.Sqlite;
using Microsoft.AspNetCore.Authentication;
using System.Security.Claims;
using System.Net.Mail;

var builder = WebApplication.CreateBuilder(args);
var password = builder.Configuration["PROKAT_PASSWORD"];
if (string.IsNullOrWhiteSpace(password)) throw new Exception("Задайте PROKAT_PASSWORD");
builder.Services.AddAuthentication("admin").AddCookie("admin", o =>
{
    o.Cookie.SameSite = SameSiteMode.Strict;
    o.ExpireTimeSpan = TimeSpan.FromHours(4);
    o.Events.OnRedirectToLogin = ctx => { ctx.Response.StatusCode = 401; return Task.CompletedTask; };
});
builder.Services.AddAuthorization();
builder.Services.AddScoped(_ =>
{
    var db = new SqliteConnection("Data Source=prokat.db;Foreign Keys=True;Default Timeout=10");
    db.Open();
    return db;
});
var app = builder.Build();
app.UseDefaultFiles();
app.UseStaticFiles();
app.UseAuthentication();
app.UseAuthorization();
app.Use(async (ctx, next) =>
{
    ctx.Response.Headers.CacheControl = "no-store";
    try { await next(); }
    catch (SqliteException e) when (e.SqliteErrorCode == 19)
    {
        await Results.Conflict("Место или время занято. Проверьте также действующие брони.").ExecuteAsync(ctx);
    }
});
using (var scope = app.Services.CreateScope())
{
    var db = scope.ServiceProvider.GetRequiredService<SqliteConnection>();
    db.Run("PRAGMA journal_mode=WAL");
    if (db.Rows("SELECT name FROM sqlite_master WHERE name='halls'").Count == 0)
    {
        using var tx = db.BeginTransaction();
        var legacy = db.Rows("SELECT name FROM sqlite_master WHERE name='films'").Count != 0;
        if (legacy)
            db.Run("""
                ALTER TABLE shows RENAME TO old_shows;
                ALTER TABLE bookings RENAME TO old_bookings;
                ALTER TABLE seats RENAME TO old_seats;
                """);
        else
            db.Run(File.ReadAllText("schema.sql"));
        db.Run(File.ReadAllText("halls.sql"));
        if (legacy)
            db.Run("""
                INSERT INTO shows(id,film,hall,starts) SELECT id,film,1,starts FROM old_shows;
                INSERT INTO bookings SELECT * FROM old_bookings;
                INSERT INTO seats SELECT * FROM old_seats;
                DROP TABLE old_seats;
                DROP TABLE old_bookings;
                DROP TABLE old_shows;
                """);
        else
        {
            for (int hall = 1; hall <= 3; hall++)
            for (int day = 0; day < 14; day++)
            for (int i = 0; i < 6; i++)
            {
                var film = (i + day + (hall - 1) * 2) % 6 + 1;
                var start = DateTime.Today.AddDays(day).AddMinutes(480 + i * 170 + (hall - 1) * 15);
                db.Run("INSERT INTO shows(film,hall,starts) VALUES(@0,@1,@2)", film, hall, start.ToString("yyyy-MM-ddTHH:mm"));
            }
        }
        tx.Commit();
    }
    db.Run("""
        CREATE TABLE IF NOT EXISTS posters(
            film INTEGER PRIMARY KEY REFERENCES films ON DELETE CASCADE,
            image BLOB NOT NULL
        )
        """);
}
app.MapGet("/api/filters", (SqliteConnection db) => new
{
    halls = db.Rows("SELECT id,name,capacity FROM halls"),
    genres = db.Rows("SELECT DISTINCT genre FROM films ORDER BY genre").Select(row => row["genre"]),
    days = db.Rows("SELECT DISTINCT substr(starts,1,10) AS day FROM shows WHERE starts>@0 ORDER BY day", Now()).Select(row => row["day"])
});
app.MapGet("/api/films", (SqliteConnection db, string? genre, string? day) =>
    db.Rows("""
    SELECT *, EXISTS(SELECT 1 FROM posters WHERE film=films.id) AS uploaded,
    (SELECT coalesce(min(starts),'') FROM sessions s WHERE film=films.id AND starts>@2 AND (@1='' OR substr(starts,1,10)=@1)
        AND (SELECT count(*) FROM seats WHERE show=s.id)<s.capacity) AS next
    FROM films WHERE (@0='' OR genre=@0)
    AND (@1='' OR EXISTS(SELECT 1 FROM shows WHERE film=films.id AND substr(starts,1,10)=@1 AND starts>@2))
    ORDER BY id
    """, genre ?? "", day ?? "", Now()));
app.MapGet("/api/posters/{id:int}", (int id, SqliteConnection db) =>
{
    var rows = db.Rows("SELECT image FROM posters WHERE film=@0", id);
    return rows.Count == 0 ? Results.NotFound() : Results.File((byte[])rows[0]["image"], "image/jpeg");
});
app.MapGet("/api/shows", (SqliteConnection db, int film) =>
    db.Rows("SELECT *,capacity-(SELECT count(*) FROM seats WHERE show=sessions.id) AS free FROM sessions WHERE film=@0 AND starts>@1 ORDER BY starts", film, Now()));
app.MapGet("/api/shows/{id:int}/seats", (SqliteConnection db, int id) =>
    db.Rows("SELECT seat FROM seats WHERE show=@0", id));
app.MapGet("/api/bookings/{code}/active", (string code, SqliteConnection db) =>
    db.Rows("SELECT 1 FROM bookings WHERE code=@0", code).Count > 0);
app.MapPost("/api/bookings", (SqliteConnection db, Order o) =>
{
    if (o.Seats is not { Length: >= 1 and <= 5 }
        || o.Seats.Distinct().Count() != o.Seats.Length || string.IsNullOrWhiteSpace(o.Name)
        || o.Name.Length > 80 || !MailAddress.TryCreate(o.Email, out var mail) || mail.Address != o.Email
        || !System.Text.RegularExpressions.Regex.IsMatch(o.Phone ?? "", @"^\+?[0-9 ()-]{10,24}$")
        || o.Phone!.Count(char.IsAsciiDigit) is < 10 or > 15)
        return Results.BadRequest("Проверьте контакты и выберите от 1 до 5 мест.");
    using var tx = db.BeginTransaction(deferred: false);
    var info = db.Rows("SELECT title,starts,hall,room,width,capacity FROM sessions JOIN films ON films.id=film WHERE sessions.id=@0 AND starts>@1", o.Show, Now());
    if (info.Count == 0) return Results.Conflict("Сеанс уже недоступен.");
    if (o.Hall != Convert.ToInt32(info[0]["hall"]) || (o.Starts != null && (string)info[0]["starts"] != o.Starts))
        return Results.Conflict("Сеанс перенесён. Вернитесь к расписанию.");
    if (o.Seats.Any(n => n < 1 || n > Convert.ToInt32(info[0]["capacity"])))
        return Results.BadRequest("В этом зале нет такого места.");
    if (db.Rows("SELECT seat FROM seats WHERE show=@0", o.Show).Any(r => o.Seats.Contains(Convert.ToInt32(r["seat"]))))
        return Results.Conflict("Часть мест уже заняли. Проверьте оставшиеся места и подтвердите заказ.");
    var code = Guid.NewGuid().ToString("N")[..12].ToUpperInvariant();
    db.Run("INSERT INTO bookings VALUES(@0,@1,@2,@3,@4,@5)", code, o.Show, o.Name.Trim(), o.Email, o.Phone!, DateTime.UtcNow.ToString("O"));
    foreach (var n in o.Seats) db.Run("INSERT INTO seats VALUES(@0,@1,@2)", o.Show, n, code);
    tx.Commit();
    return Results.Json(new { code, info = info[0], o.Seats }, statusCode: 201);
});
app.MapPost("/api/login", async (Login input, HttpContext ctx) =>
{
    if (input.Password != password) return Results.Unauthorized();
    await ctx.SignInAsync("admin", new ClaimsPrincipal(new ClaimsIdentity(new[] { new Claim(ClaimTypes.Name, "admin") }, "admin")));
    return Results.NoContent();
});
var admin = app.MapGroup("/api/admin").RequireAuthorization();
admin.MapPost("/logout", async (HttpContext ctx) => await ctx.SignOutAsync("admin"));
admin.MapGet("/shows", (SqliteConnection db) => db.Rows("SELECT *,(SELECT count(*) FROM seats WHERE show=sessions.id) AS occupied,starts<=@0 AS past FROM sessions ORDER BY starts,hall", Now()));
admin.MapGet("/bookings", (SqliteConnection db, int? film, int? show, string? day) => db.Rows("""
    SELECT b.*,f.title,s.starts,s.room,s.width,group_concat(t.seat) AS places FROM bookings b
    JOIN sessions s ON s.id=b.show JOIN films f ON f.id=s.film JOIN seats t ON t.code=b.code
    WHERE (@0=0 OR f.id=@0) AND (@1=0 OR s.id=@1) AND (@2='' OR substr(s.starts,1,10)=@2)
    GROUP BY b.code ORDER BY b.created DESC
    """, film ?? 0, show ?? 0, day ?? ""));
admin.MapDelete("/bookings/{code}", (string code, SqliteConnection db) => Deleted(db.Run("DELETE FROM bookings WHERE code=@0", code)));
admin.MapDelete("/films/{id:int}", (int id, SqliteConnection db) => Deleted(db.Run("DELETE FROM films WHERE id=@0", id)));
admin.MapDelete("/shows/{id:int}", (int id, SqliteConnection db) => Deleted(db.Run("DELETE FROM shows WHERE id=@0", id)));
admin.MapPost("/films", (Film f, SqliteConnection db) => SaveFilm(db, f, 0));
admin.MapPut("/films/{id:int:min(1)}", (int id, Film f, SqliteConnection db) => SaveFilm(db, f, id));
admin.MapPost("/shows", (Session s, SqliteConnection db) => SaveShow(db, s, 0));
admin.MapPut("/shows/{id:int:min(1)}", (int id, Session s, SqliteConnection db) => SaveShow(db, s, id));
app.Run();

static string Now() => DateTime.Now.ToString("yyyy-MM-ddTHH:mm");
static IResult Deleted(int n) => n == 0 ? Results.NotFound() : Results.NoContent();
static IResult SaveFilm(SqliteConnection db, Film f, int id)
{
    if (new[] { f.Title, f.Genre, f.Description }.Any(string.IsNullOrWhiteSpace) || f.Minutes is < 1 or > 600 || f.Age is not (0 or 6 or 12 or 16 or 18) || f.Poster is < 1 or > 6)
        return Results.BadRequest("Проверьте поля фильма.");
    if (f.Image is { } image && (image.Length is < 4 or > 3000000 ||
        image[0] != 255 || image[1] != 216 || image[^2] != 255 || image[^1] != 217))
        return Results.BadRequest("Не удалось прочитать плакат.");
    using var tx = db.BeginTransaction();
    if (id > 0 && db.Rows("""
        SELECT 1 FROM shows a JOIN shows b ON a.hall=b.hall AND b.starts>a.starts
        WHERE a.film=@0 AND datetime(a.starts,'+'||@1||' minutes')>datetime(b.starts)
        """, id, f.Minutes).Count > 0) return Results.Conflict("Фильм пересекается со следующим сеансом.");
    var n = db.Run(id == 0 ? "INSERT INTO films(title,genre,minutes,age,description,poster) VALUES(@0,@1,@2,@3,@4,@5)" :
        "UPDATE films SET title=@0,genre=@1,minutes=@2,age=@3,description=@4,poster=@5 WHERE id=@6",
        f.Title.Trim(), f.Genre.Trim(), f.Minutes, f.Age, f.Description, f.Poster, id);
    if (n == 0) return Results.NotFound();
    if (f.Image != null)
        db.Run("INSERT OR REPLACE INTO posters(film,image) VALUES(COALESCE(NULLIF(@0,0),last_insert_rowid()),@1)", id, f.Image);
    else if (f.ResetPoster)
        db.Run("DELETE FROM posters WHERE film=@0", id);
    tx.Commit();
    return id == 0 ? Results.StatusCode(201) : Results.NoContent();
}
static IResult SaveShow(SqliteConnection db, Session s, int id)
{
    if (!DateTime.TryParseExact(s.Starts, "yyyy-MM-ddTHH:mm", null, System.Globalization.DateTimeStyles.None, out var time) || time <= DateTime.Now)
        return Results.BadRequest("Укажите будущее время.");
    using var tx = db.BeginTransaction();
    if (db.Rows("SELECT id FROM halls WHERE id=@0", s.Hall).Count == 0)
        return Results.BadRequest("Выберите зал.");
    var conflicts = db.Rows("""
        SELECT title,starts,f.minutes FROM shows s JOIN films f ON f.id=s.film WHERE s.id<>@0 AND s.hall=@3
        AND datetime(s.starts,'+'||f.minutes||' minutes')>datetime(@1)
        AND datetime(s.starts)<datetime(@1,'+'||(SELECT minutes FROM films WHERE id=@2)||' minutes')
        """, id, s.Starts, s.Film, s.Hall);
    if (conflicts.Count > 0)
    {
        var other = conflicts[0];
        var start = DateTime.Parse((string)other["starts"]);
        var end = start.AddMinutes(Convert.ToInt32(other["minutes"]));
        return Results.Conflict($"Зал занят с {start:dd.MM HH:mm} до {end:dd.MM HH:mm}. Фильм «{other["title"]}».");
    }
    var n = id == 0 ? db.Run("INSERT INTO shows(film,starts,hall) VALUES(@0,@1,@2)", s.Film, s.Starts, s.Hall) :
        db.Run("UPDATE shows SET starts=@0,hall=@3 WHERE id=@1 AND film=@2 AND NOT EXISTS(SELECT 1 FROM bookings WHERE show=@1)", s.Starts, id, s.Film, s.Hall);
    tx.Commit();
    if (n == 0) return Results.Conflict("Сеанс недоступен или есть бронирования.");
    return id == 0 ? Results.StatusCode(201) : Results.NoContent();
}
record Login(string Password);
record Film(string Title, string Genre, int Minutes, int Age, string Description, int Poster, byte[]? Image = null, bool ResetPoster = false);
record Session(int Film, string Starts, int Hall = 1);
record Order(int Show, string Name, string Email, string Phone, int[] Seats, string? Starts = null, int Hall = 1);
