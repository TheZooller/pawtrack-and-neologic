# PawTrack & ТОВ «НЕОЛОДЖИК» — Практика 2026

Репозиторій містить вихідний код двох проєктів, виконаних у межах виробничо-технологічної практики (30.11.2026 – 27.12.2026):

- **Здобувач освіти:** Зайденцаль Артем Ігорович, група `4РП-10`
- **Заклад освіти:** ВСП «Одеський технічний фаховий коледж ОНТУ», спец. `121 «Інженерія програмного забезпечення»`
- **База практики:** ТОВ «НЕОЛОДЖИК» (ЄДРПОУ `30646553`, м. Одеса, Італійський б-р, 6)

## Структура репозиторію

- **`neologic_website/`** — адаптивний корпоративний веб-сайт ТОВ «НЕОЛОДЖИК» (HTML5, CSS3 Grid/Flexbox, Vanilla JS, світла/темна теми з `localStorage`, мобільне бургер-меню 375 px, клієнтська валідація форми).
- **`pawtrack_prototype/pawtrack_smartphone_web/`** — автономна мобільна вебверсія застосунку **PawTrack** (перевірена збірка на Android 13 / Chrome Mobile 131): HTML5 Geolocation API, **Leaflet v1.9.4 + OpenStreetMap** (з резервним шаром Esri), монотонний таймер `performance.now()`, офлайн-кеш `localStorage`, іконки Lucide, шрифт Golos Text.
- **`pawtrack_prototype/pawtrack_flutter/`** — кросплатформний вихідний проєкт на **Flutter 3.x / Dart >= 3.6**: `geolocator` (Foreground Service), `sqflite` (SQLite `O(1)` запис точок), `google_maps_flutter`, `image_picker`, тепла дизайн-система рівня WCAG AA.
- **`journals/`** — 3 повні JSON-журнали піших маршрутів в Одесі (`route_1_continuous.json`, `route_2_pause_30s.json`, `route_3_offline_1min.json`).
- **`CHANGELOG.md`** — перелік змін і всіх виправлених багів (`BUG-01`, `BUG-02`, `BUG-03` тощо).

## Гілки репозиторію

- `main` — фінальна інтегрована версія обох проєктів.
- `feat/neologic-website` — корпоративний веб-сайт ТОВ «НЕОЛОДЖИК».
- `feat/pawtrack-web` — мобільна вебверсія PawTrack.
- `feat/pawtrack-flutter` — вихідний проєкт Flutter / SQLite.
- `fix/tracking-bugs-and-logs` — документація баг-фіксів (`CHANGELOG.md`) і JSON-журнали польових маршрутів.

## Швидкий запуск

### Веб-сайт ТОВ «НЕОЛОДЖИК»
Відкрийте `neologic_website/index.html` у браузері або запустіть:
```bash
cd neologic_website
python -m http.server 8080
```

### Мобільна вебверсія PawTrack
```bash
cd pawtrack_prototype/pawtrack_smartphone_web
python -m http.server 8080
```
Для реального GPS на смартфоні потрібен **HTTPS** (або `localhost` через `adb reverse tcp:8080 tcp:8080`).

### Проєкт Flutter
Передайте ключ Google Maps у `android/local.properties` (`MAPS_API_KEY=...`) або через `--dart-define`:
```bash
cd pawtrack_prototype/pawtrack_flutter
flutter pub get
flutter run --release --dart-define=MAPS_API_KEY=YOUR_KEY
```
