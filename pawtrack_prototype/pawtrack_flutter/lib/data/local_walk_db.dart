import 'package:path/path.dart' as p;
import 'package:sqflite/sqflite.dart';

import '../models/app_models.dart';

/// Локальне реляційне сховище маршрутів і подій вигулу на базі SQLite (sqflite).
/// Вирішує проблему O(n) перезапису всього списку точок у SharedPreferences:
/// - кожна нова GPS-точка або подія додається одним INSERT O(1);
/// - список історії завантажує лише легкі заголовки walk_sessions без тисяч точок;
/// - повний трек і події підвантажуються за session_id лише при відкритті підсумку або експорті JSON.
class LocalWalkDatabase {
  LocalWalkDatabase._();
  static final LocalWalkDatabase instance = LocalWalkDatabase._();

  Database? _db;

  Future<Database> get database async {
    if (_db != null) return _db!;
    final dbDir = await getDatabasesPath();
    final path = p.join(dbDir, 'pawtrack_walks_v1.db');
    _db = await openDatabase(
      path,
      version: 1,
      onCreate: (db, _) async {
        await db.execute('''
          CREATE TABLE active_session (
            singleton_id INTEGER PRIMARY KEY CHECK (singleton_id = 1),
            session_id TEXT NOT NULL,
            dog_id TEXT NOT NULL,
            dog_name TEXT NOT NULL,
            location_name TEXT NOT NULL,
            is_walker_order INTEGER NOT NULL DEFAULT 0,
            state TEXT NOT NULL,
            accumulated_active_ms INTEGER NOT NULL,
            last_resume_epoch_ms INTEGER,
            last_seen_epoch_ms INTEGER NOT NULL,
            distance_meters REAL NOT NULL
          )
        ''');

        await db.execute('''
          CREATE TABLE walk_sessions (
            id TEXT PRIMARY KEY,
            dog_id TEXT NOT NULL,
            dog_name TEXT NOT NULL,
            location_name TEXT NOT NULL,
            is_walker_order INTEGER NOT NULL DEFAULT 0,
            active_ms INTEGER NOT NULL,
            distance_meters REAL NOT NULL,
            points_count INTEGER NOT NULL,
            water_count INTEGER NOT NULL,
            toilet_count INTEGER NOT NULL,
            photo_count INTEGER NOT NULL,
            finished_at TEXT NOT NULL
          )
        ''');

        await db.execute('''
          CREATE TABLE walk_points (
            row_id INTEGER PRIMARY KEY AUTOINCREMENT,
            session_id TEXT NOT NULL,
            lat REAL NOT NULL,
            lng REAL NOT NULL,
            accuracy REAL NOT NULL,
            timestamp_ms INTEGER NOT NULL,
            segment_break INTEGER NOT NULL DEFAULT 0
          )
        ''');
        await db.execute(
          'CREATE INDEX idx_walk_points_session ON walk_points(session_id, row_id)',
        );

        await db.execute('''
          CREATE TABLE walk_events (
            id TEXT PRIMARY KEY,
            session_id TEXT NOT NULL,
            type TEXT NOT NULL,
            timestamp_ms INTEGER NOT NULL,
            lat REAL,
            lng REAL,
            photo_path TEXT
          )
        ''');
        await db.execute(
          'CREATE INDEX idx_walk_events_session ON walk_events(session_id, timestamp_ms)',
        );
      },
    );
    return _db!;
  }

  /// Оновлює лише 1 рядок метаданих активної сесії (без серіалізації списку точок).
  Future<void> upsertActiveSessionMeta({
    required String sessionId,
    required String dogId,
    required String dogName,
    required String locationName,
    required bool isWalkerOrder,
    required String state,
    required int accumulatedActiveMs,
    required int? lastResumeEpochMs,
    required int lastSeenEpochMs,
    required double distanceMeters,
  }) async {
    final db = await database;
    await db.insert(
      'active_session',
      {
        'singleton_id': 1,
        'session_id': sessionId,
        'dog_id': dogId,
        'dog_name': dogName,
        'location_name': locationName,
        'is_walker_order': isWalkerOrder ? 1 : 0,
        'state': state,
        'accumulated_active_ms': accumulatedActiveMs,
        'last_resume_epoch_ms': lastResumeEpochMs,
        'last_seen_epoch_ms': lastSeenEpochMs,
        'distance_meters': distanceMeters,
      },
      conflictAlgorithm: ConflictAlgorithm.replace,
    );
  }

  Future<Map<String, dynamic>?> getActiveSessionMeta() async {
    final db = await database;
    final rows = await db.query(
      'active_session',
      where: 'singleton_id = 1',
      limit: 1,
    );
    return rows.isEmpty ? null : rows.first;
  }

  Future<void> clearActiveSessionMeta() async {
    final db = await database;
    await db.delete('active_session');
  }

  /// O(1) запис однієї нової GPS-точки.
  Future<void> insertPoint(String sessionId, GpsTrackPoint point) async {
    final db = await database;
    await db.insert('walk_points', {
      'session_id': sessionId,
      'lat': point.lat,
      'lng': point.lng,
      'accuracy': point.accuracy,
      'timestamp_ms': point.timestampMs,
      'segment_break': point.segmentBreak ? 1 : 0,
    });
  }

  Future<List<GpsTrackPoint>> getPointsForSession(String sessionId) async {
    final db = await database;
    final rows = await db.query(
      'walk_points',
      where: 'session_id = ?',
      whereArgs: [sessionId],
      orderBy: 'row_id ASC',
    );
    return rows
        .map(
          (r) => GpsTrackPoint(
            lat: (r['lat'] as num).toDouble(),
            lng: (r['lng'] as num).toDouble(),
            accuracy: (r['accuracy'] as num).toDouble(),
            timestampMs: (r['timestamp_ms'] as num).toInt(),
            segmentBreak: ((r['segment_break'] as num?)?.toInt() ?? 0) == 1,
          ),
        )
        .toList();
  }

  /// O(1) запис однієї нової події (Вода / Туалет / Фото з координатами й часом).
  Future<void> insertEvent(String sessionId, WalkEvent event) async {
    final db = await database;
    await db.insert(
      'walk_events',
      {
        'id': event.id,
        'session_id': sessionId,
        'type': event.type.name,
        'timestamp_ms': event.timestampMs,
        'lat': event.lat,
        'lng': event.lng,
        'photo_path': event.photoPath,
      },
      conflictAlgorithm: ConflictAlgorithm.replace,
    );
  }

  Future<void> deleteEvent(String eventId) async {
    final db = await database;
    await db.delete('walk_events', where: 'id = ?', whereArgs: [eventId]);
  }

  Future<List<WalkEvent>> getEventsForSession(String sessionId) async {
    final db = await database;
    final rows = await db.query(
      'walk_events',
      where: 'session_id = ?',
      whereArgs: [sessionId],
      orderBy: 'timestamp_ms DESC',
    );
    return rows
        .map(
          (r) => WalkEvent(
            id: r['id'] as String,
            type: WalkEventType.values.firstWhere(
              (e) => e.name == r['type'],
              orElse: () => WalkEventType.water,
            ),
            timestampMs: (r['timestamp_ms'] as num).toInt(),
            lat: (r['lat'] as num?)?.toDouble(),
            lng: (r['lng'] as num?)?.toDouble(),
            photoPath: r['photo_path'] as String?,
          ),
        )
        .toList();
  }

  /// Атомарно завершує сесію в одній SQLite-транзакції: записує заголовок у walk_sessions
  /// та очищає active_session (унеможливлює «примарну» сесію при перезапуску).
  Future<void> completeSessionTransaction(WalkSummary summary) async {
    final db = await database;
    await db.transaction((txn) async {
      await txn.insert(
        'walk_sessions',
        {
          'id': summary.id,
          'dog_id': summary.dogId,
          'dog_name': summary.dogName,
          'location_name': summary.locationName,
          'is_walker_order': summary.isWalkerOrder ? 1 : 0,
          'active_ms': summary.activeMs,
          'distance_meters': summary.distanceMeters,
          'points_count': summary.pointsCount,
          'water_count': summary.waterCount,
          'toilet_count': summary.toiletCount,
          'photo_count': summary.photoCount,
          'finished_at': summary.finishedAt.toIso8601String(),
        },
        conflictAlgorithm: ConflictAlgorithm.ignore,
      );
      await txn.delete('active_session');
    });
  }

  /// Швидке завантаження заголовків історії без вичитування всіх GPS-точок у пам'ять.
  Future<List<WalkSummary>> loadHistoryHeaders() async {
    final db = await database;
    final rows = await db.query(
      'walk_sessions',
      orderBy: 'finished_at DESC',
    );
    return rows
        .map(
          (r) => WalkSummary(
            id: r['id'] as String,
            dogId: (r['dog_id'] as String?) ?? 'rex',
            dogName: r['dog_name'] as String,
            locationName: r['location_name'] as String,
            isWalkerOrder: ((r['is_walker_order'] as num?)?.toInt() ?? 0) == 1,
            activeMs: (r['active_ms'] as num).toInt(),
            distanceMeters: (r['distance_meters'] as num).toDouble(),
            pointsCount: (r['points_count'] as num).toInt(),
            waterCount: (r['water_count'] as num).toInt(),
            toiletCount: (r['toilet_count'] as num).toInt(),
            photoCount: (r['photo_count'] as num).toInt(),
            finishedAt: DateTime.parse(r['finished_at'] as String),
          ),
        )
        .toList();
  }

  /// Підвантажує повний список точок і подій для обраного вигулу (на екран підсумку або в JSON).
  Future<WalkSummary> loadFullSummary(WalkSummary header) async {
    if (header.points.isNotEmpty) return header;
    final pts = await getPointsForSession(header.id);
    final evs = await getEventsForSession(header.id);
    return header.copyWith(points: pts, events: evs);
  }
}
