import '../config/tracking_rules.dart';

/// Імутабельні доменні моделі застосунку «PawTrack».
/// Підтримують серіалізацію (toJson/fromJson) та copyWith для SQLite,
/// JSON-експорту та подальшої синхронізації із серверним API.

enum UserRole { owner, walker }

class AppUser {
  final String id;
  final String name;
  final String email;
  final UserRole role;

  const AppUser({
    required this.id,
    required this.name,
    required this.email,
    this.role = UserRole.owner,
  });

  AppUser copyWith({
    String? id,
    String? name,
    String? email,
    UserRole? role,
  }) {
    return AppUser(
      id: id ?? this.id,
      name: name ?? this.name,
      email: email ?? this.email,
      role: role ?? this.role,
    );
  }

  Map<String, dynamic> toJson() => {
        'id': id,
        'name': name,
        'email': email,
        'role': role.name,
      };

  factory AppUser.fromJson(Map<String, dynamic> json) => AppUser(
        id: json['id'] as String,
        name: json['name'] as String,
        email: (json['email'] as String?) ?? '',
        role: UserRole.values.firstWhere(
          (r) => r.name == json['role'],
          orElse: () => UserRole.owner,
        ),
      );
}

class DogProfile {
  final String id;
  final String name;
  final String breed;
  final int ageYears;
  final double weightKg;
  final String medicalNote;
  final int xp;
  final int bonesBalance;

  const DogProfile({
    required this.id,
    required this.name,
    required this.breed,
    required this.ageYears,
    required this.weightKg,
    this.medicalNote = '',
    this.xp = 0,
    this.bonesBalance = 0,
  });

  DogProfile copyWith({
    String? id,
    String? name,
    String? breed,
    int? ageYears,
    double? weightKg,
    String? medicalNote,
    int? xp,
    int? bonesBalance,
  }) {
    return DogProfile(
      id: id ?? this.id,
      name: name ?? this.name,
      breed: breed ?? this.breed,
      ageYears: ageYears ?? this.ageYears,
      weightKg: weightKg ?? this.weightKg,
      medicalNote: medicalNote ?? this.medicalNote,
      xp: xp ?? this.xp,
      bonesBalance: bonesBalance ?? this.bonesBalance,
    );
  }

  Map<String, dynamic> toJson() => {
        'id': id,
        'name': name,
        'breed': breed,
        'ageYears': ageYears,
        'weightKg': weightKg,
        'medicalNote': medicalNote,
        'xp': xp,
        'bonesBalance': bonesBalance,
      };

  factory DogProfile.fromJson(Map<String, dynamic> json) => DogProfile(
        id: json['id'] as String,
        name: json['name'] as String,
        breed: json['breed'] as String,
        ageYears: (json['ageYears'] as num).toInt(),
        weightKg: (json['weightKg'] as num).toDouble(),
        medicalNote: (json['medicalNote'] as String?) ?? '',
        xp: (json['xp'] as num?)?.toInt() ?? 0,
        bonesBalance: (json['bonesBalance'] as num?)?.toInt() ?? 0,
      );
}

class WalkPlan {
  final String id;
  final String dogId;
  final String dogName;
  final String locationName;
  final DateTime scheduledAt;
  final int durationMinutes;
  final bool isWalkerOrder;
  final String note;

  const WalkPlan({
    required this.id,
    required this.dogId,
    required this.dogName,
    required this.locationName,
    required this.scheduledAt,
    required this.durationMinutes,
    this.isWalkerOrder = false,
    this.note = '',
  });

  WalkPlan copyWith({
    String? dogId,
    String? dogName,
    String? locationName,
    DateTime? scheduledAt,
    int? durationMinutes,
    bool? isWalkerOrder,
    String? note,
  }) {
    return WalkPlan(
      id: id,
      dogId: dogId ?? this.dogId,
      dogName: dogName ?? this.dogName,
      locationName: locationName ?? this.locationName,
      scheduledAt: scheduledAt ?? this.scheduledAt,
      durationMinutes: durationMinutes ?? this.durationMinutes,
      isWalkerOrder: isWalkerOrder ?? this.isWalkerOrder,
      note: note ?? this.note,
    );
  }

  Map<String, dynamic> toJson() => {
        'id': id,
        'dogId': dogId,
        'dogName': dogName,
        'locationName': locationName,
        'scheduledAt': scheduledAt.toIso8601String(),
        'durationMinutes': durationMinutes,
        'isWalkerOrder': isWalkerOrder,
        'note': note,
      };

  factory WalkPlan.fromJson(Map<String, dynamic> json) => WalkPlan(
        id: json['id'] as String,
        dogId: json['dogId'] as String,
        dogName: json['dogName'] as String,
        locationName: json['locationName'] as String,
        scheduledAt: DateTime.parse(json['scheduledAt'] as String),
        durationMinutes: (json['durationMinutes'] as num).toInt(),
        isWalkerOrder: (json['isWalkerOrder'] as bool?) ?? false,
        note: (json['note'] as String?) ?? '',
      );
}

enum SafetyMarkType { danger, convenient, favorite }

class SafetyZoneMark {
  final String id;
  final SafetyMarkType type;
  final String locationName;
  final String description;
  final double lat;
  final double lng;
  final int confirmations;
  final DateTime updatedAt;
  final DateTime expiresAt;

  SafetyZoneMark({
    required this.id,
    required this.type,
    required this.locationName,
    required this.description,
    required this.lat,
    required this.lng,
    this.confirmations = 1,
    required this.updatedAt,
    DateTime? expiresAt,
  }) : expiresAt = expiresAt ??
            updatedAt.add(const Duration(days: TrackingRules.safetyMarkTtlDays));

  bool isExpired([DateTime? referenceTime]) =>
      (referenceTime ?? DateTime.now()).isAfter(expiresAt);

  SafetyZoneMark confirm([DateTime? now]) {
    final ts = now ?? DateTime.now();
    return copyWith(
      confirmations: confirmations + 1,
      updatedAt: ts,
      expiresAt: ts.add(const Duration(days: TrackingRules.safetyMarkTtlDays)),
    );
  }

  SafetyZoneMark copyWith({
    int? confirmations,
    DateTime? updatedAt,
    DateTime? expiresAt,
  }) {
    final nextUpdated = updatedAt ?? this.updatedAt;
    return SafetyZoneMark(
      id: id,
      type: type,
      locationName: locationName,
      description: description,
      lat: lat,
      lng: lng,
      confirmations: confirmations ?? this.confirmations,
      updatedAt: nextUpdated,
      expiresAt: expiresAt ?? this.expiresAt,
    );
  }

  Map<String, dynamic> toJson() => {
        'id': id,
        'type': type.name,
        'locationName': locationName,
        'description': description,
        'lat': lat,
        'lng': lng,
        'confirmations': confirmations,
        'updatedAt': updatedAt.toIso8601String(),
        'expiresAt': expiresAt.toIso8601String(),
      };

  factory SafetyZoneMark.fromJson(Map<String, dynamic> json) {
    final updated = DateTime.parse(json['updatedAt'] as String);
    final rawExpires = json['expiresAt'] as String?;
    return SafetyZoneMark(
      id: json['id'] as String,
      type: SafetyMarkType.values.firstWhere(
        (e) => e.name == json['type'],
        orElse: () => SafetyMarkType.convenient,
      ),
      locationName: json['locationName'] as String,
      description: json['description'] as String,
      lat: (json['lat'] as num).toDouble(),
      lng: (json['lng'] as num).toDouble(),
      confirmations: (json['confirmations'] as num?)?.toInt() ?? 1,
      updatedAt: updated,
      expiresAt: rawExpires != null
          ? DateTime.parse(rawExpires)
          : updated.add(const Duration(days: TrackingRules.safetyMarkTtlDays)),
    );
  }
}

class BreedClubChallenge {
  final String id;
  final String clubName;
  final double goalKm;
  final double currentKm;
  final int membersCount;

  const BreedClubChallenge({
    required this.id,
    required this.clubName,
    required this.goalKm,
    required this.currentKm,
    required this.membersCount,
  });

  BreedClubChallenge copyWith({
    double? currentKm,
    int? membersCount,
  }) {
    return BreedClubChallenge(
      id: id,
      clubName: clubName,
      goalKm: goalKm,
      currentKm: currentKm ?? this.currentKm,
      membersCount: membersCount ?? this.membersCount,
    );
  }

  Map<String, dynamic> toJson() => {
        'id': id,
        'clubName': clubName,
        'goalKm': goalKm,
        'currentKm': currentKm,
        'membersCount': membersCount,
      };

  factory BreedClubChallenge.fromJson(Map<String, dynamic> json) => BreedClubChallenge(
        id: json['id'] as String,
        clubName: json['clubName'] as String,
        goalKm: (json['goalKm'] as num).toDouble(),
        currentKm: (json['currentKm'] as num).toDouble(),
        membersCount: (json['membersCount'] as num).toInt(),
      );
}

class WalkReview {
  final String id;
  final String sessionId;
  final String targetId;
  final UserRole reviewerRole;
  final String authorName;
  final int stars;
  final String comment;
  final DateTime createdAt;

  const WalkReview({
    required this.id,
    required this.sessionId,
    required this.targetId,
    required this.reviewerRole,
    required this.authorName,
    required this.stars,
    required this.comment,
    required this.createdAt,
  });

  /// Бізнес-правило: відгук можна залишити лише після завершеного замовлення.
  static bool canReviewSession(WalkSummary? completedSession) =>
      completedSession != null && completedSession.isWalkerOrder;

  WalkReview copyWith({
    int? stars,
    String? comment,
  }) {
    return WalkReview(
      id: id,
      sessionId: sessionId,
      targetId: targetId,
      reviewerRole: reviewerRole,
      authorName: authorName,
      stars: stars ?? this.stars,
      comment: comment ?? this.comment,
      createdAt: createdAt,
    );
  }

  Map<String, dynamic> toJson() => {
        'id': id,
        'sessionId': sessionId,
        'targetId': targetId,
        'reviewerRole': reviewerRole.name,
        'authorName': authorName,
        'stars': stars,
        'comment': comment,
        'createdAt': createdAt.toIso8601String(),
      };

  factory WalkReview.fromJson(Map<String, dynamic> json) => WalkReview(
        id: json['id'] as String,
        sessionId: json['sessionId'] as String,
        targetId: json['targetId'] as String,
        reviewerRole: UserRole.values.firstWhere(
          (r) => r.name == json['reviewerRole'],
          orElse: () => UserRole.owner,
        ),
        authorName: json['authorName'] as String,
        stars: (json['stars'] as num).toInt(),
        comment: json['comment'] as String,
        createdAt: DateTime.parse(json['createdAt'] as String),
      );
}

enum WalkEventType { water, toilet, photo }

class WalkEvent {
  final String id;
  final WalkEventType type;
  final int timestampMs;
  final double? lat;
  final double? lng;
  final String? photoPath;

  const WalkEvent({
    required this.id,
    required this.type,
    required this.timestampMs,
    this.lat,
    this.lng,
    this.photoPath,
  });

  Map<String, dynamic> toJson() => {
        'id': id,
        'type': type.name,
        'timestampMs': timestampMs,
        if (lat != null) 'lat': lat,
        if (lng != null) 'lng': lng,
        if (photoPath != null) 'photoPath': photoPath,
      };

  factory WalkEvent.fromJson(Map<String, dynamic> json) => WalkEvent(
        id: json['id'] as String,
        type: WalkEventType.values.firstWhere(
          (e) => e.name == json['type'],
          orElse: () => WalkEventType.water,
        ),
        timestampMs: (json['timestampMs'] as num).toInt(),
        lat: (json['lat'] as num?)?.toDouble(),
        lng: (json['lng'] as num?)?.toDouble(),
        photoPath: json['photoPath'] as String?,
      );
}

class GpsTrackPoint {
  final double lat;
  final double lng;
  final double accuracy;
  final int timestampMs;
  final bool segmentBreak;

  const GpsTrackPoint({
    required this.lat,
    required this.lng,
    required this.accuracy,
    required this.timestampMs,
    this.segmentBreak = false,
  });

  Map<String, dynamic> toJson() => {
        'lat': lat,
        'lng': lng,
        'accuracy': accuracy,
        'timestampMs': timestampMs,
        'segmentBreak': segmentBreak,
      };

  factory GpsTrackPoint.fromJson(Map<String, dynamic> json) => GpsTrackPoint(
        lat: (json['lat'] as num).toDouble(),
        lng: (json['lng'] as num).toDouble(),
        accuracy: (json['accuracy'] as num).toDouble(),
        timestampMs: (json['timestampMs'] as num).toInt(),
        segmentBreak: (json['segmentBreak'] as bool?) ?? false,
      );
}

class WalkSummary {
  final String id;
  final String dogId;
  final String dogName;
  final String locationName;
  final bool isWalkerOrder;
  final int activeMs;
  final double distanceMeters;
  final int pointsCount;
  final int waterCount;
  final int toiletCount;
  final int photoCount;
  final List<WalkEvent> events;
  final List<GpsTrackPoint> points;
  final DateTime finishedAt;

  const WalkSummary({
    required this.id,
    this.dogId = 'rex',
    required this.dogName,
    required this.locationName,
    this.isWalkerOrder = false,
    required this.activeMs,
    required this.distanceMeters,
    int? pointsCount,
    int? waterCount,
    int? toiletCount,
    int? photoCount,
    this.events = const [],
    this.points = const [],
    required this.finishedAt,
  })  : pointsCount = pointsCount ?? points.length,
        waterCount = waterCount ?? 0,
        toiletCount = toiletCount ?? 0,
        photoCount = photoCount ?? 0;

  WalkSummary copyWith({
    List<GpsTrackPoint>? points,
    List<WalkEvent>? events,
  }) {
    final nextPoints = points ?? this.points;
    final nextEvents = events ?? this.events;
    return WalkSummary(
      id: id,
      dogId: dogId,
      dogName: dogName,
      locationName: locationName,
      isWalkerOrder: isWalkerOrder,
      activeMs: activeMs,
      distanceMeters: distanceMeters,
      pointsCount: nextPoints.isNotEmpty ? nextPoints.length : pointsCount,
      waterCount: nextEvents.isNotEmpty
          ? nextEvents.where((e) => e.type == WalkEventType.water).length
          : waterCount,
      toiletCount: nextEvents.isNotEmpty
          ? nextEvents.where((e) => e.type == WalkEventType.toilet).length
          : toiletCount,
      photoCount: nextEvents.isNotEmpty
          ? nextEvents.where((e) => e.type == WalkEventType.photo).length
          : photoCount,
      events: nextEvents,
      points: nextPoints,
      finishedAt: finishedAt,
    );
  }

  Map<String, dynamic> toJson() => {
        'id': id,
        'dogId': dogId,
        'dogName': dogName,
        'locationName': locationName,
        'isWalkerOrder': isWalkerOrder,
        'activeMs': activeMs,
        'distanceMeters': distanceMeters,
        'pointsCount': points.isNotEmpty ? points.length : pointsCount,
        'waterCount': waterCount,
        'toiletCount': toiletCount,
        'photoCount': photoCount,
        'events': events.map((e) => e.toJson()).toList(),
        'points': points.map((p) => p.toJson()).toList(),
        'finishedAt': finishedAt.toIso8601String(),
      };

  factory WalkSummary.fromJson(Map<String, dynamic> json) {
    final pts = ((json['points'] as List<dynamic>?) ?? [])
        .map((e) => GpsTrackPoint.fromJson(e as Map<String, dynamic>))
        .toList();
    final evs = ((json['events'] as List<dynamic>?) ?? [])
        .map((e) => WalkEvent.fromJson(e as Map<String, dynamic>))
        .toList();
    return WalkSummary(
      id: json['id'] as String,
      dogId: (json['dogId'] as String?) ?? 'rex',
      dogName: json['dogName'] as String,
      locationName: json['locationName'] as String,
      isWalkerOrder: (json['isWalkerOrder'] as bool?) ?? false,
      activeMs: (json['activeMs'] as num).toInt(),
      distanceMeters: (json['distanceMeters'] as num).toDouble(),
      pointsCount: (json['pointsCount'] as num?)?.toInt() ?? pts.length,
      waterCount: (json['waterCount'] as num?)?.toInt() ??
          evs.where((e) => e.type == WalkEventType.water).length,
      toiletCount: (json['toiletCount'] as num?)?.toInt() ??
          evs.where((e) => e.type == WalkEventType.toilet).length,
      photoCount: (json['photoCount'] as num?)?.toInt() ??
          evs.where((e) => e.type == WalkEventType.photo).length,
      events: evs,
      points: pts,
      finishedAt: DateTime.parse(json['finishedAt'] as String),
    );
  }
}
