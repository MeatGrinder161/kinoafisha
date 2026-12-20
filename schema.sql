CREATE TABLE films(
 id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL, genre TEXT NOT NULL,
 minutes INTEGER NOT NULL, age INTEGER NOT NULL, description TEXT NOT NULL, poster INTEGER NOT NULL
);
CREATE TABLE shows(
 id INTEGER PRIMARY KEY AUTOINCREMENT, film INTEGER NOT NULL REFERENCES films ON DELETE CASCADE,
 starts TEXT NOT NULL UNIQUE
);
CREATE TABLE bookings(
 code TEXT PRIMARY KEY, show INTEGER NOT NULL REFERENCES shows ON DELETE RESTRICT,
 name TEXT NOT NULL, email TEXT NOT NULL, phone TEXT NOT NULL, created TEXT NOT NULL,
 UNIQUE(code,show)
);
CREATE TABLE seats(
 show INTEGER NOT NULL, seat INTEGER NOT NULL CHECK(seat BETWEEN 1 AND 80), code TEXT NOT NULL,
 PRIMARY KEY(show,seat), FOREIGN KEY(code,show) REFERENCES bookings(code,show) ON DELETE CASCADE
);
INSERT INTO films(title,genre,minutes,age,description,poster) VALUES
('Берегись автомобиля','Детектив',89,12,'Страховой агент Юрий Деточкин угоняет машины у жуликов, а деньги от продажи переводит в детские дома. Дело ведёт его товарищ по народному театру.',1),
('Иван Васильевич меняет профессию','Комедия',93,6,'Машина времени открывает проход из московской квартиры в царские палаты. Управдом Бунша и вор Жорж Милославский оказываются в XVI веке.',2),
('Кин-дза-дза!','Фантастика',128,12,'Прораб и студент случайно переносятся на планету Плюк. Чтобы вернуться домой, им нужны спички и помощь двух странствующих артистов.',3),
('Бриллиантовая рука','Комедия',100,12,'В отпуске Семён Горбунков падает в переулке. Контрабандисты принимают его за своего курьера и прячут драгоценности в гипс.',4),
('Солярис','Фантастика',160,12,'Психолог Крис Кельвин прибывает на орбитальную станцию. Океан планеты материализует воспоминания людей, и Крис вновь встречает Хари.',5),
('Карнавальная ночь','Мюзикл',73,12,'Коллектив Дома культуры готовит новогодний вечер. Новый директор требует заменить весёлые номера докладами и лекцией о жизни на Марсе.',6);
