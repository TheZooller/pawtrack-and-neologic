'use strict';

/* ==========================================================================
   PawTrack — Веб-демо мобільного застосунку для вигулу собак
   Інтегровані найкращі UX-патерни з аналізу аналогів (DogPack, Sniffspot,
   Dogo, Pet Sitter Profit, PetBacker):
   - Піни подій (Вода / Туалет / Фото) прямо на лінії маршруту
   - Мульти-вигул кількох собак одночасно з аватарами
   - Денна норма вигулу (час + дистанція) та нагадування про здоров’я
   - Жива карта безпеки й місць із фільтрами (Pet-friendly, Загублені собаки)
   - Швидкі слоти планування (Ранок / День / Вечір + тривалість)
   - Екран заробітку для ролі Вигульник та бейджи рівнів із прогресом
   - Стрічка спільноти з фільтрами (Компанія / Фотоконкурс), підпискою та коментарями
   ========================================================================== */

const STORAGE = {
  plan: 'pawtrack_plan_v1',
  session: 'pawtrack_active_session_v1',
  history: 'pawtrack_history_v1',
  rules: 'pawtrack_rules_v1',
  meta: 'pawtrack_meta_v2',
};

const MAX_WALK_SPEED_MPS = 25 / 3.6; // 6.94 м/с
const HOLD_FINISH_MS = 1500;
const GEO_FENCE_RADIUS_M = 500;
const RED_ZONE_RADIUS_M = 60;
const SHOP_DAILY_LIMIT = 2;
const DAILY_GOAL_MIN = 45;
const DAILY_GOAL_KM = 2.0;

const LOCATIONS = {
  'Старосінний сквер': { lat: 46.4694, lng: 30.7393, red: [46.4701, 30.7402], pop: [46.4689, 30.7385] },
  'Сквер Куликове поле': { lat: 46.4655, lng: 30.7438, red: [46.4663, 30.7448], pop: [46.4649, 30.7430] },
  'ЦПКіВ ім. Т.Г. Шевченка': { lat: 46.4754, lng: 30.7556, red: [46.4762, 30.7568], pop: [46.4748, 30.7544] },
};

const BEAGLE_PHOTO = 'https://images.dog.ceo/breeds/beagle/166407056_milo.jpg';
const CORGI_PHOTO = 'https://images.dog.ceo/breeds/pembroke/n02113023_7275.jpg';
const LABRADOR_PHOTO = 'https://images.dog.ceo/breeds/labrador/n02099712_4177.jpg';

const FALLBACK_DOG_SVG =
  'data:image/svg+xml;charset=UTF-8,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="160" height="160" viewBox="0 0 160 160">' +
      '<rect width="160" height="160" rx="80" fill="#E8DFD3"/>' +
      '<g fill="#7A716A">' +
        '<circle cx="52" cy="64" r="13"/>' +
        '<circle cx="80" cy="50" r="14"/>' +
        '<circle cx="108" cy="64" r="13"/>' +
        '<path d="M80 74c-18 0-32 14-32 29 0 10 8 17 18 17 6 0 10-3 14-3s8 3 14 3c10 0 18-7 18-17 0-15-14-29-32-29z"/>' +
      '</g>' +
    '</svg>'
  );

const DEFAULT_FEED_POSTS = [
  {
    id: 'fp1',
    dogName: 'Бруно',
    breed: 'Лабрадор',
    avatar: LABRADOR_PHOTO,
    location: 'ЦПКіВ ім. Т.Г. Шевченка',
    time: 'Сьогодні, 09:40',
    text: 'Пройшли 2,4 км по нижній алеї. Сьогодні майже немає людей, ідеально побігати з м’ячем.',
    photo: LABRADOR_PHOTO,
    lookingBuddy: true,
    isContest: true,
    likes: 12,
    liked: false,
    joined: false,
    joinCount: 2,
    comments: [{ author: 'Луна', text: 'Будемо там о 17:00!' }],
    isMine: false,
  },
  {
    id: 'fp2',
    dogName: 'Оскар',
    breed: 'Бігль',
    avatar: BEAGLE_PHOTO,
    location: 'Старосінний сквер',
    time: 'Вчора, 18:15',
    text: 'Вийдемо завтра о 17:30 на годинку — шукаємо спокійну компанію для прогулянки.',
    photo: '',
    lookingBuddy: true,
    isContest: false,
    likes: 5,
    liked: false,
    joined: false,
    joinCount: 1,
    comments: [],
    isMine: false,
  },
];

const DEFAULT_SAFETY_MARKS = [
  {
    id: 'm1',
    type: 'danger',
    loc: 'Старосінний сквер',
    lat: 46.4701,
    lng: 30.7402,
    text: 'Бродячі пси біля північного входу',
    confirmations: 4,
    updatedAt: Date.now() - 2 * 86400000,
  },
  {
    id: 'm2',
    type: 'convenient',
    loc: 'Сквер Куликове поле',
    lat: 46.4653,
    lng: 30.7434,
    text: 'Огороджений майданчик для тренувань і води',
    confirmations: 7,
    updatedAt: Date.now() - 3 * 86400000,
  },
  {
    id: 'm3',
    type: 'petfriendly',
    loc: 'ЦПКіВ ім. Т.Г. Шевченка',
    lat: 46.4751,
    lng: 30.7549,
    text: 'Кав’ярня біля арки: пускають із собаками, є миска з водою',
    confirmations: 9,
    updatedAt: Date.now() - 1 * 86400000,
  },
  {
    id: 'm4',
    type: 'lost',
    loc: 'Сквер Куликове поле',
    lat: 46.4660,
    lng: 30.7444,
    text: 'Бачили руду таксу в синьому нашийнику без власника',
    confirmations: 2,
    updatedAt: Date.now() - 43200000,
  },
];

const DEFAULT_META = {
  role: 'owner', // 'owner' | 'walker'
  user: { name: 'Артем Зайденцаль', email: 'artem@example.com' },
  activeDogId: 'rex',
  followedDogs: [],
  dogs: [
    {
      id: 'rex',
      name: 'Рекс',
      breed: 'Бігль',
      age: '3 роки',
      weight: '13,5 кг',
      note: 'Алергія на курку',
      photo: BEAGLE_PHOTO,
      xp: 0,
      health: [
        { id: 'h1', title: 'Обробка від кліщів (Сімпаріка)', date: '2026-12-20' },
        { id: 'h2', title: 'Комплексне щеплення', date: '2027-03-15' },
      ],
    },
    {
      id: 'luna',
      name: 'Луна',
      breed: 'Коргі пемброк',
      age: '2 роки',
      weight: '10,8 кг',
      note: 'Дружня, любить м’яч',
      photo: CORGI_PHOTO,
      xp: 0,
      health: [{ id: 'h3', title: 'Дегельмінтизація', date: '2026-12-28' }],
    },
  ],
  bones: 15,
  shopOwned: [],
  shopDailyDate: '',
  shopDailyCount: 0,
  safetyMarks: structuredClone(DEFAULT_SAFETY_MARKS),
  feedPosts: structuredClone(DEFAULT_FEED_POSTS),
  reviews: [
    { id: 'r1', author: 'Олена К.', stars: 5, text: 'Вигул пройшов вчасно, Рекс повернувся задоволений.', date: '15.12.2026' },
    { id: 'r2', author: 'Дмитро М.', stars: 5, text: 'Окреме дякую за фото та позначку про воду.', date: '12.12.2026' },
  ],
};

const SHOP_ITEMS = [
  { id: 'collar_terra', title: 'Теракотовий нашийник', price: 10 },
  { id: 'frame_moss', title: 'Рамка профілю «Мох»', price: 12 },
  { id: 'badge_odessa', title: 'Значок «Південь»', price: 15 },
  { id: 'bg_park', title: 'Фон «Парк Шевченка»', price: 20 },
];

const CLUBS = {
  beagle: { name: 'Біглі Одеси', goalKm: 300, currentKm: 214, members: 48, leader: 'Рекс (18,4 км)' },
  corgi: { name: 'Коргі України', goalKm: 500, currentKm: 412, members: 124, leader: 'Луна (24,1 км)' },
  husky: { name: 'Хаскі Півдня', goalKm: 800, currentKm: 530, members: 63, leader: 'Норд (39,0 км)' },
};

const RADAR_ORDERS = [
  { id: 'ord1', dog: 'Бруно (Лабрадор)', avatar: LABRADOR_PHOTO, owner: 'Ірина С.', rating: '4,9', loc: 'Старосінний сквер', time: 'Сьогодні, 16:00', duration: 30, price: 140, dist: '0,4 км' },
  { id: 'ord2', dog: 'Міло (Бігль)', avatar: BEAGLE_PHOTO, owner: 'Максим В.', rating: '4,8', loc: 'Сквер Куликове поле', time: 'Сьогодні, 17:30', duration: 20, price: 120, dist: '0,9 км' },
  { id: 'ord3', dog: 'Луна (Коргі)', avatar: CORGI_PHOTO, owner: 'Наталія П.', rating: '5,0', loc: 'ЦПКіВ ім. Т.Г. Шевченка', time: 'Завтра, 09:30', duration: 45, price: 200, dist: '1,6 км' },
];

const EVENT_PIN_COLORS = {
  water: { color: '#2E7D6B', label: 'Вода' },
  toilet: { color: '#D99B26', label: 'Туалет' },
  photo: { color: '#D45A2C', label: 'Фото' },
};

const MARK_TYPE_META = {
  danger: { label: 'Небезпека', cls: 'danger', color: '#C93A2E' },
  convenient: { label: 'Майданчик', cls: 'moss', color: '#4F7A5A' },
  petfriendly: { label: 'Pet-friendly', cls: 'amber', color: '#D99B26' },
  lost: { label: 'Загублені', cls: 'danger', color: '#2B2622' },
  favorite: { label: 'Улюблене', cls: 'amber', color: '#E2693A' },
};

/* --- Стан застосунку --- */
let rules = loadJson(STORAGE.rules, { intervalSec: 5, minDistM: 4, maxAccM: 25, simDenyGeo: false, simOffline: false });
let meta = loadJson(STORAGE.meta, structuredClone(DEFAULT_META));
let plan = loadJson(STORAGE.plan, null);
let history = loadJson(STORAGE.history, []);
let session = null;
let currentSummaryRecord = null;
let currentScreen = 'home';

let selectedWalkDogIds = [];
let pendingImmediateMode = null;
let currentMapFilter = 'all';
let currentFeedFilter = 'all';
let openCommentPostIds = new Set();

let tickTimer = null;
let geoWatchId = null;
let isFinishing = false;
let debugEnabled = false;
let versionTapCount = 0;
let versionTapResetTimer = null;
let holdTimer = null;
let holdStartedAt = 0;
let holdHintTimer = null;
let lastDemoStepIdx = 0;
let consecutiveSpeedRejects = 0;
let secondsSinceLastPersist = 0;
let resumeMonoMs = null;
let editingDogId = null;
let pendingDogPhoto = '';
let pendingPostPhoto = '';

let liveMap = null;
let liveLayers = null;
let summaryMap = null;
let summaryLayers = null;
let safetyMap = null;
let safetyLayers = null;

/* --- Допоміжні функції --- */
const $ = (id) => document.getElementById(id);

function loadJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function saveJson(key, val) {
  try {
    localStorage.setItem(key, JSON.stringify(val));
  } catch {
    // Ігноруємо помилку переповнення квоти
  }
}

function fmtKm(meters) {
  return (meters / 1000).toFixed(3).replace('.', ',');
}

function fmtShortKm(km) {
  return Number(km).toFixed(1).replace('.', ',');
}

function fmtDuration(ms) {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function fmtDateTime(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('uk-UA', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
}

function fmtTimeNow() {
  return new Date().toLocaleTimeString('uk-UA', { hour: '2-digit', minute: '2-digit' });
}

function localDateStr(d = new Date()) {
  const dt = d instanceof Date ? d : new Date(d);
  if (Number.isNaN(dt.getTime())) return '';
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const day = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function parseLocalDateMs(ymd) {
  const parts = String(ymd || '').split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return Date.now();
  return new Date(parts[0], parts[1] - 1, parts[2], 0, 0, 0, 0).getTime();
}

function pluralUk(n, one, few, many) {
  const abs = Math.abs(n) % 100;
  const n1 = abs % 10;
  if (abs > 10 && abs < 20) return many;
  if (n1 > 1 && n1 < 5) return few;
  if (n1 === 1) return one;
  return many;
}

function parseAgeNum(val) {
  if (val === null || val === undefined || val === '') return '';
  const m = String(val).match(/\d+/);
  return m ? Number(m[0]) : '';
}

function formatAgeUk(num) {
  if (num === '' || num === null || Number.isNaN(Number(num))) return '';
  const n = Math.max(0, Math.min(30, Math.round(Number(num))));
  if (n === 0) return 'до 1 року';
  return `${n} ${pluralUk(n, 'рік', 'роки', 'років')}`;
}

function parseWeightNum(val) {
  if (val === null || val === undefined || val === '') return '';
  const m = String(val).replace(',', '.').match(/\d+(\.\d+)?/);
  return m ? Number(m[0]) : '';
}

function formatWeightUk(num) {
  if (num === '' || num === null || Number.isNaN(Number(num))) return '';
  const n = Number(num);
  return `${String(Number(n.toFixed(1))).replace('.', ',')} кг`;
}

function escapeHtml(str) {
  return String(str)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function haversineM(lat1, lng1, lat2, lng2) {
  const R = 6371000;
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function getActiveDog() {
  return meta.dogs.find((d) => d.id === meta.activeDogId) || meta.dogs[0];
}

function ensureSelectedWalkDogs() {
  selectedWalkDogIds = selectedWalkDogIds.filter((id) => meta.dogs.some((d) => d.id === id));
  if (!selectedWalkDogIds.length) {
    selectedWalkDogIds = [getActiveDog().id];
  }
}

function isOfflineNow() {
  return rules.simOffline || !navigator.onLine;
}

function refreshIcons() {
  if (window.lucide && typeof window.lucide.createIcons === 'function') {
    window.lucide.createIcons();
  }
}

function vibrate(pattern) {
  if (navigator.vibrate) {
    try {
      navigator.vibrate(pattern);
    } catch {
      // ignore
    }
  }
}

function showGeoAlert(msg, kind = 'error') {
  const el = $('geoAlert');
  if (!msg) {
    el.classList.add('hidden');
    el.textContent = '';
  } else {
    el.className = `banner ${kind === 'info' ? 'info' : 'error'}`;
    el.textContent = msg;
  }
}

function showSafetyWarning(msg) {
  const el = $('safetyWarning');
  if (!msg) {
    el.classList.add('hidden');
    el.textContent = '';
  } else {
    el.textContent = msg;
    el.classList.remove('hidden');
  }
}

function updateHeaderBones() {
  const el = $('headerBonesVal');
  if (el) el.textContent = String(meta.bones || 0);
}

function updateActiveWalkBanner() {
  const bar = $('activeWalkBanner');
  if (!bar) return;
  if (!session || currentScreen === 'active') {
    bar.classList.add('hidden');
    return;
  }
  const prefix = session.state === 'RUNNING' ? 'Вигул триває' : 'Вигул на паузі';
  $('activeWalkBannerText').textContent = `${prefix} · ${fmtDuration(getActiveMs())}`;
  bar.classList.remove('hidden');
}

/* --- Міграція кешу та нових полів --- */
function migrateMeta() {
  if (!Array.isArray(meta.dogs) || !meta.dogs.length) {
    meta.dogs = structuredClone(DEFAULT_META.dogs);
  }
  let changed = false;
  for (const d of meta.dogs) {
    if (d.photo && d.photo.includes('1505628346881-b72b27e84530')) {
      d.photo = BEAGLE_PHOTO;
      changed = true;
    }
    if (d.photo && d.photo.includes('1546527868-ccb7ee7dfa6a')) {
      d.photo = CORGI_PHOTO;
      changed = true;
    }
    if (typeof d.xp !== 'number') {
      d.xp = 0;
      changed = true;
    }
    if (!Array.isArray(d.health)) {
      d.health =
        d.id === 'rex'
          ? [
              { id: 'h1', title: 'Обробка від кліщів (Сімпаріка)', date: '2026-12-20' },
              { id: 'h2', title: 'Комплексне щеплення', date: '2027-03-15' },
            ]
          : [];
      changed = true;
    }
  }
  if (!meta.dogs.some((d) => d.id === meta.activeDogId)) {
    meta.activeDogId = meta.dogs[0].id;
    changed = true;
  }
  if (!Array.isArray(meta.followedDogs)) {
    meta.followedDogs = [];
    changed = true;
  }
  if (!Array.isArray(meta.feedPosts)) {
    meta.feedPosts = structuredClone(DEFAULT_FEED_POSTS);
    changed = true;
  } else {
    for (const p of meta.feedPosts) {
      if (!Array.isArray(p.comments)) {
        p.comments = p.id === 'fp1' ? [{ author: 'Луна', text: 'Будемо там о 17:00!' }] : [];
        changed = true;
      }
      if (typeof p.isContest !== 'boolean') {
        p.isContest = p.id === 'fp1';
        changed = true;
      }
    }
  }
  if (!Array.isArray(meta.safetyMarks) || !meta.safetyMarks.length) {
    meta.safetyMarks = structuredClone(DEFAULT_SAFETY_MARKS);
    changed = true;
  } else {
    for (const m of meta.safetyMarks) {
      if (typeof m.lat !== 'number' || typeof m.lng !== 'number') {
        const base = LOCATIONS[m.loc] || LOCATIONS['Старосінний сквер'];
        m.lat = Number((base.lat + (Math.random() - 0.5) * 0.0014).toFixed(6));
        m.lng = Number((base.lng + (Math.random() - 0.5) * 0.0014).toFixed(6));
        changed = true;
      }
    }
    if (!meta.safetyMarks.some((m) => m.type === 'petfriendly')) {
      meta.safetyMarks.push(structuredClone(DEFAULT_SAFETY_MARKS[2]));
      changed = true;
    }
    if (!meta.safetyMarks.some((m) => m.type === 'lost')) {
      meta.safetyMarks.push(structuredClone(DEFAULT_SAFETY_MARKS[3]));
      changed = true;
    }
  }
  if (plan?.dogIds && Array.isArray(plan.dogIds)) {
    selectedWalkDogIds = [...plan.dogIds];
  }
  ensureSelectedWalkDogs();
  if (changed) saveJson(STORAGE.meta, meta);
  updateHeaderBones();
}

/* --- Навігація (суворо 4 вкладки під роль) --- */
function getNavTabs() {
  if (meta.role === 'walker') {
    return [
      { id: 'radar', label: 'Радар', icon: 'radar' },
      { id: 'active', label: 'Активний', icon: 'navigation' },
      { id: 'walks', label: 'Історія', icon: 'history' },
      { id: 'profile', label: 'Профіль', icon: 'user' },
    ];
  }
  return [
    { id: 'home', label: 'Головна', icon: 'home' },
    { id: 'walks', label: 'Вигули', icon: 'footprints' },
    { id: 'map', label: 'Карта', icon: 'map' },
    { id: 'profile', label: 'Профіль', icon: 'user' },
  ];
}

function renderBottomNav() {
  const nav = $('bottomNav');
  const tabs = getNavTabs();
  nav.innerHTML = tabs
    .map(
      (t) => `
      <button type="button" class="nav-item ${currentScreen === t.id ? 'active' : ''}" data-screen="${t.id}">
        <i data-lucide="${t.icon}"></i>
        <span>${t.label}</span>
      </button>`
    )
    .join('');

  nav.querySelectorAll('.nav-item').forEach((btn) => {
    btn.addEventListener('click', () => navigate(btn.dataset.screen));
  });
  refreshIcons();
}

function navigate(screenId) {
  currentScreen = screenId;
  document.querySelectorAll('.screen').forEach((el) => el.classList.remove('active'));
  const target = $(`screen-${screenId}`);
  if (target) target.classList.add('active');
  renderBottomNav();
  updateActiveWalkBanner();

  if (screenId === 'active') {
    renderWalkDogsBar();
    ensureLiveMap();
    setTimeout(() => liveMap && liveMap.invalidateSize(), 80);
  }
  if (screenId === 'summary') {
    ensureSummaryMap();
    setTimeout(() => {
      if (summaryMap) {
        summaryMap.invalidateSize();
        drawSummaryRoute(currentSummaryRecord);
      }
    }, 80);
  }
  if (screenId === 'walks') {
    renderPlanForm();
    renderHistory();
  }
  if (screenId === 'map') {
    ensureSafetyMap();
    renderSafetyMarks();
    setTimeout(() => safetyMap && safetyMap.invalidateSize(), 80);
  }
  if (screenId === 'radar') renderRadar();
  if (screenId === 'profile') renderProfile();
  if (screenId === 'home') renderHome();
}

/* --- Карти Leaflet (OpenStreetMap без API-ключа + резерв Esri) --- */
const TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const TILE_FALLBACK_URL = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}';
const TILE_ATTR = '&copy; OpenStreetMap contributors';

function addMutedTileLayer(mapInstance) {
  const layer = L.tileLayer(TILE_URL, { attribution: TILE_ATTR, maxZoom: 19 }).addTo(mapInstance);
  let switched = false;
  layer.on('tileerror', () => {
    if (!switched) {
      switched = true;
      layer.setUrl(TILE_FALLBACK_URL);
    }
  });
  return layer;
}

function ensureLiveMap() {
  if (liveMap || !window.L) return;
  const loc = LOCATIONS[plan?.location] || LOCATIONS['Старосінний сквер'];
  liveMap = L.map('liveMap', { zoomControl: false, attributionControl: false }).setView([loc.lat, loc.lng], 16);
  addMutedTileLayer(liveMap);

  liveLayers = {
    zones: L.layerGroup().addTo(liveMap),
    route: L.layerGroup().addTo(liveMap),
    events: L.layerGroup().addTo(liveMap),
    marker: L.circleMarker([loc.lat, loc.lng], {
      radius: 7,
      fillColor: '#D45A2C',
      color: '#FFFFFF',
      weight: 2.5,
      fillOpacity: 1,
    }).addTo(liveMap),
  };
  drawLiveZones(loc);
  drawLiveRoute();
}

function drawLiveZones(loc) {
  if (!liveLayers) return;
  liveLayers.zones.clearLayers();
  L.circle([loc.lat, loc.lng], {
    radius: GEO_FENCE_RADIUS_M,
    color: '#4F7A5A',
    weight: 1.5,
    dashArray: '6 6',
    fillOpacity: 0.03,
  }).addTo(liveLayers.zones);
  L.circle(loc.pop, {
    radius: 70,
    color: '#4F7A5A',
    weight: 1,
    fillColor: '#4F7A5A',
    fillOpacity: 0.14,
  }).addTo(liveLayers.zones);
  L.circle(loc.red, {
    radius: RED_ZONE_RADIUS_M,
    color: '#C93A2E',
    weight: 1.5,
    fillColor: '#C93A2E',
    fillOpacity: 0.2,
  }).addTo(liveLayers.zones);
}

function buildRouteSegments(points) {
  const segments = [];
  let current = [];
  for (const pt of points || []) {
    if (pt.segmentBreak && current.length) {
      segments.push(current);
      current = [];
    }
    current.push([pt.lat, pt.lng]);
  }
  if (current.length) segments.push(current);
  return segments;
}

function drawEventPins(layerGroup, eventLog) {
  if (!layerGroup || !Array.isArray(eventLog)) return;
  for (const ev of eventLog) {
    if (typeof ev.lat !== 'number' || typeof ev.lng !== 'number') continue;
    const cfg = EVENT_PIN_COLORS[ev.type] || EVENT_PIN_COLORS.water;
    L.circleMarker([ev.lat, ev.lng], {
      radius: 6,
      fillColor: cfg.color,
      color: '#FFFFFF',
      weight: 2,
      fillOpacity: 1,
    })
      .bindTooltip(`${ev.time || ''} · ${cfg.label}`, { direction: 'top' })
      .addTo(layerGroup);
  }
}

function drawLiveRoute() {
  if (!liveLayers || !liveMap) return;
  liveLayers.route.clearLayers();
  liveLayers.events.clearLayers();
  const pts = session?.points || [];
  if (!pts.length) return;

  for (const seg of buildRouteSegments(pts)) {
    if (seg.length >= 2) {
      L.polyline(seg, { color: '#E2693A', weight: 5, opacity: 0.95, lineCap: 'round', lineJoin: 'round' }).addTo(
        liveLayers.route
      );
    }
  }
  drawEventPins(liveLayers.events, session?.eventLog);
  const last = pts[pts.length - 1];
  liveLayers.marker.setLatLng([last.lat, last.lng]);
  liveMap.panTo([last.lat, last.lng], { animate: true, duration: 0.35 });
}

function ensureSummaryMap() {
  if (summaryMap || !window.L) return;
  summaryMap = L.map('summaryMap', { zoomControl: false, attributionControl: false }).setView([46.4694, 30.7393], 15);
  addMutedTileLayer(summaryMap);
  summaryLayers = L.layerGroup().addTo(summaryMap);
}

function drawSummaryRoute(record) {
  if (!summaryMap || !summaryLayers) return;
  summaryLayers.clearLayers();
  const pts = record?.points || [];
  if (!pts.length) return;

  const allCoords = pts.map((p) => [p.lat, p.lng]);
  for (const seg of buildRouteSegments(pts)) {
    if (seg.length >= 2) {
      L.polyline(seg, { color: '#E2693A', weight: 5, opacity: 0.95, lineCap: 'round', lineJoin: 'round' }).addTo(
        summaryLayers
      );
    }
  }
  L.circleMarker(allCoords[0], { radius: 6, fillColor: '#4F7A5A', color: '#FFFFFF', weight: 2, fillOpacity: 1 })
    .bindTooltip(allCoords.length === 1 ? 'Точка вигулу' : 'Старт')
    .addTo(summaryLayers);
  if (allCoords.length >= 2) {
    L.circleMarker(allCoords[allCoords.length - 1], {
      radius: 6,
      fillColor: '#C93A2E',
      color: '#FFFFFF',
      weight: 2,
      fillOpacity: 1,
    })
      .bindTooltip('Фініш')
      .addTo(summaryLayers);
  }

  drawEventPins(summaryLayers, record.eventLog);

  if (allCoords.length === 1) {
    summaryMap.setView(allCoords[0], 16);
  } else {
    const bounds = L.latLngBounds(allCoords);
    summaryMap.fitBounds(bounds, { padding: [24, 24], maxZoom: 17 });
  }
}

function ensureSafetyMap() {
  if (safetyMap || !window.L) return;
  safetyMap = L.map('safetyMap', { zoomControl: false, attributionControl: false }).setView([46.4702, 30.7460], 13);
  addMutedTileLayer(safetyMap);
  safetyLayers = L.layerGroup().addTo(safetyMap);
}

/* --- Мережа та правила Debug --- */
function updateNetworkBadge() {
  const badge = $('netBadge');
  const offline = isOfflineNow();
  badge.textContent = offline ? 'Офлайн' : 'Онлайн';
  badge.classList.toggle('offline', offline);
  badge.classList.toggle('online', !offline);
}

function renderRulesDrawer() {
  $('ruleIntervalSec').value = rules.intervalSec;
  $('ruleMinDistM').value = rules.minDistM;
  $('ruleMaxAccM').value = rules.maxAccM;
  $('simDenyGeo').checked = Boolean(rules.simDenyGeo);
  $('simOffline').checked = Boolean(rules.simOffline);
}

/* --- Статистика та денна норма --- */
function recordIncludesDog(rec, dog) {
  if (Array.isArray(rec.dogIds) && rec.dogIds.includes(dog.id)) return true;
  if (rec.dogId === dog.id) return true;
  if (!rec.dogId && !rec.dogIds && String(rec.dogName || '').includes(dog.name)) return true;
  return false;
}

function getDogWalkStats(dog) {
  const dogWalks = history.filter((h) => recordIncludesDog(h, dog));
  const totalM = dogWalks.reduce((s, h) => s + (h.distanceM || 0), 0);
  return { count: dogWalks.length, km: totalM / 1000 };
}

function getDogTodayProgress(dog) {
  const todayPrefix = localDateStr();
  const todayWalks = history.filter(
    (h) => recordIncludesDog(h, dog) && localDateStr(h.finishedAt) === todayPrefix
  );
  const min = Math.round(todayWalks.reduce((s, h) => s + (h.activeMs || 0), 0) / 60000);
  const km = todayWalks.reduce((s, h) => s + (h.distanceM || 0), 0) / 1000;
  return { walks: todayWalks.length, min, km };
}

function buildDailyGoalHtml(dog) {
  const prog = getDogTodayProgress(dog);
  const minPct = Math.min(100, Math.round((prog.min / DAILY_GOAL_MIN) * 100));
  const kmPct = Math.min(100, Math.round((prog.km / DAILY_GOAL_KM) * 100));
  return `
    <div>
      <div class="row-between">
        <span class="muted">Активний час (${escapeHtml(dog.name)})</span>
        <strong>${prog.min} / ${DAILY_GOAL_MIN} хв</strong>
      </div>
      <div class="progress-track"><div class="progress-bar" style="width:${minPct}%"></div></div>
    </div>
    <div>
      <div class="row-between">
        <span class="muted">Дистанція сьогодні</span>
        <strong>${fmtShortKm(prog.km)} / ${fmtShortKm(DAILY_GOAL_KM)} км</strong>
      </div>
      <div class="progress-track"><div class="progress-bar terra" style="width:${kmPct}%"></div></div>
    </div>
  `;
}

/* --- Головний екран --- */
function renderHome() {
  const dog = getActiveDog();
  updateHeaderBones();

  const chips = $('dogChipsRow');
  chips.innerHTML =
    meta.dogs
      .map(
        (d) =>
          `<button type="button" class="dog-chip ${d.id === dog.id ? 'active' : ''}" data-dog-id="${escapeHtml(d.id)}">${escapeHtml(d.name)}</button>`
      )
      .join('') +
    `<button type="button" class="dog-chip add-chip" id="chipAddDogBtn">+ Додати</button>`;

  chips.querySelectorAll('[data-dog-id]').forEach((btn) => {
    btn.addEventListener('click', () => {
      meta.activeDogId = btn.dataset.dogId;
      selectedWalkDogIds = [meta.activeDogId];
      saveJson(STORAGE.meta, meta);
      renderHome();
    });
  });
  $('chipAddDogBtn').addEventListener('click', () => openDogModal(null));

  const img = $('dogPhoto');
  img.onerror = () => {
    img.onerror = null;
    img.src = FALLBACK_DOG_SVG;
  };
  img.src = dog.photo || FALLBACK_DOG_SVG;
  img.alt = `Фото собаки ${dog.name}`;

  $('dogNameTitle').textContent = dog.name;
  const parts = [dog.breed, dog.age, dog.weight].filter((v) => v && String(v).trim());
  $('dogSubMeta').textContent = parts.length ? parts.join(' · ') : 'Профіль собаки';

  const noteEl = $('dogNoteLine');
  if (dog.note && dog.note.trim()) {
    noteEl.textContent = dog.note.trim();
    noteEl.classList.remove('hidden');
  } else {
    noteEl.classList.add('hidden');
  }

  const dogStats = getDogWalkStats(dog);
  const totalKmAll = history.reduce((s, h) => s + (h.distanceM || 0), 0) / 1000;
  $('dogStatsLine').textContent = `${fmtShortKm(dogStats.km)} км · ${dog.xp || 0} XP`;

  $('homeDailyGoalCard').innerHTML = buildDailyGoalHtml(dog);

  if (plan) {
    const modeLabel = plan.mode === 'walker' ? 'Заявка вигульнику' : 'Самостійний вигул';
    const dogsLabel = plan.dogNames ? ` · ${plan.dogNames}` : '';
    $('activePlanText').textContent = `${plan.location} · ${fmtDateTime(plan.dateTime)} · ${plan.duration} хв (${modeLabel}${dogsLabel})`;
    $('activePlanText').classList.remove('muted');
    $('goToWalkBtn').classList.remove('hidden');
  } else {
    $('activePlanText').textContent = `План вигулу ще не створено (${dog.name}).`;
    $('activePlanText').classList.add('muted');
    $('goToWalkBtn').classList.add('hidden');
  }

  $('statWeekKm').textContent = fmtShortKm(totalKmAll);
  $('statBones').textContent = String(meta.bones);
  $('statWalks').textContent = String(history.length);

  renderHealthList();
}

function renderHealthList() {
  const dog = getActiveDog();
  if (!Array.isArray(dog.health)) dog.health = [];
  const list = $('healthList');
  if (!dog.health.length) {
    list.innerHTML = `<div class="empty-state">Нагадувань поки немає (${escapeHtml(dog.name)}).</div>`;
    return;
  }
  const now = new Date();
  const todayMs = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  list.innerHTML = dog.health
    .map((item) => {
      const targetMs = parseLocalDateMs(item.date);
      const diffDays = Math.round((targetMs - todayMs) / 86400000);
      let tagCls = 'moss';
      let tagLbl = item.date.split('-').reverse().join('.');
      if (diffDays < 0) {
        tagCls = 'danger';
        tagLbl = `Прострочено (${Math.abs(diffDays)} дн.)`;
      } else if (diffDays === 0) {
        tagCls = 'amber';
        tagLbl = 'Сьогодні';
      } else if (diffDays <= 7) {
        tagCls = 'amber';
        tagLbl = `Через ${diffDays} дн.`;
      }
      return `
        <div class="health-item">
          <div style="min-width:0;">
            <strong>${escapeHtml(item.title)}</strong>
            <div class="muted">${escapeHtml(dog.name)}</div>
          </div>
          <div style="display:flex;align-items:center;gap:6px;flex-shrink:0;">
            <span class="tag ${tagCls}">${tagLbl}</span>
            <button type="button" class="event-del" data-del-health="${escapeHtml(item.id)}" title="Видалити">&times;</button>
          </div>
        </div>`;
    })
    .join('');

  list.querySelectorAll('[data-del-health]').forEach((btn) => {
    btn.addEventListener('click', () => {
      dog.health = dog.health.filter((h) => h.id !== btn.dataset.delHealth);
      saveJson(STORAGE.meta, meta);
      renderHealthList();
    });
  });
}

/* --- Планування, слоти, мульти-вибір собак та історія --- */
function updatePlanFormTitle() {
  const mode = $('planMode').value;
  $('planFormTitle').textContent = mode === 'walker' ? 'Створити заявку (120 грн)' : 'Запланувати вигул';
}

function renderPlanDogsPicker() {
  ensureSelectedWalkDogs();
  const box = $('planDogsPicker');
  if (!box) return;
  box.innerHTML = meta.dogs
    .map((d) => {
      const sel = selectedWalkDogIds.includes(d.id);
      return `
        <button type="button" class="avatar-pill ${sel ? 'selected' : ''}" data-pick-dog="${escapeHtml(d.id)}">
          <img src="${escapeHtml(d.photo || FALLBACK_DOG_SVG)}" alt="" onerror="this.onerror=null;this.src='${FALLBACK_DOG_SVG}'" />
          <span>${escapeHtml(d.name)}</span>
        </button>`;
    })
    .join('');

  box.querySelectorAll('[data-pick-dog]').forEach((btn) => {
    btn.addEventListener('click', () => {
      toggleWalkDogSelection(btn.dataset.pickDog);
      renderPlanDogsPicker();
      renderWalkDogsBar();
    });
  });
}

function toggleWalkDogSelection(dogId) {
  if (selectedWalkDogIds.includes(dogId)) {
    if (selectedWalkDogIds.length > 1) {
      selectedWalkDogIds = selectedWalkDogIds.filter((id) => id !== dogId);
    }
  } else {
    selectedWalkDogIds.push(dogId);
  }
}

function renderPlanForm() {
  const isWalker = meta.role === 'walker';
  $('planSection').classList.toggle('hidden', isWalker);
  const earnBox = $('walkerHistoryEarnings');
  earnBox.classList.toggle('hidden', !isWalker);
  if (isWalker) {
    earnBox.innerHTML = buildWalkerEarningsHtml();
  }

  if (plan) {
    $('planMode').value = plan.mode || 'self';
    $('planLocation').value = plan.location || 'Старосінний сквер';
    if (plan.dateTime) $('planDateTime').value = plan.dateTime;
    $('planDuration').value = plan.duration || 30;
    $('planNote').value = plan.note || '';
    if (Array.isArray(plan.dogIds) && plan.dogIds.length) {
      selectedWalkDogIds = [...plan.dogIds];
    }
  }
  renderPlanDogsPicker();
  syncDurationSlotHighlight();
  updatePlanFormTitle();
}

function syncDurationSlotHighlight() {
  const val = String($('planDuration').value);
  document.querySelectorAll('#planDurSlots .slot-chip').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.dur === val);
  });
}

function buildWalkerEarningsHtml() {
  const walkerJobs = history.filter((h) => h.mode === 'walker');
  const completedCount = walkerJobs.length + 12; // 12 базових замовлень за місяць + нові
  const earnedUah = 1680 + walkerJobs.length * 140;
  const avgCheck = Math.round(earnedUah / completedCount);
  const totalKm = (18.4 + walkerJobs.reduce((s, h) => s + (h.distanceM || 0), 0) / 1000).toFixed(1).replace('.', ',');
  return `
    <div class="earnings-card">
      <div>
        <span class="muted">Чистий дохід за грудень</span>
        <div class="earnings-big">${earnedUah} грн</div>
      </div>
      <div class="earnings-subgrid">
        <div><strong class="stat-val" style="font-size:16px;">${completedCount}</strong><div class="stat-lbl">вигулів</div></div>
        <div><strong class="stat-val" style="font-size:16px;">${avgCheck} грн</strong><div class="stat-lbl">сер. чек</div></div>
        <div><strong class="stat-val" style="font-size:16px;">${totalKm} км</strong><div class="stat-lbl">пройдено</div></div>
      </div>
    </div>
  `;
}

function renderHistory() {
  const isWalker = meta.role === 'walker';
  $('planSection').classList.toggle('hidden', isWalker);
  $('walkerHistoryEarnings').classList.toggle('hidden', !isWalker);
  if (isWalker) $('walkerHistoryEarnings').innerHTML = buildWalkerEarningsHtml();

  $('historyCount').textContent = String(history.length);
  const list = $('historyList');
  if (!history.length) {
    list.innerHTML = '<div class="empty-state">Поки немає збережених вигулів.</div>';
    return;
  }
  list.innerHTML = history
    .map(
      (rec) => `
      <article class="list-item clickable" data-id="${escapeHtml(rec.id)}">
        <div class="row-between">
          <strong>${escapeHtml(rec.location)}</strong>
          <span class="tag ${rec.mode === 'walker' ? 'moss' : 'neutral'}">${fmtDateTime(rec.finishedAt)}</span>
        </div>
        <div class="muted">
          ${escapeHtml(rec.dogName)} · ${fmtDuration(rec.activeMs)} · ${fmtKm(rec.distanceM)} км · ${rec.points.length} ${pluralUk(rec.points.length, 'точка', 'точки', 'точок')}
          ${rec.offlinePoints > 0 ? ` · офлайн: ${rec.offlinePoints}` : ''}
        </div>
      </article>`
    )
    .join('');

  list.querySelectorAll('.list-item').forEach((el) => {
    el.addEventListener('click', () => {
      const rec = history.find((h) => h.id === el.dataset.id);
      if (rec) openSummary(rec);
    });
  });
}

function generateDemoTrack(startLat, startLng, count, stepLat, stepLng, pauseAt = -1, offlineCount = 0) {
  const pts = [];
  const baseTs = Date.now() - count * 5000;
  let lat = startLat;
  let lng = startLng;
  for (let i = 0; i < count; i++) {
    const segmentBreak = i === pauseAt;
    if (segmentBreak) {
      lat += stepLat * 3;
      lng += stepLng * 2;
    } else if (i > 0) {
      lat += stepLat + Math.sin(i / 4) * 0.000004;
      lng += stepLng + Math.cos(i / 5) * 0.000004;
    }
    pts.push({
      lat: Number(lat.toFixed(6)),
      lng: Number(lng.toFixed(6)),
      acc: 8,
      ts: baseTs + i * 5000,
      offline: i >= count - offlineCount,
      segmentBreak,
    });
  }
  return pts;
}

function loadDemoRoutes() {
  const pts1 = generateDemoTrack(46.4689, 30.7385, 66, 0.000032, 0.000028);
  const pts2 = generateDemoTrack(46.4649, 30.7430, 70, 0.000030, 0.000031, 35);
  const pts3 = generateDemoTrack(46.4748, 30.7544, 73, 0.000028, 0.000029, -1, 12);

  const demos = [
    {
      id: 'demo_route_1',
      dogId: 'rex',
      dogIds: ['rex'],
      dogName: 'Рекс',
      location: 'Старосінний сквер',
      mode: 'self',
      activeMs: 325000, // 05:25
      distanceM: 315,
      events: { water: 1, toilet: 1, photo: 0 },
      eventLog: [
        { id: 'de1', type: 'water', time: '10:21', lat: pts1[20].lat, lng: pts1[20].lng },
        { id: 'de2', type: 'toilet', time: '10:23', lat: pts1[45].lat, lng: pts1[45].lng },
      ],
      offlinePoints: 0,
      points: pts1,
      finishedAt: '2026-12-18T10:25:00',
    },
    {
      id: 'demo_route_2',
      dogId: 'rex',
      dogIds: ['rex', 'luna'],
      dogName: 'Рекс, Луна',
      location: 'Сквер Куликове поле',
      mode: 'self',
      activeMs: 345000, // 05:45
      distanceM: 327,
      events: { water: 1, toilet: 0, photo: 1 },
      eventLog: [
        { id: 'de3', type: 'water', time: '11:12', lat: pts2[18].lat, lng: pts2[18].lng },
        { id: 'de4', type: 'photo', time: '11:14', lat: pts2[52].lat, lng: pts2[52].lng, photo: BEAGLE_PHOTO },
      ],
      offlinePoints: 0,
      points: pts2,
      finishedAt: '2026-12-17T11:15:00',
    },
    {
      id: 'demo_route_3',
      dogId: 'luna',
      dogIds: ['luna'],
      dogName: 'Луна',
      location: 'ЦПКіВ ім. Т.Г. Шевченка',
      mode: 'walker',
      activeMs: 360000, // 06:00
      distanceM: 318,
      events: { water: 2, toilet: 1, photo: 1 },
      eventLog: [
        { id: 'de5', type: 'water', time: '09:36', lat: pts3[15].lat, lng: pts3[15].lng },
        { id: 'de6', type: 'toilet', time: '09:38', lat: pts3[40].lat, lng: pts3[40].lng },
        { id: 'de7', type: 'photo', time: '09:39', lat: pts3[60].lat, lng: pts3[60].lng, photo: CORGI_PHOTO },
      ],
      offlinePoints: 12,
      points: pts3,
      finishedAt: '2026-12-18T09:40:00',
    },
  ];

  for (const d of demos) {
    if (!history.some((h) => h.id === d.id)) {
      history.unshift(d);
    }
  }
  saveJson(STORAGE.history, history);
  renderHistory();
  renderHome();
}

/* --- Логіка активного вигулу --- */
function renderWalkDogsBar() {
  const bar = $('walkWithDogsBar');
  if (!bar) return;
  ensureSelectedWalkDogs();

  if (session) {
    bar.innerHTML = `<span class="muted" style="font-size:13px;">Вигул: <strong>${escapeHtml(session.dogName)}</strong> · ${escapeHtml(session.location)}</span>`;
    return;
  }

  if (meta.role === 'walker') {
    if (plan?.orderDogLabel) {
      bar.innerHTML = `
        <span class="avatar-pill selected" style="cursor:default;">
          <img src="${escapeHtml(plan.orderDogAvatar || FALLBACK_DOG_SVG)}" alt="" onerror="this.onerror=null;this.src='${FALLBACK_DOG_SVG}'" />
          <span>Заявка: ${escapeHtml(plan.orderDogLabel)} (${plan.orderPrice || 140} грн)</span>
        </span>`;
    } else {
      bar.innerHTML = `<span class="muted" style="font-size:13px;">Прийміть заявку у вкладці «Радар» або почніть тестовий вигул</span>`;
    }
    return;
  }

  bar.innerHTML =
    `<span class="muted" style="font-size:13px;">Разом:</span>` +
    meta.dogs
      .map((d) => {
        const sel = selectedWalkDogIds.includes(d.id);
        return `
          <button type="button" class="avatar-pill ${sel ? 'selected' : ''}" data-walk-dog="${escapeHtml(d.id)}">
            <img src="${escapeHtml(d.photo || FALLBACK_DOG_SVG)}" alt="" onerror="this.onerror=null;this.src='${FALLBACK_DOG_SVG}'" />
            <span>${escapeHtml(d.name)}</span>
          </button>`;
      })
      .join('');

  bar.querySelectorAll('[data-walk-dog]').forEach((btn) => {
    btn.addEventListener('click', () => {
      toggleWalkDogSelection(btn.dataset.walkDog);
      renderWalkDogsBar();
      renderPlanDogsPicker();
    });
  });
}

function getActiveMs() {
  if (!session) return 0;
  let total = session.accumulatedActiveMs || 0;
  if (session.state === 'RUNNING') {
    if (resumeMonoMs !== null) {
      total += Math.max(0, performance.now() - resumeMonoMs);
    } else if (session.lastResumeMs) {
      total += Math.max(0, Date.now() - session.lastResumeMs);
    }
  }
  return total;
}

function saveSession() {
  if (session) {
    session.lastSeenMs = Date.now();
    saveJson(STORAGE.session, session);
  } else {
    localStorage.removeItem(STORAGE.session);
  }
}

function renderActiveWalk() {
  const badge = $('stateBadge');
  const startBtn = $('startBtn');
  const runningControls = $('runningControls');
  const pauseBtn = $('pauseBtn');
  const resumeBtn = $('resumeBtn');
  const eventBtns = [$('evWaterBtn'), $('evToiletBtn'), $('evPhotoBtn')];

  renderWalkDogsBar();
  updateActiveWalkBanner();

  if (!session) {
    badge.textContent = 'Очікування';
    badge.className = 'state-pill idle';
    startBtn.classList.remove('hidden');
    runningControls.classList.add('hidden');
    eventBtns.forEach((b) => (b.disabled = true));
    $('metricTime').textContent = '00:00';
    $('metricDist').textContent = '0,000';
    $('metricPoints').textContent = '0';
    $('metricPointsLbl').textContent = 'GPS-точок';
    $('cntWater').textContent = '0';
    $('cntToilet').textContent = '0';
    $('cntPhoto').textContent = '0';
    $('walkEventFeed').classList.add('hidden');
    $('walkEventFeed').innerHTML = '';
    $('stepGpsBtn').classList.add('hidden');
    $('confirmFinishBtn').classList.add('hidden');
    return;
  }

  startBtn.classList.add('hidden');
  runningControls.classList.remove('hidden');
  $('confirmFinishBtn').classList.remove('hidden');
  const isRunning = session.state === 'RUNNING';

  badge.textContent = isRunning ? 'Активно' : 'Пауза';
  badge.className = `state-pill ${isRunning ? 'running' : 'paused'}`;
  pauseBtn.classList.toggle('hidden', !isRunning);
  resumeBtn.classList.toggle('hidden', isRunning);
  eventBtns.forEach((b) => (b.disabled = !isRunning));
  $('stepGpsBtn').classList.toggle('hidden', !(debugEnabled && isRunning));

  $('metricTime').textContent = fmtDuration(getActiveMs());
  $('metricDist').textContent = fmtKm(session.distanceM);
  $('metricPoints').textContent = String(session.points.length);
  $('metricPointsLbl').textContent = pluralUk(session.points.length, 'GPS-точка', 'GPS-точки', 'GPS-точок');
  syncEventCounts();
  $('cntWater').textContent = String(session.events.water);
  $('cntToilet').textContent = String(session.events.toilet);
  $('cntPhoto').textContent = String(session.events.photo);
  renderWalkEventFeed();
}

function startTicking() {
  stopTicking();
  secondsSinceLastPersist = 0;
  tickTimer = setInterval(() => {
    if (!session || session.state !== 'RUNNING') return;
    $('metricTime').textContent = fmtDuration(getActiveMs());
    updateActiveWalkBanner();
    secondsSinceLastPersist += 1;
    if (secondsSinceLastPersist >= 10) {
      secondsSinceLastPersist = 0;
      saveSession();
    }
  }, 1000);
}

function stopTicking() {
  if (tickTimer) {
    clearInterval(tickTimer);
    tickTimer = null;
  }
}

function stopGeoWatch() {
  if (geoWatchId !== null && navigator.geolocation) {
    navigator.geolocation.clearWatch(geoWatchId);
    geoWatchId = null;
  }
}

function handleGpsPoint(lat, lng, accuracy = 10, options = {}) {
  if (!session || session.state !== 'RUNNING') return;
  const now = options.timestamp || Date.now();

  if (accuracy > rules.maxAccM) {
    if (!session.points || session.points.length <= 1) {
      showGeoAlert(`Пошук точного GPS-сигналу… (похибка ±${Math.round(accuracy)} м)`, 'info');
    }
    return;
  }

  const pts = session.points;
  const last = pts.length ? pts[pts.length - 1] : null;
  let segmentBreak = false;

  if (last) {
    if (session.justResumed) {
      segmentBreak = true;
      session.justResumed = false;
      consecutiveSpeedRejects = 0;
    } else {
      const dtSec = Math.max(0.5, (now - last.ts) / 1000);
      if (!options.bypassInterval && dtSec < rules.intervalSec) return;
      const distM = haversineM(last.lat, last.lng, lat, lng);
      if (!options.bypassInterval && distM / dtSec > MAX_WALK_SPEED_MPS) {
        consecutiveSpeedRejects += 1;
        if (consecutiveSpeedRejects < 4) return;
        // Анти-залипання: приймаємо нову опорну точку без додавання хорди стрибка
        segmentBreak = true;
        consecutiveSpeedRejects = 0;
      } else {
        consecutiveSpeedRejects = 0;
        if (distM < rules.minDistM) return;
        session.distanceM += distM;
      }
    }
  } else {
    session.justResumed = false;
    consecutiveSpeedRejects = 0;
  }

  const offline = isOfflineNow();
  pts.push({
    lat: Number(lat.toFixed(6)),
    lng: Number(lng.toFixed(6)),
    acc: Math.round(accuracy),
    ts: now,
    offline,
    segmentBreak,
  });

  checkGeoZones(lat, lng);
  saveSession();
  renderActiveWalk();
  drawLiveRoute();
}

function checkGeoZones(lat, lng) {
  const loc = LOCATIONS[session?.location] || LOCATIONS['Старосінний сквер'];
  const distFromCenter = haversineM(loc.lat, loc.lng, lat, lng);
  if (distFromCenter > GEO_FENCE_RADIUS_M) {
    $('geoFenceStatus').textContent = `Поза зоною (${Math.round(distFromCenter)} м)`;
    showSafetyWarning('Увага: ви вийшли за межі віртуального повідця (500 м).');
    return;
  }
  $('geoFenceStatus').textContent = `Зона: ${Math.round(distFromCenter)} / 500 м`;

  const distToRed = haversineM(loc.red[0], loc.red[1], lat, lng);
  if (distToRed <= RED_ZONE_RADIUS_M) {
    showSafetyWarning('Попередження: маршрут проходить через червону зону (небезпека).');
    vibrate([60, 40, 60]);
  } else {
    showSafetyWarning('');
  }
}

function beginGeoWatch() {
  stopGeoWatch();
  if (!navigator.geolocation) {
    showGeoAlert('Браузер не підтримує геолокацію. Увімкніть режим перевірки для тестових кроків.');
    return;
  }
  geoWatchId = navigator.geolocation.watchPosition(
    (pos) => {
      showGeoAlert('');
      handleGpsPoint(pos.coords.latitude, pos.coords.longitude, pos.coords.accuracy);
    },
    (err) => {
      if (err.code === err.PERMISSION_DENIED) {
        showGeoAlert('Доступ до геолокації заборонено. Надайте дозвіл у налаштуваннях браузера.', 'error');
      } else {
        showGeoAlert('GPS-сигнал втрачено, продовжуємо записувати офлайн.', 'info');
      }
    },
    { enableHighAccuracy: true, maximumAge: 3000, timeout: 10000 }
  );
}

function startWalk() {
  showGeoAlert('');
  showSafetyWarning('');

  if (rules.simDenyGeo) {
    showGeoAlert('Доступ до геолокації заборонено. Старт вигулу заблоковано.');
    return;
  }

  ensureSelectedWalkDogs();
  const isWalkerOrderRun = meta.role === 'walker' && Boolean(plan?.orderDogLabel);
  const chosenDogs = meta.dogs.filter((d) => selectedWalkDogIds.includes(d.id));
  const primaryDog = chosenDogs[0] || getActiveDog();
  const dogNamesStr = isWalkerOrderRun ? plan.orderDogLabel : chosenDogs.map((d) => d.name).join(', ');
  const walkMode = isWalkerOrderRun
    ? 'walker'
    : pendingImmediateMode || (meta.role === 'walker' ? 'walker' : plan?.mode || 'self');
  pendingImmediateMode = null;

  const locName = plan?.location || 'Старосінний сквер';
  const loc = LOCATIONS[locName] || LOCATIONS['Старосінний сквер'];

  const initSession = (startLat, startLng) => {
    const now = Date.now();
    resumeMonoMs = performance.now();
    consecutiveSpeedRejects = 0;
    session = {
      id: `walk_${now}`,
      dogId: isWalkerOrderRun ? 'order_dog' : primaryDog.id,
      dogIds: isWalkerOrderRun ? [] : chosenDogs.map((d) => d.id),
      dogName: dogNamesStr,
      orderAvatar: isWalkerOrderRun ? plan.orderDogAvatar || '' : '',
      orderPrice: isWalkerOrderRun ? plan.orderPrice || 140 : 0,
      location: locName,
      mode: walkMode,
      state: 'RUNNING',
      startedAt: new Date(now).toISOString(),
      accumulatedActiveMs: 0,
      lastResumeMs: now,
      lastSeenMs: now,
      justResumed: false,
      distanceM: 0,
      events: { water: 0, toilet: 0, photo: 0 },
      eventLog: [],
      points: [{ lat: Number(startLat.toFixed(6)), lng: Number(startLng.toFixed(6)), acc: 8, ts: now, offline: isOfflineNow(), segmentBreak: false }],
    };
    lastDemoStepIdx = 0;
    ensureLiveMap();
    drawLiveZones(loc);
    saveSession();
    renderActiveWalk();
    drawLiveRoute();
    startTicking();
    beginGeoWatch();
    vibrate(25);
  };

  if (navigator.geolocation && !isOfflineNow()) {
    navigator.geolocation.getCurrentPosition(
      (pos) => initSession(pos.coords.latitude, pos.coords.longitude),
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          showGeoAlert('Доступ до геолокації заборонено. Старт вигулу заблоковано.', 'error');
        } else {
          showGeoAlert('Пошук точного GPS-сигналу… запис ведеться локально.', 'info');
          initSession(loc.pop[0], loc.pop[1]);
        }
      },
      { enableHighAccuracy: true, timeout: 4500 }
    );
  } else {
    if (isOfflineNow()) {
      showGeoAlert('Офлайн-режим: координати зберігаються локально без втрат.', 'info');
    }
    initSession(loc.pop[0], loc.pop[1]);
  }
}

function pauseWalk() {
  if (!session || session.state !== 'RUNNING') return;
  session.accumulatedActiveMs = getActiveMs();
  resumeMonoMs = null;
  session.lastResumeMs = null;
  session.state = 'PAUSED';
  session.justResumed = true;
  consecutiveSpeedRejects = 0;
  stopTicking();
  stopGeoWatch();
  saveSession();
  renderActiveWalk();
  vibrate(20);
}

function resumeWalk() {
  if (!session || session.state !== 'PAUSED') return;
  if (rules.simDenyGeo) {
    showGeoAlert('Доступ до геолокації заборонено.', 'error');
    return;
  }
  showGeoAlert('');
  session.state = 'RUNNING';
  session.lastResumeMs = Date.now();
  resumeMonoMs = performance.now();
  session.justResumed = true;
  consecutiveSpeedRejects = 0;
  saveSession();
  renderActiveWalk();
  startTicking();
  beginGeoWatch();
  vibrate(20);
}

function finishWalk() {
  if (!session || isFinishing) return;
  isFinishing = true;
  try {
    const activeMs = getActiveMs();
    const offlinePoints = session.points.filter((p) => p.offline).length;
    const record = {
      id: session.id,
      dogId: session.dogId,
      dogIds: Array.isArray(session.dogIds) ? [...session.dogIds] : session.dogId === 'order_dog' ? [] : [session.dogId],
      dogName: session.dogName,
      orderAvatar: session.orderAvatar || '',
      orderPrice: session.orderPrice || 0,
      location: session.location,
      mode: session.mode,
      activeMs,
      distanceM: Math.round(session.distanceM),
      events: { ...session.events },
      eventLog: Array.isArray(session.eventLog) ? [...session.eventLog] : [],
      offlinePoints,
      points: session.points,
      finishedAt: new Date().toISOString(),
    };

    if (!history.some((h) => h.id === record.id)) {
      history.unshift(record);
      saveJson(STORAGE.history, history);

      if (record.distanceM >= 50 || record.activeMs >= 60000) {
        const addedKm = record.distanceM / 1000;
        const gainedXp = Math.max(10, Math.round(addedKm * 50));
        for (const id of record.dogIds) {
          const dog = meta.dogs.find((d) => d.id === id);
          if (dog) dog.xp = (dog.xp || 0) + gainedXp;
        }
        meta.bones += Math.max(2, Math.round(addedKm * 10));
        saveJson(STORAGE.meta, meta);
        updateHeaderBones();
      }
    }

    if (plan?.orderDogLabel) {
      delete plan.orderDogLabel;
      delete plan.orderDogAvatar;
      delete plan.orderPrice;
      saveJson(STORAGE.plan, plan);
    }

    stopTicking();
    stopGeoWatch();
    resumeMonoMs = null;
    session = null;
    saveSession();
    showGeoAlert('');
    showSafetyWarning('');
    renderActiveWalk();
    openSummary(record);
  } finally {
    isFinishing = false;
  }
}

function stepDemoGps() {
  if (!session || session.state !== 'RUNNING') return;
  const last = session.points[session.points.length - 1];
  if (!last) return;
  lastDemoStepIdx += 1;
  const dLat = 0.00008 + Math.sin(lastDemoStepIdx) * 0.00001;
  const dLng = 0.00007 + Math.cos(lastDemoStepIdx) * 0.00001;
  handleGpsPoint(last.lat + dLat, last.lng + dLng, 6, { bypassInterval: true });
}

function syncEventCounts() {
  if (!session) return;
  if (!Array.isArray(session.eventLog)) session.eventLog = [];
  session.events = {
    water: session.eventLog.filter((e) => e.type === 'water').length,
    toilet: session.eventLog.filter((e) => e.type === 'toilet').length,
    photo: session.eventLog.filter((e) => e.type === 'photo').length,
  };
}

function addEvent(type, photoDataUrl = '') {
  if (!session || session.state !== 'RUNNING') return;
  if (!Array.isArray(session.eventLog)) session.eventLog = [];
  const lastPt = session.points && session.points.length ? session.points[session.points.length - 1] : null;
  const jitter = (session.eventLog.length % 5) * 0.000018;
  session.eventLog.unshift({
    id: `ev_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    type,
    time: fmtTimeNow(),
    photo: photoDataUrl || '',
    lat: lastPt ? Number((lastPt.lat + jitter).toFixed(6)) : undefined,
    lng: lastPt ? Number((lastPt.lng - jitter).toFixed(6)) : undefined,
  });
  syncEventCounts();
  saveSession();
  renderActiveWalk();
  drawLiveRoute();
  vibrate(15);
}

function renderWalkEventFeed() {
  const feed = $('walkEventFeed');
  const log = session?.eventLog || [];
  if (!log.length) {
    feed.classList.add('hidden');
    feed.innerHTML = '';
    return;
  }
  const labels = { water: 'Вода', toilet: 'Туалет', photo: 'Фото' };
  feed.classList.remove('hidden');
  feed.innerHTML = log
    .map(
      (ev) => `
      <div class="event-item">
        <span class="event-time">${escapeHtml(ev.time)}</span>
        ${ev.photo ? `<img class="event-thumb" src="${ev.photo}" alt="Фото" data-zoom-src="${ev.photo}" />` : ''}
        <strong>${labels[ev.type] || ev.type}</strong>
        <button type="button" class="event-del" data-del-ev="${escapeHtml(ev.id)}" title="Видалити">&times;</button>
      </div>`
    )
    .join('');

  feed.querySelectorAll('[data-del-ev]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (!session || !Array.isArray(session.eventLog)) return;
      session.eventLog = session.eventLog.filter((e) => e.id !== btn.dataset.delEv);
      syncEventCounts();
      saveSession();
      renderActiveWalk();
      drawLiveRoute();
    });
  });

  feed.querySelectorAll('[data-zoom-src]').forEach((img) => {
    img.addEventListener('click', () => openLightbox(img.dataset.zoomSrc));
  });
}

function openLightbox(src) {
  if (!src) return;
  $('lightboxImg').src = src;
  $('photoLightbox').classList.remove('hidden');
}

function closeLightbox() {
  $('photoLightbox').classList.add('hidden');
  $('lightboxImg').src = '';
}

/* --- Утримання 1,5 с на кнопці «Завершити» --- */
function setupHoldToFinish() {
  const btn = $('finishBtn');
  const fill = $('finishHoldFill');
  const lbl = btn.querySelector('.hold-label');

  const cancelHold = () => {
    const wasHolding = holdTimer !== null;
    const elapsed = Date.now() - holdStartedAt;
    if (holdTimer) {
      clearTimeout(holdTimer);
      holdTimer = null;
    }
    fill.style.transition = 'width 0.12s ease-out';
    fill.style.width = '0%';
    if (wasHolding && elapsed < HOLD_FINISH_MS && lbl) {
      clearTimeout(holdHintTimer);
      lbl.textContent = 'Утримуйте 1,5 сек!';
      holdHintTimer = setTimeout(() => {
        lbl.textContent = 'Утримуйте: Завершити';
      }, 1300);
    }
  };

  const startHold = (e) => {
    if (!session || isFinishing) return;
    e.preventDefault();
    if (holdTimer) {
      clearTimeout(holdTimer);
      holdTimer = null;
    }
    holdStartedAt = Date.now();
    if (lbl) lbl.textContent = 'Тримайте...';
    void fill.offsetWidth;
    fill.style.transition = `width ${HOLD_FINISH_MS}ms linear`;
    fill.style.width = '100%';
    holdTimer = setTimeout(() => {
      holdTimer = null;
      vibrate(45);
      fill.style.transition = 'none';
      fill.style.width = '0%';
      if (lbl) lbl.textContent = 'Утримуйте: Завершити';
      finishWalk();
    }, HOLD_FINISH_MS);
  };

  btn.addEventListener('pointerdown', startHold);
  btn.addEventListener('pointerup', cancelHold);
  btn.addEventListener('pointerleave', cancelHold);
  btn.addEventListener('pointercancel', cancelHold);
  btn.addEventListener('contextmenu', (e) => e.preventDefault());
}

/* --- Відновлення сесії після перезапуску (Тест №7 + фікс lastSeenMs) --- */
function restoreSessionIfAny() {
  const saved = loadJson(STORAGE.session, null);
  if (!saved || !saved.id) return;

  if (saved.state === 'RUNNING') {
    const seen = saved.lastSeenMs || saved.lastResumeMs || Date.now();
    const resumed = saved.lastResumeMs || seen;
    saved.accumulatedActiveMs = (saved.accumulatedActiveMs || 0) + Math.max(0, seen - resumed);
    saved.lastResumeMs = null;
    saved.state = 'PAUSED';
    saved.justResumed = true;
    showGeoAlert('Сесію відновлено на паузі. Час, коли застосунок був закритий, не зараховано.', 'info');
  }

  resumeMonoMs = null;
  session = saved;
  saveSession();
  renderActiveWalk();
  navigate('active');
}

/* --- Екран підсумку (DogPack Walk Details) --- */
function getWalkTitleByTime(iso) {
  const d = iso ? new Date(iso) : new Date();
  const h = Number.isNaN(d.getHours()) ? 12 : d.getHours();
  if (h < 12) return 'Ранковий вигул';
  if (h < 17) return 'Денний вигул';
  return 'Вечірній вигул';
}

function openSummary(record) {
  currentSummaryRecord = record;
  const isWalkerOrder = record.mode === 'walker';
  const isExternalOrderDog = record.dogId === 'order_dog' || Boolean(record.orderAvatar);
  const dogObjs = isExternalOrderDog
    ? []
    : Array.isArray(record.dogIds) && record.dogIds.length
      ? meta.dogs.filter((d) => record.dogIds.includes(d.id))
      : meta.dogs.filter((d) => d.id === record.dogId);

  const avatars = isExternalOrderDog
    ? `<img src="${escapeHtml(record.orderAvatar || FALLBACK_DOG_SVG)}" alt="${escapeHtml(record.dogName)}" onerror="this.onerror=null;this.src='${FALLBACK_DOG_SVG}'" />`
    : (dogObjs.length ? dogObjs : [getActiveDog()])
        .map(
          (d) =>
            `<img src="${escapeHtml(d.photo || FALLBACK_DOG_SVG)}" alt="${escapeHtml(d.name)}" onerror="this.onerror=null;this.src='${FALLBACK_DOG_SVG}'" />`
        )
        .join('');

  $('summaryHeroHead').innerHTML = `
    <div class="avatar-stack">${avatars}</div>
    <div style="flex:1;min-width:0;">
      <h2>${getWalkTitleByTime(record.finishedAt)}</h2>
      <div class="muted">${escapeHtml(record.dogName)} · ${fmtDateTime(record.finishedAt)}</div>
    </div>
    <span class="tag ${isWalkerOrder ? 'moss' : 'neutral'}">${isWalkerOrder ? 'Заявка' : 'Сам'}</span>
  `;

  const primaryDog = dogObjs[0] || getActiveDog();
  const todayProg = getDogTodayProgress(primaryDog);

  $('summaryHeroStats').innerHTML = `
    <div class="stat-card">
      <span class="stat-val">${fmtDuration(record.activeMs)}</span>
      <span class="stat-lbl">активний час</span>
    </div>
    <div class="stat-card">
      <span class="stat-val">${fmtKm(record.distanceM)}</span>
      <span class="stat-lbl">дистанція, км</span>
    </div>
    <div class="stat-card">
      <span class="stat-val">${isExternalOrderDog ? `${record.orderPrice || 140} грн` : Math.max(1, todayProg.walks)}</span>
      <span class="stat-lbl">${isExternalOrderDog ? 'оплата' : 'сьогодні'}</span>
    </div>
  `;

  if (isExternalOrderDog) {
    $('summaryGoalBox').innerHTML = `
      <div class="row-between">
        <span class="muted">Винагорода вигульника</span>
        <strong style="color:var(--moss);">+${record.orderPrice || 140} грн</strong>
      </div>
    `;
  } else {
    $('summaryGoalBox').innerHTML = buildDailyGoalHtml(primaryDog);
  }

  $('summaryContent').innerHTML = `
    <div class="summary-kv"><span class="muted">Локація</span><strong>${escapeHtml(record.location)}</strong></div>
    <div class="summary-kv"><span class="muted">GPS-точок</span><strong>${record.points.length} (офлайн: ${record.offlinePoints || 0})</strong></div>
    <div class="summary-kv"><span class="muted">Події на маршруті</span><strong>Вода: ${record.events?.water || 0} · Туалет: ${record.events?.toilet || 0} · Фото: ${record.events?.photo || 0}</strong></div>
  `;

  const gmaps = $('openGoogleMapsLink');
  if (record.points && record.points.length >= 2) {
    const first = record.points[0];
    const last = record.points[record.points.length - 1];
    gmaps.href = `https://www.google.com/maps/dir/?api=1&origin=${first.lat},${first.lng}&destination=${last.lat},${last.lng}&travelmode=walking`;
    gmaps.classList.remove('hidden');
  } else {
    gmaps.classList.add('hidden');
  }

  const photos = (record.eventLog || []).filter((e) => e.type === 'photo' && e.photo);
  const photosCard = $('summaryPhotosCard');
  if (photos.length) {
    photosCard.classList.remove('hidden');
    $('summaryPhotosGrid').innerHTML = photos
      .map((p) => `<img src="${p.photo}" alt="Фото з вигулу ${escapeHtml(p.time)}" data-zoom-src="${p.photo}" />`)
      .join('');
    $('summaryPhotosGrid').querySelectorAll('[data-zoom-src]').forEach((img) => {
      img.addEventListener('click', () => openLightbox(img.dataset.zoomSrc));
    });
  } else {
    photosCard.classList.add('hidden');
    $('summaryPhotosGrid').innerHTML = '';
  }

  const reviewForm = $('reviewForm');
  reviewForm.classList.toggle('hidden', !isWalkerOrder);
  if (isWalkerOrder) {
    $('reviewFormTitle').textContent = meta.role === 'walker' ? 'Оцінка власника / собаки' : 'Оцінка вигульника';
    $('reviewStatus').textContent = '';
    $('reviewText').value = '';
  }

  const shareBtn = $('shareToFeedBtn');
  const alreadyShared = (meta.feedPosts || []).some((p) => p.walkId === record.id);
  shareBtn.disabled = alreadyShared;
  shareBtn.innerHTML = alreadyShared
    ? '<i data-lucide="check"></i> Опубліковано у стрічці'
    : '<i data-lucide="share-2"></i> Поділитися у стрічці';

  navigate('summary');
  refreshIcons();
}

/* --- Карта безпеки та місць (жива карта + фільтри) --- */
function renderSafetyMarks() {
  const now = Date.now();
  const list = $('safetyMarksList');
  const validMarks = meta.safetyMarks.filter((m) => now - m.updatedAt < 14 * 86400000);
  const filtered =
    currentMapFilter === 'all' ? validMarks : validMarks.filter((m) => m.type === currentMapFilter);

  if (safetyMap && safetyLayers) {
    safetyLayers.clearLayers();
    for (const m of filtered) {
      const tm = MARK_TYPE_META[m.type] || MARK_TYPE_META.convenient;
      L.circleMarker([m.lat, m.lng], {
        radius: 8,
        fillColor: tm.color,
        color: '#FFFFFF',
        weight: 2,
        fillOpacity: 0.95,
      })
        .bindPopup(`<strong>${escapeHtml(tm.label)}: ${escapeHtml(m.loc)}</strong><br>${escapeHtml(m.text)}`)
        .addTo(safetyLayers);
    }
  }

  if (!filtered.length) {
    list.innerHTML = '<div class="empty-state">У цій категорії міток поки немає.</div>';
    return;
  }

  list.innerHTML = filtered
    .map((m) => {
      const t = MARK_TYPE_META[m.type] || MARK_TYPE_META.convenient;
      const daysAgo = Math.max(0, Math.floor((now - m.updatedAt) / 86400000));
      return `
        <article class="list-item clickable" data-focus-mark="${escapeHtml(m.id)}">
          <div class="row-between">
            <span class="tag ${t.cls}">${t.label}</span>
            <span class="muted">${daysAgo === 0 ? 'Сьогодні' : `${daysAgo} дн. тому`}</span>
          </div>
          <strong>${escapeHtml(m.loc)}</strong>
          <p class="muted">${escapeHtml(m.text)}</p>
          <div class="mark-actions">
            <button type="button" class="mark-btn" data-confirm="${escapeHtml(m.id)}">Актуально (${m.confirmations})</button>
            <button type="button" class="mark-btn" data-remove="${escapeHtml(m.id)}">Вже ні</button>
          </div>
        </article>`;
    })
    .join('');

  list.querySelectorAll('[data-focus-mark]').forEach((card) => {
    card.addEventListener('click', (e) => {
      if (e.target.closest('button')) return;
      const mark = meta.safetyMarks.find((m) => m.id === card.dataset.focusMark);
      if (mark && safetyMap) {
        safetyMap.setView([mark.lat, mark.lng], 16, { animate: true });
      }
    });
  });

  list.querySelectorAll('[data-confirm]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const mark = meta.safetyMarks.find((m) => m.id === btn.dataset.confirm);
      if (mark) {
        mark.confirmations += 1;
        mark.updatedAt = Date.now();
        saveJson(STORAGE.meta, meta);
        renderSafetyMarks();
      }
    });
  });

  list.querySelectorAll('[data-remove]').forEach((btn) => {
    btn.addEventListener('click', () => {
      meta.safetyMarks = meta.safetyMarks.filter((m) => m.id !== btn.dataset.remove);
      saveJson(STORAGE.meta, meta);
      renderSafetyMarks();
    });
  });
}

/* --- Радар заявок (Вигульник) --- */
function renderRadar() {
  $('walkerRadarEarnings').innerHTML = buildWalkerEarningsHtml();
  const list = $('radarOrdersList');
  list.innerHTML = RADAR_ORDERS.map(
    (o) => `
    <article class="card stack-8">
      <div class="feed-head">
        <img class="feed-avatar" src="${escapeHtml(o.avatar)}" alt="" onerror="this.onerror=null;this.src='${FALLBACK_DOG_SVG}'" />
        <div style="flex:1;min-width:0;">
          <strong>${escapeHtml(o.dog)}</strong>
          <div class="muted">Власник: ${escapeHtml(o.owner)} · рейтинг ${o.rating}</div>
        </div>
        <span class="tag moss">${o.price} грн</span>
      </div>
      <p class="muted">${escapeHtml(o.loc)} · ${o.dist} · ${escapeHtml(o.time)} (${o.duration} хв)</p>
      <button type="button" class="btn primary btn-lg btn-full" data-accept="${o.id}">Прийняти заявку</button>
    </article>`
  ).join('');

  list.querySelectorAll('[data-accept]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (session) {
        navigate('active');
        showGeoAlert('Спочатку завершіть поточний активний вигул.');
        return;
      }
      const ord = RADAR_ORDERS.find((o) => o.id === btn.dataset.accept);
      if (!ord) return;
      plan = {
        mode: 'walker',
        location: ord.loc,
        dateTime: `${localDateStr()}T16:00`,
        duration: ord.duration,
        orderDogLabel: ord.dog,
        orderDogAvatar: ord.avatar,
        orderPrice: ord.price,
        note: `Заявка: ${ord.dog}`,
      };
      saveJson(STORAGE.plan, plan);
      if (liveMap) {
        const loc = LOCATIONS[plan.location] || LOCATIONS['Старосінний сквер'];
        liveMap.setView([loc.lat, loc.lng], 16);
        drawLiveZones(loc);
      }
      renderPlanForm();
      navigate('active');
    });
  });
}

/* --- Мої собаки та модальне вікно --- */
function renderProfileDogs() {
  const list = $('profileDogsList');
  list.innerHTML = meta.dogs
    .map((d) => {
      const sub = [d.breed, d.age, d.weight].filter((v) => v && String(v).trim()).join(' · ');
      return `
        <div class="dog-list-row">
          <img class="dog-photo dog-photo-sm" src="${escapeHtml(d.photo || FALLBACK_DOG_SVG)}" alt="${escapeHtml(d.name)}" onerror="this.onerror=null;this.src='${FALLBACK_DOG_SVG}'" />
          <div style="flex:1;min-width:0;">
            <strong>${escapeHtml(d.name)}</strong>
            <div class="muted">${escapeHtml(sub || 'Профіль собаки')}</div>
            ${d.note ? `<div class="muted">${escapeHtml(d.note)}</div>` : ''}
          </div>
          <button type="button" class="text-btn" data-edit-dog="${escapeHtml(d.id)}">Змінити</button>
        </div>`;
    })
    .join('');

  list.querySelectorAll('[data-edit-dog]').forEach((btn) => {
    btn.addEventListener('click', () => openDogModal(btn.dataset.editDog));
  });
}

function resizeImageToDataUrl(file, size = 200) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = reject;
    reader.onload = () => {
      const img = new Image();
      img.onerror = reject;
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        const minSide = Math.min(img.width, img.height);
        const sx = (img.width - minSide) / 2;
        const sy = (img.height - minSide) / 2;
        ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);
        resolve(canvas.toDataURL('image/jpeg', 0.82));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

function openDogModal(dogId) {
  editingDogId = dogId;
  const dog = dogId ? meta.dogs.find((d) => d.id === dogId) : null;
  $('dogModalTitle').textContent = dog ? 'Редагувати собаку' : 'Додати собаку';
  $('dogFormName').value = dog ? dog.name : '';
  $('dogFormBreed').value = dog ? dog.breed || '' : '';
  $('dogFormAge').value = dog ? parseAgeNum(dog.age) : '';
  $('dogFormWeight').value = dog ? parseWeightNum(dog.weight) : '';
  $('dogFormNote').value = dog ? dog.note || '' : '';
  $('dogFormError').classList.add('hidden');
  $('dogFormError').textContent = '';
  pendingDogPhoto = dog ? dog.photo || '' : '';
  $('dogFormPhotoFile').value = '';
  $('dogFormPreview').src = pendingDogPhoto || FALLBACK_DOG_SVG;
  $('clearDogPhotoBtn').classList.toggle('hidden', !pendingDogPhoto);
  $('deleteDogBtn').classList.toggle('hidden', !(dog && meta.dogs.length > 1));
  $('dogModal').classList.remove('hidden');
  refreshIcons();
}

function closeDogModal() {
  $('dogModal').classList.add('hidden');
  editingDogId = null;
}

/* --- Профіль, рівневі бейджи та Стрічка спільноти --- */
function renderProfile() {
  updateHeaderBones();
  const isWalker = meta.role === 'walker';
  $('authUserLabel').textContent = meta.user.name || 'Користувач';
  $('profileRoleLabel').textContent = `Роль: ${isWalker ? 'Вигульник' : 'Власник'}`;
  $('switchRoleBtn').textContent = isWalker ? 'Стати власником' : 'Стати вигульником';
  $('shopBonesVal').textContent = `${meta.bones} кісточок`;
  $('profileDogsCard').classList.toggle('hidden', isWalker);
  $('profileTrustRow').innerHTML = isWalker
    ? '<span class="trust-pill"><i data-lucide="badge-check"></i> Телефон</span><span class="trust-pill"><i data-lucide="shield-check"></i> Документи</span><span class="trust-pill"><i data-lucide="award"></i> Кінолог-тест</span>'
    : '<span class="trust-pill"><i data-lucide="badge-check"></i> Телефон підтверджено</span><span class="trust-pill"><i data-lucide="mail-check"></i> Email підтверджено</span>';
  renderProfileDogs();

  const totalWalks = history.length;
  const totalKm = history.reduce((acc, h) => acc + (h.distanceM || 0) / 1000, 0);
  const totalPhotos = history.reduce((acc, h) => acc + (h.events?.photo || 0), 0);
  const myPostsCount = (meta.feedPosts || []).filter((p) => p.isMine).length;

  const badges = [
    { icon: 'compass', title: 'Дослідник', cur: Number(totalKm.toFixed(1)), goal: 3, unit: 'км' },
    { icon: 'footprints', title: 'Спринтер', cur: totalWalks, goal: 5, unit: 'вигулів' },
    { icon: 'camera', title: 'Фотограф', cur: totalPhotos, goal: 3, unit: 'фото' },
    { icon: 'users', title: 'Спільнота', cur: myPostsCount, goal: 2, unit: 'дописи' },
  ];

  $('achievementsList').innerHTML = badges
    .map((b) => {
      const unlocked = b.cur >= b.goal;
      const lvl = unlocked ? 2 : b.cur > 0 ? 1 : 0;
      const pct = Math.min(100, Math.round((b.cur / b.goal) * 100));
      return `
        <div class="badge-card ${lvl > 0 ? 'unlocked' : ''}">
          <div class="badge-head">
            <span class="badge-icon"><i data-lucide="${b.icon}"></i></span>
            <div style="min-width:0;">
              <div class="shop-item-title">${b.title}</div>
              <div class="muted" style="font-size:12px;">Рівень ${lvl} з 3</div>
            </div>
          </div>
          <div class="progress-track" style="margin:4px 0 2px;"><div class="progress-bar" style="width:${pct}%"></div></div>
          <div class="muted" style="font-size:12px;">${String(b.cur).replace('.', ',')} / ${b.goal} ${b.unit}</div>
        </div>`;
    })
    .join('');

  const today = localDateStr();
  if (meta.shopDailyDate !== today) {
    meta.shopDailyDate = today;
    meta.shopDailyCount = 0;
  }

  $('shopGrid').innerHTML = SHOP_ITEMS.map((item) => {
    const owned = meta.shopOwned.includes(item.id);
    const disabled = owned || meta.bones < item.price || meta.shopDailyCount >= SHOP_DAILY_LIMIT;
    return `
      <div class="shop-item">
        <div>
          <div class="shop-item-title">${escapeHtml(item.title)}</div>
          <div class="muted">${item.price} кісточок</div>
        </div>
        <button type="button" class="btn secondary btn-full" data-buy="${item.id}" ${disabled ? 'disabled' : ''}>
          ${owned ? 'Отримано' : 'Обміняти'}
        </button>
      </div>`;
  }).join('');

  $('shopGrid').querySelectorAll('[data-buy]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const item = SHOP_ITEMS.find((i) => i.id === btn.dataset.buy);
      if (!item || meta.shopOwned.includes(item.id) || meta.bones < item.price || meta.shopDailyCount >= SHOP_DAILY_LIMIT) return;
      meta.bones -= item.price;
      meta.shopOwned.push(item.id);
      meta.shopDailyCount += 1;
      saveJson(STORAGE.meta, meta);
      updateHeaderBones();
      renderProfile();
      renderHome();
    });
  });

  renderClubBox();
  renderFeed();
  renderReviewsList();
  refreshIcons();
}

function renderFeed() {
  const dog = getActiveDog();
  $('postDogNameLbl').textContent = dog.name;
  const list = $('feedList');
  let posts = meta.feedPosts || [];
  if (currentFeedFilter === 'buddy') posts = posts.filter((p) => p.lookingBuddy);
  if (currentFeedFilter === 'contest') posts = posts.filter((p) => p.isContest);

  if (!posts.length) {
    list.innerHTML = '<div class="empty-state">У цій рубриці поки немає дописів.</div>';
    return;
  }

  list.innerHTML = posts
    .map((p) => {
      const isFollowing = (meta.followedDogs || []).includes(p.dogName);
      const comments = Array.isArray(p.comments) ? p.comments : [];
      const commentsOpen = openCommentPostIds.has(p.id);
      return `
      <article class="feed-post">
        <div class="feed-head">
          <img class="feed-avatar" src="${escapeHtml(p.avatar || FALLBACK_DOG_SVG)}" alt="${escapeHtml(p.dogName)}" onerror="this.onerror=null;this.src='${FALLBACK_DOG_SVG}'" />
          <div style="flex:1;min-width:0;">
            <strong>${escapeHtml(p.dogName)}${p.breed ? ` · ${escapeHtml(p.breed)}` : ''}</strong>
            <div class="muted">${escapeHtml(p.location || 'Одеса')} · ${escapeHtml(p.time || '')}</div>
          </div>
          ${
            !p.isMine
              ? `<button type="button" class="follow-pill ${isFollowing ? 'following' : ''}" data-follow="${escapeHtml(p.dogName)}">${isFollowing ? 'Підписані' : 'Підписатися'}</button>`
              : ''
          }
        </div>
        ${
          p.lookingBuddy || p.isContest
            ? `<div style="display:flex;gap:6px;flex-wrap:wrap;">
                 ${p.lookingBuddy ? '<span class="tag moss">Шукає компанію</span>' : ''}
                 ${p.isContest ? '<span class="tag amber">Фотоконкурс</span>' : ''}
               </div>`
            : ''
        }
        <p>${escapeHtml(p.text)}</p>
        ${p.photo ? `<img class="feed-photo" src="${p.photo}" alt="Фото допису" data-zoom-src="${p.photo}" />` : ''}
        <div class="feed-actions">
          <button type="button" class="feed-btn ${p.liked ? 'active' : ''}" data-like="${escapeHtml(p.id)}">
            <i data-lucide="heart"></i> ${p.likes || 0}
          </button>
          <button type="button" class="feed-btn" data-toggle-comments="${escapeHtml(p.id)}">
            <i data-lucide="message-circle"></i> ${comments.length}
          </button>
          ${
            p.lookingBuddy && !p.isMine
              ? `<button type="button" class="feed-btn ${p.joined ? 'joined' : ''}" data-join="${escapeHtml(p.id)}">
                   <i data-lucide="users"></i> ${p.joined ? 'Ви йдете' : 'Я піду'} (${p.joinCount || 0})
                 </button>`
              : ''
          }
          ${
            p.isMine
              ? `<button type="button" class="text-btn danger-text" style="margin-left:auto;font-size:13px;" data-del-post="${escapeHtml(p.id)}">Видалити</button>`
              : ''
          }
        </div>
        <div class="comments-wrap ${commentsOpen ? '' : 'hidden'}">
          ${comments.map((c) => `<div class="comment-line"><strong>${escapeHtml(c.author)}:</strong> ${escapeHtml(c.text)}</div>`).join('')}
          <form class="comment-form" data-comment-form="${escapeHtml(p.id)}">
            <input type="text" placeholder="Написати коментар..." maxlength="120" required />
            <button type="submit" class="btn secondary">Надіслати</button>
          </form>
        </div>
      </article>`;
    })
    .join('');

  list.querySelectorAll('[data-follow]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const targetName = btn.dataset.follow;
      if (meta.followedDogs.includes(targetName)) {
        meta.followedDogs = meta.followedDogs.filter((n) => n !== targetName);
      } else {
        meta.followedDogs.push(targetName);
      }
      saveJson(STORAGE.meta, meta);
      renderFeed();
      refreshIcons();
    });
  });

  list.querySelectorAll('[data-like]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const post = meta.feedPosts.find((p) => p.id === btn.dataset.like);
      if (!post) return;
      post.liked = !post.liked;
      post.likes = Math.max(0, (post.likes || 0) + (post.liked ? 1 : -1));
      saveJson(STORAGE.meta, meta);
      renderFeed();
      refreshIcons();
    });
  });

  list.querySelectorAll('[data-toggle-comments]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.toggleComments;
      if (openCommentPostIds.has(id)) openCommentPostIds.delete(id);
      else openCommentPostIds.add(id);
      renderFeed();
      refreshIcons();
    });
  });

  list.querySelectorAll('[data-comment-form]').forEach((form) => {
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const input = form.querySelector('input');
      const txt = input.value.trim();
      if (!txt) return;
      const post = meta.feedPosts.find((p) => p.id === form.dataset.commentForm);
      if (!post) return;
      if (!Array.isArray(post.comments)) post.comments = [];
      post.comments.push({ author: getActiveDog().name, text: txt });
      openCommentPostIds.add(post.id);
      saveJson(STORAGE.meta, meta);
      renderFeed();
      refreshIcons();
    });
  });

  list.querySelectorAll('[data-join]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const post = meta.feedPosts.find((p) => p.id === btn.dataset.join);
      if (!post) return;
      post.joined = !post.joined;
      post.joinCount = Math.max(0, (post.joinCount || 0) + (post.joined ? 1 : -1));
      saveJson(STORAGE.meta, meta);
      renderFeed();
      refreshIcons();
    });
  });

  list.querySelectorAll('[data-del-post]').forEach((btn) => {
    btn.addEventListener('click', () => {
      meta.feedPosts = meta.feedPosts.filter((p) => p.id !== btn.dataset.delPost);
      saveJson(STORAGE.meta, meta);
      renderProfile();
    });
  });

  list.querySelectorAll('[data-zoom-src]').forEach((img) => {
    img.addEventListener('click', () => openLightbox(img.dataset.zoomSrc));
  });
}

function renderClubBox() {
  const key = $('clubSelect').value;
  const c = CLUBS[key] || CLUBS.beagle;
  const pct = Math.min(100, Math.round((c.currentKm / c.goalKm) * 100));
  $('clubChallengeBox').innerHTML = `
    <p class="muted">Челендж тижня: ${c.currentKm} з ${c.goalKm} км · ${c.members} учасників</p>
    <div class="progress-track"><div class="progress-bar" style="width:${pct}%"></div></div>
    <p class="muted">Лідер: <strong>${escapeHtml(c.leader)}</strong></p>
  `;
}

function renderReviewsList() {
  const avg = meta.reviews.length
    ? (meta.reviews.reduce((s, r) => s + r.stars, 0) / meta.reviews.length).toFixed(1).replace('.', ',')
    : '5,0';
  $('walkerRatingVal').textContent = avg;
  $('allReviewsList').innerHTML = meta.reviews
    .map(
      (r) => `
      <div class="list-item">
        <div class="row-between">
          <strong>${escapeHtml(r.author)}</strong>
          <span class="tag amber">${r.stars} / 5</span>
        </div>
        <p class="muted">${escapeHtml(r.text)}</p>
      </div>`
    )
    .join('');
}

/* --- Ініціалізація подій --- */
function bindEvents() {
  window.addEventListener('online', updateNetworkBadge);
  window.addEventListener('offline', updateNetworkBadge);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeDogModal();
      closeLightbox();
    }
  });

  $('activeWalkBanner').addEventListener('click', () => navigate('active'));

  $('headerBonesBtn').addEventListener('click', () => {
    navigate('profile');
    setTimeout(() => $('rewardsSectionCard')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60);
  });

  $('toggleHealthFormBtn').addEventListener('click', () => {
    const form = $('healthForm');
    form.classList.toggle('hidden');
    if (!$('healthDate').value) {
      $('healthDate').value = localDateStr(new Date(Date.now() + 7 * 86400000));
    }
  });

  $('healthForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const title = $('healthTitle').value.trim();
    const date = $('healthDate').value;
    if (!title || !date) return;
    const dog = getActiveDog();
    if (!Array.isArray(dog.health)) dog.health = [];
    dog.health.unshift({ id: `h_${Date.now()}`, title, date });
    saveJson(STORAGE.meta, meta);
    $('healthTitle').value = '';
    $('healthForm').classList.add('hidden');
    renderHealthList();
  });

  $('editActiveDogBtn').addEventListener('click', () => openDogModal(getActiveDog().id));
  $('profileAddDogBtn').addEventListener('click', () => openDogModal(null));
  $('closeDogModalBtn').addEventListener('click', closeDogModal);
  $('cancelDogModalBtn').addEventListener('click', closeDogModal);
  $('dogModal').addEventListener('click', (e) => {
    if (e.target === $('dogModal')) closeDogModal();
  });

  $('dogFormPhotoFile').addEventListener('change', async (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    try {
      pendingDogPhoto = await resizeImageToDataUrl(file, 200);
      $('dogFormPreview').src = pendingDogPhoto;
      $('clearDogPhotoBtn').classList.remove('hidden');
    } catch {
      // ignore
    }
  });

  $('clearDogPhotoBtn').addEventListener('click', () => {
    pendingDogPhoto = '';
    $('dogFormPhotoFile').value = '';
    $('dogFormPreview').src = FALLBACK_DOG_SVG;
    $('clearDogPhotoBtn').classList.add('hidden');
  });

  $('dogFormAge').addEventListener('keydown', (e) => {
    if (['e', 'E', '+', '-', '.', ','].includes(e.key)) e.preventDefault();
  });

  $('dogFormWeight').addEventListener('keydown', (e) => {
    if (['e', 'E', '+', '-'].includes(e.key)) e.preventDefault();
  });

  $('dogForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const errEl = $('dogFormError');
    const showErr = (msg) => {
      errEl.textContent = msg;
      errEl.classList.remove('hidden');
    };
    errEl.classList.add('hidden');

    const name = $('dogFormName').value.trim();
    const breed = $('dogFormBreed').value.trim();
    const ageRaw = $('dogFormAge').value.trim();
    const weightRaw = $('dogFormWeight').value.trim();

    if (!name || !/\p{L}/u.test(name)) {
      return showErr('Вкажіть коректну кличку (має містити літери).');
    }
    if (breed && !/\p{L}/u.test(breed)) {
      return showErr('Порода має містити літери, а не лише цифри.');
    }
    if (ageRaw !== '' && (Number(ageRaw) < 0 || Number(ageRaw) > 30 || !Number.isInteger(Number(ageRaw)))) {
      return showErr('Вік має бути цілим числом від 0 до 30 років.');
    }
    if (weightRaw !== '' && (Number(weightRaw) < 0.5 || Number(weightRaw) > 120)) {
      return showErr('Вага має бути від 0,5 до 120 кг.');
    }

    const payload = {
      name,
      breed,
      age: ageRaw !== '' ? formatAgeUk(ageRaw) : '',
      weight: weightRaw !== '' ? formatWeightUk(weightRaw) : '',
      note: $('dogFormNote').value.trim(),
      photo: pendingDogPhoto,
    };

    if (editingDogId) {
      const target = meta.dogs.find((d) => d.id === editingDogId);
      if (target) Object.assign(target, payload);
    } else {
      const newDog = { id: `dog_${Date.now()}`, ...payload, xp: 0, health: [] };
      meta.dogs.push(newDog);
      meta.activeDogId = newDog.id;
      selectedWalkDogIds = [newDog.id];
    }

    saveJson(STORAGE.meta, meta);
    closeDogModal();
    renderHome();
    if (currentScreen === 'profile') renderProfile();
  });

  $('deleteDogBtn').addEventListener('click', () => {
    if (!editingDogId || meta.dogs.length <= 1) return;
    meta.dogs = meta.dogs.filter((d) => d.id !== editingDogId);
    if (!meta.dogs.some((d) => d.id === meta.activeDogId)) {
      meta.activeDogId = meta.dogs[0].id;
    }
    ensureSelectedWalkDogs();
    saveJson(STORAGE.meta, meta);
    closeDogModal();
    renderHome();
    if (currentScreen === 'profile') renderProfile();
  });

  $('planMode').addEventListener('change', updatePlanFormTitle);

  document.querySelectorAll('#planTimeSlots .slot-chip').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('#planTimeSlots .slot-chip').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      const curDate = ($('planDateTime').value || '').slice(0, 10) || localDateStr();
      $('planDateTime').value = `${curDate}T${btn.dataset.slot}`;
    });
  });

  document.querySelectorAll('#planDurSlots .slot-chip').forEach((btn) => {
    btn.addEventListener('click', () => {
      $('planDuration').value = btn.dataset.dur;
      syncDurationSlotHighlight();
    });
  });

  $('planDuration').addEventListener('input', syncDurationSlotHighlight);

  $('btnWalkSelf').addEventListener('click', () => {
    if (!session) {
      selectedWalkDogIds = [getActiveDog().id];
      pendingImmediateMode = 'self';
      if (!plan) {
        plan = {
          mode: 'self',
          location: 'Старосінний сквер',
          dateTime: `${localDateStr()}T11:00`,
          duration: 30,
          dogIds: [...selectedWalkDogIds],
          dogNames: getActiveDog().name,
          note: '',
        };
        saveJson(STORAGE.plan, plan);
      }
    }
    navigate('active');
  });

  $('btnOrderWalker').addEventListener('click', () => {
    $('planMode').value = 'walker';
    updatePlanFormTitle();
    navigate('walks');
  });

  $('btnEditPlan').addEventListener('click', () => navigate('walks'));
  $('goToWalkBtn').addEventListener('click', () => {
    if (!session) {
      if (plan?.dogIds?.length) selectedWalkDogIds = [...plan.dogIds];
      pendingImmediateMode = plan?.mode || 'self';
    }
    navigate('active');
  });

  $('planForm').addEventListener('submit', (e) => {
    e.preventDefault();
    ensureSelectedWalkDogs();
    const chosenNames = meta.dogs
      .filter((d) => selectedWalkDogIds.includes(d.id))
      .map((d) => d.name)
      .join(', ');
    plan = {
      mode: $('planMode').value,
      location: $('planLocation').value,
      dateTime: $('planDateTime').value,
      duration: Number($('planDuration').value) || 30,
      dogIds: [...selectedWalkDogIds],
      dogNames: chosenNames,
      note: $('planNote').value.trim(),
    };
    saveJson(STORAGE.plan, plan);
    renderHome();
    if (liveMap) {
      const loc = LOCATIONS[plan.location] || LOCATIONS['Старосінний сквер'];
      liveMap.setView([loc.lat, loc.lng], 16);
      drawLiveZones(loc);
    }
    navigate('home');
  });

  $('loadDemoRoutesBtn').addEventListener('click', loadDemoRoutes);

  $('startBtn').addEventListener('click', startWalk);
  $('pauseBtn').addEventListener('click', pauseWalk);
  $('resumeBtn').addEventListener('click', resumeWalk);
  $('stepGpsBtn').addEventListener('click', stepDemoGps);
  $('confirmFinishBtn').addEventListener('click', () => {
    if (!session) return;
    if (window.confirm('Завершити поточний вигул і зберегти маршрут в історію?')) {
      finishWalk();
    }
  });
  $('sosBtn').addEventListener('click', () => {
    vibrate([120, 60, 120]);
    showSafetyWarning('SOS активовано: координати готові для передачі екстреному контакту.');
  });

  $('evWaterBtn').addEventListener('click', () => addEvent('water'));
  $('evToiletBtn').addEventListener('click', () => addEvent('toilet'));
  $('evPhotoBtn').addEventListener('click', () => {
    if (!session || session.state !== 'RUNNING') return;
    $('walkPhotoInput').value = '';
    $('walkPhotoInput').click();
  });
  $('walkPhotoInput').addEventListener('change', async (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file || !session || session.state !== 'RUNNING') return;
    try {
      const thumb = await resizeImageToDataUrl(file, 480);
      addEvent('photo', thumb);
    } catch {
      // ignore
    }
  });

  $('closeLightboxBtn').addEventListener('click', closeLightbox);
  $('photoLightbox').addEventListener('click', (e) => {
    if (e.target === $('photoLightbox')) closeLightbox();
  });

  setupHoldToFinish();

  $('backFromSummaryBtn').addEventListener('click', () => {
    navigate(meta.role === 'walker' ? 'walks' : 'home');
  });

  $('reviewForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const stars = Number($('reviewStars').value);
    const text = $('reviewText').value.trim() || 'Усе пройшло спокійно.';
    meta.reviews.unshift({
      id: `rev_${Date.now()}`,
      author: meta.user.name || 'Користувач',
      stars,
      text,
      date: new Date().toLocaleDateString('uk-UA'),
    });
    saveJson(STORAGE.meta, meta);
    $('reviewStatus').textContent = 'Відгук збережено. Дякуємо!';
    $('reviewText').value = '';
  });

  $('openDisputeBtn').addEventListener('click', () => {
    $('reviewStatus').textContent = 'Звернення до підтримки зафіксовано (демо).';
  });

  $('exportJsonBtn').addEventListener('click', () => {
    if (!currentSummaryRecord) return;
    const blob = new Blob([JSON.stringify(currentSummaryRecord, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${currentSummaryRecord.id}.json`;
    a.click();
    URL.revokeObjectURL(url);
  });

  $('shareToFeedBtn').addEventListener('click', () => {
    if (!currentSummaryRecord) return;
    if ((meta.feedPosts || []).some((p) => p.walkId === currentSummaryRecord.id)) return;
    const dog = meta.dogs.find((d) => d.id === currentSummaryRecord.dogId) || getActiveDog();
    const firstPhoto = (currentSummaryRecord.eventLog || []).find((e) => e.type === 'photo' && e.photo)?.photo || '';
    meta.feedPosts.unshift({
      id: `fp_${Date.now()}`,
      walkId: currentSummaryRecord.id,
      dogName: currentSummaryRecord.dogName,
      breed: dog.breed || '',
      avatar: dog.photo || '',
      location: currentSummaryRecord.location,
      time: `Сьогодні, ${fmtTimeNow()}`,
      text: `Завершили вигул: ${fmtKm(currentSummaryRecord.distanceM)} км за ${fmtDuration(currentSummaryRecord.activeMs)}.`,
      photo: firstPhoto,
      lookingBuddy: false,
      isContest: Boolean(firstPhoto),
      likes: 0,
      liked: false,
      joined: false,
      joinCount: 0,
      comments: [],
      isMine: true,
    });
    saveJson(STORAGE.meta, meta);
    const btn = $('shareToFeedBtn');
    btn.disabled = true;
    btn.innerHTML = '<i data-lucide="check"></i> Опубліковано у стрічці';
    refreshIcons();
  });

  $('toggleMarkFormBtn').addEventListener('click', () => {
    $('safetyMarkForm').classList.toggle('hidden');
  });

  document.querySelectorAll('#mapFilterRow [data-map-filter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('#mapFilterRow [data-map-filter]').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      currentMapFilter = btn.dataset.mapFilter;
      renderSafetyMarks();
    });
  });

  $('safetyMarkForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const text = $('markText').value.trim();
    if (!text) return;
    const locName = $('markLoc').value;
    const base = LOCATIONS[locName] || LOCATIONS['Старосінний сквер'];
    const newMark = {
      id: `m_${Date.now()}`,
      type: $('markType').value,
      loc: locName,
      lat: Number((base.lat + (Math.random() - 0.5) * 0.0014).toFixed(6)),
      lng: Number((base.lng + (Math.random() - 0.5) * 0.0014).toFixed(6)),
      text,
      confirmations: 1,
      updatedAt: Date.now(),
    };
    meta.safetyMarks.unshift(newMark);
    saveJson(STORAGE.meta, meta);
    $('markText').value = '';
    $('safetyMarkForm').classList.add('hidden');
    renderSafetyMarks();
    if (safetyMap) safetyMap.setView([newMark.lat, newMark.lng], 16, { animate: true });
  });

  $('switchRoleBtn').addEventListener('click', () => {
    meta.role = meta.role === 'owner' ? 'walker' : 'owner';
    saveJson(STORAGE.meta, meta);
    navigate(meta.role === 'walker' ? 'radar' : 'home');
  });

  $('toggleAuthBtn').addEventListener('click', () => {
    $('authForm').classList.toggle('hidden');
    $('authName').value = meta.user.name || '';
    $('authEmail').value = meta.user.email || '';
  });

  $('authForm').addEventListener('submit', (e) => {
    e.preventDefault();
    meta.user.name = $('authName').value.trim() || 'Користувач';
    meta.user.email = $('authEmail').value.trim();
    saveJson(STORAGE.meta, meta);
    $('authForm').classList.add('hidden');
    renderProfile();
  });

  $('clubSelect').addEventListener('change', renderClubBox);

  document.querySelectorAll('#feedFilterRow [data-feed-filter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('#feedFilterRow [data-feed-filter]').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      currentFeedFilter = btn.dataset.feedFilter;
      renderFeed();
      refreshIcons();
    });
  });

  $('togglePostFormBtn').addEventListener('click', () => {
    $('postForm').classList.toggle('hidden');
    refreshIcons();
  });

  $('postPhotoInput').addEventListener('change', async (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    try {
      pendingPostPhoto = await resizeImageToDataUrl(file, 480);
      $('postPhotoBtnLbl').textContent = 'Фото додано';
    } catch {
      // ignore
    }
  });

  $('postForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const text = $('postText').value.trim();
    if (!text) return;
    const dog = getActiveDog();
    meta.feedPosts.unshift({
      id: `fp_${Date.now()}`,
      dogName: dog.name,
      breed: dog.breed || '',
      avatar: dog.photo || '',
      location: plan?.location || 'Одеса',
      time: `Сьогодні, ${fmtTimeNow()}`,
      text,
      photo: pendingPostPhoto,
      lookingBuddy: $('postLookingBuddy').checked,
      isContest: $('postIsContest').checked,
      likes: 0,
      liked: false,
      joined: false,
      joinCount: 0,
      comments: [],
      isMine: true,
    });
    saveJson(STORAGE.meta, meta);
    $('postText').value = '';
    $('postLookingBuddy').checked = false;
    $('postIsContest').checked = false;
    $('postPhotoInput').value = '';
    $('postPhotoBtnLbl').textContent = 'Додати фото';
    pendingPostPhoto = '';
    $('postForm').classList.add('hidden');
    renderProfile();
  });

  // Прихований режим перевірки: 5 тапів по версії у Профілі
  $('versionTapTarget').addEventListener('click', () => {
    versionTapCount += 1;
    clearTimeout(versionTapResetTimer);
    versionTapResetTimer = setTimeout(() => (versionTapCount = 0), 3000);
    if (versionTapCount >= 5) {
      versionTapCount = 0;
      debugEnabled = !debugEnabled;
      $('rulesDrawer').classList.toggle('hidden', !debugEnabled);
      renderRulesDrawer();
      renderActiveWalk();
    }
  });

  $('closeRulesBtn').addEventListener('click', () => {
    debugEnabled = false;
    $('rulesDrawer').classList.add('hidden');
    renderActiveWalk();
  });

  $('saveRulesBtn').addEventListener('click', () => {
    rules = {
      intervalSec: Math.max(1, Number($('ruleIntervalSec').value) || 5),
      minDistM: Math.max(0, Number($('ruleMinDistM').value) || 4),
      maxAccM: Math.max(5, Number($('ruleMaxAccM').value) || 25),
      simDenyGeo: $('simDenyGeo').checked,
      simOffline: $('simOffline').checked,
    };
    saveJson(STORAGE.rules, rules);
    updateNetworkBadge();
    $('rulesDrawer').classList.add('hidden');
  });
}

/* --- Запуск --- */
function init() {
  migrateMeta();
  bindEvents();
  updateNetworkBadge();
  renderRulesDrawer();
  renderPlanForm();
  renderHome();
  renderActiveWalk();
  renderBottomNav();
  restoreSessionIfAny();
  refreshIcons();
}

document.addEventListener('DOMContentLoaded', init);
