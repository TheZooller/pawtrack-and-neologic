import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:math';

import 'package:flutter/foundation.dart';
import 'package:geolocator/geolocator.dart';
import 'package:image_picker/image_picker.dart';
import 'package:path/path.dart' as p;
import 'package:path_provider/path_provider.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../../config/tracking_rules.dart';
import '../../data/local_walk_db.dart';
import '../../models/app_models.dart';

enum WalkState { idle, running, paused }

enum WalkBannerKind { info, warning, error }

class ExportedJsonResult {
  final String filePath;
  final String jsonContent;

  const ExportedJsonResult({
    required this.filePath,
    required this.jsonContent,
  });
}

/// Головний контролер стану MVP «PawTrack».
/// Враховує всі технічні вимоги рев'ю:
/// 1. Монотонний облік активного часу через Stopwatch (не залежить від переведення годинника).
/// 2. Збереження точок і подій у SQLite O(1) замість перезапису списку в SharedPreferences.
/// 3. Оновлення lastSeenMs на диску раз на 10 с через послідовну чергу запису (_writeQueue),
///    що повністю виключає гонку («примарну сесію») під час завершення вигулу.
/// 4. Анти-залипання фільтра швидкості після 4 відхилених поспіль стрибків (нова база + segmentBreak).
/// 5. Індикація холодного старту GPS («Пошук GPS-сигналу…» та поточна точність).
/// 6. Реальна зйомка фото через image_picker зі збереженням координат, часу та шляху до файлу.
class WalkController extends ChangeNotifier {
  static const _keyDogs = 'pawtrack_dogs_v1';
  static const _keyActiveDogId = 'pawtrack_active_dog_id_v1';
  static const _keyPlan = 'pawtrack_plan_v1';
  static const _keySafetyMarks = 'pawtrack_safety_marks_v1';

  final LocalWalkDatabase _db = LocalWalkDatabase.instance;
  final ImagePicker _imagePicker = ImagePicker();
  final Stopwatch _activeStopwatch = Stopwatch();

  Future<void> _writeQueue = Future<void>.value();

  WalkState state = WalkState.idle;
  String? sessionId;
  bool isWalkerOrderSession = false;

  List<DogProfile> dogs = const [
    DogProfile(
      id: 'rex',
      name: 'Рекс',
      breed: 'Бігль',
      ageYears: 3,
      weightKg: 13.5,
      medicalNote: 'Алергія на курку',
      xp: 0,
      bonesBalance: 15,
    ),
    DogProfile(
      id: 'luna',
      name: 'Луна',
      breed: 'Коргі пемброк',
      ageYears: 2,
      weightKg: 10.8,
      medicalNote: 'Дружня, любить м’яч',
      xp: 0,
      bonesBalance: 10,
    ),
  ];
  String activeDogId = 'rex';
  WalkPlan? activePlan;
  List<SafetyZoneMark> safetyMarks = [];

  String walkDogId = 'rex';
  String dogName = 'Рекс';
  String locationName = 'Старосінний сквер';

  String? statusMessage;
  WalkBannerKind bannerKind = WalkBannerKind.info;
  bool isSearchingGps = false;
  double? lastAccuracyMeters;

  int _accumulatedActiveMs = 0;
  int? _lastResumeEpochMs;
  int _secondsSinceLastPersist = 0;
  int _consecutiveSpeedRejects = 0;
  bool _justResumed = false;
  bool _isFinishing = false;

  double distanceMeters = 0;
  final List<GpsTrackPoint> points = [];
  final List<WalkEvent> events = [];
  List<WalkSummary> history = [];

  Timer? _tickTimer;
  StreamSubscription<Position>? _positionSub;

  DogProfile get activeDog =>
      dogs.firstWhere((d) => d.id == activeDogId, orElse: () => dogs.first);

  int get activeMs =>
      _accumulatedActiveMs +
      (state == WalkState.running ? _activeStopwatch.elapsedMilliseconds : 0);

  int get waterCount => events.where((e) => e.type == WalkEventType.water).length;
  int get toiletCount => events.where((e) => e.type == WalkEventType.toilet).length;
  int get photoCount => events.where((e) => e.type == WalkEventType.photo).length;

  List<SafetyZoneMark> get activeSafetyMarks =>
      safetyMarks.where((m) => !m.isExpired()).toList();

  void _setBanner(String? message, [WalkBannerKind kind = WalkBannerKind.info]) {
    statusMessage = message;
    bannerKind = kind;
  }

  Future<void> _enqueueDbWrite(Future<void> Function() task) {
    _writeQueue = _writeQueue.then((_) => task()).catchError((Object _) {});
    return _writeQueue;
  }

  Future<void> initialize() async {
    final prefs = await SharedPreferences.getInstance();

    // 1. Собаки
    final rawDogs = prefs.getString(_keyDogs);
    if (rawDogs != null) {
      final list = (jsonDecode(rawDogs) as List<dynamic>)
          .map((e) => DogProfile.fromJson(e as Map<String, dynamic>))
          .toList();
      if (list.isNotEmpty) dogs = list;
    }
    final savedDogId = prefs.getString(_keyActiveDogId);
    if (savedDogId != null && dogs.any((d) => d.id == savedDogId)) {
      activeDogId = savedDogId;
    }

    // 2. Збережений план вигулу
    final rawPlan = prefs.getString(_keyPlan);
    if (rawPlan != null) {
      activePlan = WalkPlan.fromJson(jsonDecode(rawPlan) as Map<String, dynamic>);
      locationName = activePlan!.locationName;
    }

    // 3. Мітки безпеки (відразу відсіваємо прострочені за expiresAt)
    final rawMarks = prefs.getString(_keySafetyMarks);
    if (rawMarks != null) {
      safetyMarks = (jsonDecode(rawMarks) as List<dynamic>)
          .map((e) => SafetyZoneMark.fromJson(e as Map<String, dynamic>))
          .where((m) => !m.isExpired())
          .toList();
    } else {
      final now = DateTime.now();
      safetyMarks = [
        SafetyZoneMark(
          id: 'm1',
          type: SafetyMarkType.danger,
          locationName: 'Старосінний сквер',
          description: 'Бродячі пси біля північного входу',
          lat: 46.4701,
          lng: 30.7402,
          confirmations: 4,
          updatedAt: now.subtract(const Duration(days: 2)),
        ),
        SafetyZoneMark(
          id: 'm2',
          type: SafetyMarkType.convenient,
          locationName: 'Сквер Куликове поле',
          description: 'Огороджений майданчик для тренувань',
          lat: 46.4653,
          lng: 30.7434,
          confirmations: 7,
          updatedAt: now.subtract(const Duration(days: 3)),
        ),
      ];
      await _persistSafetyMarks();
    }

    // 4. Заголовки історії вигулів із SQLite (без тисяч GPS-точок у пам'яті)
    history = await _db.loadHistoryHeaders();

    // 5. Відновлення незавершеної сесії із SQLite (без зарахування закритого часу)
    final metaRow = await _db.getActiveSessionMeta();
    if (metaRow != null) {
      final restoredId = metaRow['session_id'] as String;
      sessionId = restoredId;
      walkDogId = (metaRow['dog_id'] as String?) ?? activeDog.id;
      dogName = (metaRow['dog_name'] as String?) ?? activeDog.name;
      locationName = (metaRow['location_name'] as String?) ?? 'Старосінний сквер';
      isWalkerOrderSession = ((metaRow['is_walker_order'] as num?)?.toInt() ?? 0) == 1;
      _accumulatedActiveMs = (metaRow['accumulated_active_ms'] as num?)?.toInt() ?? 0;
      distanceMeters = (metaRow['distance_meters'] as num?)?.toDouble() ?? 0;

      points
        ..clear()
        ..addAll(await _db.getPointsForSession(restoredId));
      events
        ..clear()
        ..addAll(await _db.getEventsForSession(restoredId));

      final savedState = metaRow['state'] as String?;
      if (savedState == WalkState.running.name) {
        final nowEpoch = DateTime.now().millisecondsSinceEpoch;
        final lastSeen = (metaRow['last_seen_epoch_ms'] as num?)?.toInt() ?? nowEpoch;
        final lastResume = (metaRow['last_resume_epoch_ms'] as num?)?.toInt() ?? lastSeen;
        _accumulatedActiveMs += max(0, lastSeen - lastResume);
      }

      _activeStopwatch
        ..stop()
        ..reset();
      _lastResumeEpochMs = null;
      _justResumed = true;
      isSearchingGps = false;
      state = WalkState.paused;
      _setBanner(
        'Сесію відновлено на паузі. Час, коли застосунок був закритий, не зараховано.',
        WalkBannerKind.info,
      );
      await _enqueueDbWrite(_persistActiveMetaNow);
    }

    notifyListeners();
  }

  /* --- Управління собаками, планом та мітками безпеки --- */
  Future<void> selectActiveDog(String id) async {
    if (!dogs.any((d) => d.id == id)) return;
    activeDogId = id;
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_keyActiveDogId, id);
    notifyListeners();
  }

  Future<void> saveDogProfile(DogProfile profile) async {
    final idx = dogs.indexWhere((d) => d.id == profile.id);
    final updated = List<DogProfile>.of(dogs);
    if (idx >= 0) {
      updated[idx] = profile;
    } else {
      updated.add(profile);
      activeDogId = profile.id;
    }
    dogs = updated;
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_keyDogs, jsonEncode(dogs.map((d) => d.toJson()).toList()));
    await prefs.setString(_keyActiveDogId, activeDogId);
    notifyListeners();
  }

  Future<void> saveWalkPlan(WalkPlan plan) async {
    activePlan = plan;
    if (state == WalkState.idle) {
      locationName = plan.locationName;
    }
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_keyPlan, jsonEncode(plan.toJson()));
    notifyListeners();
  }

  Future<void> addSafetyMark({
    required SafetyMarkType type,
    required String locationName,
    required String description,
    required double lat,
    required double lng,
  }) async {
    final mark = SafetyZoneMark(
      id: 'mark_${DateTime.now().millisecondsSinceEpoch}',
      type: type,
      locationName: locationName,
      description: description,
      lat: lat,
      lng: lng,
      updatedAt: DateTime.now(),
    );
    safetyMarks = [mark, ...activeSafetyMarks];
    await _persistSafetyMarks();
    notifyListeners();
  }

  Future<void> confirmSafetyMark(String markId) async {
    safetyMarks = activeSafetyMarks
        .map((m) => m.id == markId ? m.confirm() : m)
        .toList();
    await _persistSafetyMarks();
    notifyListeners();
  }

  Future<void> removeSafetyMark(String markId) async {
    safetyMarks = activeSafetyMarks.where((m) => m.id != markId).toList();
    await _persistSafetyMarks();
    notifyListeners();
  }

  Future<void> _persistSafetyMarks() async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(
      _keySafetyMarks,
      jsonEncode(activeSafetyMarks.map((m) => m.toJson()).toList()),
    );
  }

  /* --- Дозволи та налаштування фонового GPS --- */
  Future<bool> _ensurePermission() async {
    final serviceEnabled = await Geolocator.isLocationServiceEnabled();
    if (!serviceEnabled) {
      _setBanner(
        'Службу геолокації вимкнено. Увімкніть GPS у налаштуваннях пристрою.',
        WalkBannerKind.error,
      );
      notifyListeners();
      return false;
    }
    LocationPermission permission = await Geolocator.checkPermission();
    if (permission == LocationPermission.denied) {
      permission = await Geolocator.requestPermission();
    }
    if (permission == LocationPermission.denied ||
        permission == LocationPermission.deniedForever) {
      _setBanner(
        'Доступ до геолокації заборонено. Старт вигулу заблоковано.',
        WalkBannerKind.error,
      );
      notifyListeners();
      return false;
    }
    return true;
  }

  LocationSettings _buildLocationSettings() {
    if (defaultTargetPlatform == TargetPlatform.android) {
      return AndroidSettings(
        accuracy: LocationAccuracy.bestForNavigation,
        distanceFilter: TrackingRules.minDistanceMeters.round(),
        intervalDuration: const Duration(seconds: TrackingRules.gpsSaveIntervalSec),
        foregroundNotificationConfig: const ForegroundNotificationConfig(
          notificationTitle: 'PawTrack: активний вигул',
          notificationText: 'Запис GPS-маршруту триває у фоновому режимі',
          enableWakeLock: true,
        ),
      );
    }
    if (defaultTargetPlatform == TargetPlatform.iOS ||
        defaultTargetPlatform == TargetPlatform.macOS) {
      return AppleSettings(
        accuracy: LocationAccuracy.bestForNavigation,
        activityType: ActivityType.fitness,
        distanceFilter: TrackingRules.minDistanceMeters.round(),
        pauseLocationUpdatesAutomatically: false,
        allowBackgroundLocationUpdates: true,
      );
    }
    return const LocationSettings(
      accuracy: LocationAccuracy.high,
      distanceFilter: 4,
    );
  }

  /* --- Життєвий цикл сесії вигулу --- */
  Future<void> startWalk({bool usePlan = false}) async {
    if (state != WalkState.idle) return;
    if (!await _ensurePermission()) return;

    final nowEpoch = DateTime.now().millisecondsSinceEpoch;
    final dog = activeDog;
    sessionId = 'walk_$nowEpoch';
    walkDogId = usePlan && activePlan != null ? activePlan!.dogId : dog.id;
    dogName = usePlan && activePlan != null ? activePlan!.dogName : dog.name;
    locationName = usePlan && activePlan != null
        ? activePlan!.locationName
        : (activePlan?.locationName ?? 'Старосінний сквер');
    isWalkerOrderSession = usePlan && (activePlan?.isWalkerOrder ?? false);

    _accumulatedActiveMs = 0;
    _lastResumeEpochMs = nowEpoch;
    _secondsSinceLastPersist = 0;
    _consecutiveSpeedRejects = 0;
    _justResumed = false;
    distanceMeters = 0;
    lastAccuracyMeters = null;
    isSearchingGps = true;
    points.clear();
    events.clear();
    _setBanner('Пошук точного GPS-сигналу…', WalkBannerKind.info);

    _activeStopwatch
      ..reset()
      ..start();
    state = WalkState.running;

    await _enqueueDbWrite(_persistActiveMetaNow);
    _startTimersAndStream();
    notifyListeners();
  }

  Future<void> pauseWalk() async {
    if (state != WalkState.running) return;
    _accumulatedActiveMs = activeMs;
    _activeStopwatch
      ..stop()
      ..reset();
    _lastResumeEpochMs = null;
    _consecutiveSpeedRejects = 0;
    _justResumed = true;
    isSearchingGps = false;
    state = WalkState.paused;

    await _stopTimersAndStream();
    await _enqueueDbWrite(_persistActiveMetaNow);
    notifyListeners();
  }

  Future<void> resumeWalk() async {
    if (state != WalkState.paused) return;
    if (!await _ensurePermission()) return;

    _setBanner(null);
    _lastResumeEpochMs = DateTime.now().millisecondsSinceEpoch;
    _secondsSinceLastPersist = 0;
    _consecutiveSpeedRejects = 0;
    _justResumed = true;
    isSearchingGps = points.isEmpty;
    _activeStopwatch
      ..reset()
      ..start();
    state = WalkState.running;

    await _enqueueDbWrite(_persistActiveMetaNow);
    _startTimersAndStream();
    notifyListeners();
  }

  Future<WalkSummary?> finishWalk() async {
    if (state == WalkState.idle || sessionId == null || _isFinishing) return null;
    _isFinishing = true;
    try {
      final finalActiveMs = activeMs;
      final finishingId = sessionId!;
      _activeStopwatch
        ..stop()
        ..reset();
      await _stopTimersAndStream();

      final summary = WalkSummary(
        id: finishingId,
        dogId: walkDogId,
        dogName: dogName,
        locationName: locationName,
        isWalkerOrder: isWalkerOrderSession,
        activeMs: finalActiveMs,
        distanceMeters: distanceMeters,
        pointsCount: points.length,
        waterCount: waterCount,
        toiletCount: toiletCount,
        photoCount: photoCount,
        events: List<WalkEvent>.unmodifiable(events),
        points: List<GpsTrackPoint>.unmodifiable(points),
        finishedAt: DateTime.now(),
      );

      // Спочатку переводимо стан у idle, щоб жоден відкладений запис не відновив active_session
      state = WalkState.idle;
      sessionId = null;
      _accumulatedActiveMs = 0;
      _lastResumeEpochMs = null;
      _justResumed = false;
      isSearchingGps = false;
      _setBanner(null);

      await _enqueueDbWrite(() => _db.completeSessionTransaction(summary));

      if (!history.any((h) => h.id == summary.id)) {
        // У списку історії тримаємо легкий заголовок без масиву всіх точок
        history = [
          WalkSummary(
            id: summary.id,
            dogId: summary.dogId,
            dogName: summary.dogName,
            locationName: summary.locationName,
            isWalkerOrder: summary.isWalkerOrder,
            activeMs: summary.activeMs,
            distanceMeters: summary.distanceMeters,
            pointsCount: summary.pointsCount,
            waterCount: summary.waterCount,
            toiletCount: summary.toiletCount,
            photoCount: summary.photoCount,
            finishedAt: summary.finishedAt,
          ),
          ...history,
        ];

        // Нараховуємо XP і кісточки за реальний вигул (від 50 м або від 1 хв)
        if (summary.distanceMeters >= 50 || summary.activeMs >= 60000) {
          final km = summary.distanceMeters / 1000.0;
          final idx = dogs.indexWhere((d) => d.id == summary.dogId);
          if (idx >= 0) {
            final d = dogs[idx];
            await saveDogProfile(
              d.copyWith(
                xp: d.xp + max(10, (km * 50).round()),
                bonesBalance: d.bonesBalance + max(2, (km * 10).round()),
              ),
            );
          }
        }
      }

      notifyListeners();
      return summary;
    } finally {
      _isFinishing = false;
    }
  }

  /* --- Події вигулу (Вода / Туалет / Фото через камеру) --- */
  Future<void> logQuickEvent(WalkEventType type) async {
    if (state != WalkState.running || sessionId == null) return;
    final currentSessionId = sessionId!;
    final lastPt = points.isNotEmpty ? points.last : null;
    final ev = WalkEvent(
      id: 'ev_${DateTime.now().millisecondsSinceEpoch}',
      type: type,
      timestampMs: DateTime.now().millisecondsSinceEpoch,
      lat: lastPt?.lat,
      lng: lastPt?.lng,
    );
    events.insert(0, ev);
    await _enqueueDbWrite(() => _db.insertEvent(currentSessionId, ev));
    notifyListeners();
  }

  Future<void> captureWalkPhoto({bool fromGallery = false}) async {
    if (state != WalkState.running || sessionId == null) return;
    final currentSessionId = sessionId!;
    try {
      final XFile? file = await _imagePicker.pickImage(
        source: fromGallery ? ImageSource.gallery : ImageSource.camera,
        maxWidth: 1080,
        imageQuality: 80,
      );
      if (file == null || state != WalkState.running || sessionId != currentSessionId) {
        return;
      }
      final lastPt = points.isNotEmpty ? points.last : null;
      final ev = WalkEvent(
        id: 'ev_${DateTime.now().millisecondsSinceEpoch}',
        type: WalkEventType.photo,
        timestampMs: DateTime.now().millisecondsSinceEpoch,
        lat: lastPt?.lat,
        lng: lastPt?.lng,
        photoPath: file.path,
      );
      events.insert(0, ev);
      await _enqueueDbWrite(() => _db.insertEvent(currentSessionId, ev));
      notifyListeners();
    } catch (_) {
      _setBanner(
        'Не вдалося відкрити камеру. Перевірте дозвіл або оберіть фото з галереї.',
        WalkBannerKind.warning,
      );
      notifyListeners();
    }
  }

  Future<void> removeWalkEvent(String eventId) async {
    events.removeWhere((e) => e.id == eventId);
    await _enqueueDbWrite(() => _db.deleteEvent(eventId));
    notifyListeners();
  }

  /* --- Завантаження повного підсумку та експорт JSON --- */
  Future<WalkSummary> loadFullWalkSummary(WalkSummary header) =>
      _db.loadFullSummary(header);

  Future<ExportedJsonResult> exportSummaryToJsonFile(WalkSummary header) async {
    final full = await _db.loadFullSummary(header);
    final prettyJson = const JsonEncoder.withIndent('  ').convert(full.toJson());
    final dir = await getApplicationDocumentsDirectory();
    final file = File(p.join(dir.path, '${full.id}.json'));
    await file.writeAsString(prettyJson);
    return ExportedJsonResult(filePath: file.path, jsonContent: prettyJson);
  }

  /* --- Потік GPS і таймер --- */
  void _startTimersAndStream() {
    _tickTimer?.cancel();
    _tickTimer = Timer.periodic(const Duration(seconds: 1), (_) {
      if (state != WalkState.running) return;
      _secondsSinceLastPersist += 1;
      if (_secondsSinceLastPersist >= TrackingRules.lastSeenPersistIntervalSec) {
        _secondsSinceLastPersist = 0;
        _enqueueDbWrite(_persistActiveMetaNow);
      }
      notifyListeners();
    });

    _positionSub?.cancel();
    _positionSub = Geolocator.getPositionStream(
      locationSettings: _buildLocationSettings(),
    ).listen(
      _onPosition,
      onError: (_) {
        _setBanner(
          'GPS-сигнал втрачено, продовжуємо записувати офлайн.',
          WalkBannerKind.warning,
        );
        notifyListeners();
      },
    );
  }

  Future<void> _stopTimersAndStream() async {
    _tickTimer?.cancel();
    _tickTimer = null;
    await _positionSub?.cancel();
    _positionSub = null;
  }

  void _onPosition(Position pos) {
    if (state != WalkState.running || sessionId == null) return;
    lastAccuracyMeters = pos.accuracy;

    // Зворотний зв'язок при холодному старті GPS
    if (pos.accuracy > TrackingRules.maxAllowedAccuracyMeters) {
      if (points.isEmpty) {
        isSearchingGps = true;
        _setBanner(
          'Пошук точного GPS-сигналу… (похибка ±${pos.accuracy.round()} м)',
          WalkBannerKind.info,
        );
        notifyListeners();
      }
      return;
    }

    final now = DateTime.now().millisecondsSinceEpoch;
    final currentSessionId = sessionId!;
    bool segmentBreak = false;

    if (points.isNotEmpty) {
      final last = points.last;
      if (_justResumed) {
        // Після паузи не додаємо хорду переміщення під час паузи
        segmentBreak = true;
        _justResumed = false;
        _consecutiveSpeedRejects = 0;
      } else {
        final dtSec = max(0.5, (now - last.timestampMs) / 1000.0);
        if (dtSec < TrackingRules.gpsSaveIntervalSec) return;

        final distM = Geolocator.distanceBetween(
          last.lat,
          last.lng,
          pos.latitude,
          pos.longitude,
        );

        if (distM / dtSec > TrackingRules.maxWalkingSpeedMps) {
          _consecutiveSpeedRejects += 1;
          if (_consecutiveSpeedRejects < TrackingRules.maxConsecutiveSpeedRejects) {
            return;
          }
          // Анти-залипання: якщо стартова точка була зміщеною і 4 точки поспіль
          // відсіялися як стрибок — приймаємо нову координату як нову опорну базу без хорди
          segmentBreak = true;
          _consecutiveSpeedRejects = 0;
        } else {
          _consecutiveSpeedRejects = 0;
          if (distM < TrackingRules.minDistanceMeters) return;
          distanceMeters += distM;
        }
      }
    } else {
      _justResumed = false;
      _consecutiveSpeedRejects = 0;
    }

    final newPoint = GpsTrackPoint(
      lat: pos.latitude,
      lng: pos.longitude,
      accuracy: pos.accuracy,
      timestampMs: now,
      segmentBreak: segmentBreak,
    );
    points.add(newPoint);
    isSearchingGps = false;
    _checkSafetyZones(pos.latitude, pos.longitude);

    _secondsSinceLastPersist = 0;
    _enqueueDbWrite(() async {
      await _db.insertPoint(currentSessionId, newPoint);
      await _persistActiveMetaNow();
    });
    notifyListeners();
  }

  void _checkSafetyZones(double lat, double lng) {
    for (final mark in activeSafetyMarks) {
      if (mark.type != SafetyMarkType.danger) continue;
      final dist = Geolocator.distanceBetween(lat, lng, mark.lat, mark.lng);
      if (dist <= 65) {
        _setBanner(
          'Увага: поруч червона зона (${mark.description}).',
          WalkBannerKind.error,
        );
        return;
      }
    }
    if (bannerKind != WalkBannerKind.error) {
      _setBanner(null);
    }
  }

  Future<void> _persistActiveMetaNow() async {
    // Повторна перевірка стану безпосередньо перед записом у БД (захист від гонки)
    if (state == WalkState.idle || sessionId == null) return;
    final nowEpoch = DateTime.now().millisecondsSinceEpoch;
    await _db.upsertActiveSessionMeta(
      sessionId: sessionId!,
      dogId: walkDogId,
      dogName: dogName,
      locationName: locationName,
      isWalkerOrder: isWalkerOrderSession,
      state: state.name,
      accumulatedActiveMs: activeMs,
      lastResumeEpochMs: state == WalkState.running ? nowEpoch : null,
      lastSeenEpochMs: nowEpoch,
      distanceMeters: distanceMeters,
    );
  }

  @override
  void dispose() {
    _tickTimer?.cancel();
    _positionSub?.cancel();
    super.dispose();
  }
}
