import 'dart:io';

import 'package:flutter/foundation.dart';
import 'package:flutter/gestures.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:google_maps_flutter/google_maps_flutter.dart';

import '../../core/theme/app_theme.dart';
import '../../models/app_models.dart';
import 'walk_controller.dart';
import 'walk_summary_screen.dart';

/// Екран активного вигулу:
/// - жива GoogleMap із маршрутом і маркерами подій під час прогулянки;
/// - індикатор пошуку та точності GPS;
/// - розмежування інфо-плашки (янтарний тон) та помилки (червоний тон);
/// - фотозйомка через image_picker (камера або галерея);
/// - кнопка «Стоп» із видимим індикатором заповнення за 1,5 с + діалог підтвердження для доступності.
class ActiveWalkScreen extends StatefulWidget {
  final WalkController controller;

  const ActiveWalkScreen({super.key, required this.controller});

  @override
  State<ActiveWalkScreen> createState() => _ActiveWalkScreenState();
}

class _ActiveWalkScreenState extends State<ActiveWalkScreen>
    with SingleTickerProviderStateMixin {
  GoogleMapController? _mapController;
  late final AnimationController _holdAnim;
  int _lastPointCount = 0;

  @override
  void initState() {
    super.initState();
    _holdAnim = AnimationController(
      vsync: this,
      duration: const Duration(milliseconds: 1500),
    )..addStatusListener((status) {
        if (status == AnimationStatus.completed) {
          _completeFinish();
        }
      });
    widget.controller.addListener(_onControllerChanged);
  }

  void _onControllerChanged() {
    final pts = widget.controller.points;
    if (pts.length != _lastPointCount) {
      _lastPointCount = pts.length;
      if (pts.isNotEmpty && mounted && _mapController != null) {
        final last = pts.last;
        _mapController!.animateCamera(
          CameraUpdate.newLatLng(LatLng(last.lat, last.lng)),
        );
      }
    }
  }

  @override
  void dispose() {
    widget.controller.removeListener(_onControllerChanged);
    _holdAnim.dispose();
    _mapController?.dispose();
    _mapController = null;
    super.dispose();
  }

  String _formatDuration(int ms) {
    final totalSec = ms < 0 ? 0 : ms ~/ 1000;
    final m = (totalSec ~/ 60).toString().padLeft(2, '0');
    final s = (totalSec % 60).toString().padLeft(2, '0');
    return '$m:$s';
  }

  String _formatTime(int tsMs) {
    final dt = DateTime.fromMillisecondsSinceEpoch(tsMs);
    final h = dt.hour.toString().padLeft(2, '0');
    final m = dt.minute.toString().padLeft(2, '0');
    return '$h:$m';
  }

  Future<void> _completeFinish() async {
    _holdAnim.reset();
    HapticFeedback.mediumImpact();
    final summary = await widget.controller.finishWalk();
    if (summary != null && mounted) {
      Navigator.of(context).push(
        MaterialPageRoute<void>(
          builder: (_) => WalkSummaryScreen(
            summary: summary,
            controller: widget.controller,
          ),
        ),
      );
    }
  }

  Future<void> _confirmFinishDialog() async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        backgroundColor: AppColors.surface,
        title: const Text('Завершити вигул?'),
        content: const Text(
          'Маршрут, дистанцію та події буде збережено в історію.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(ctx).pop(false),
            child: const Text('Скасувати'),
          ),
          ElevatedButton(
            style: ElevatedButton.styleFrom(
              backgroundColor: AppColors.danger,
              minimumSize: const Size(120, 44),
            ),
            onPressed: () => Navigator.of(ctx).pop(true),
            child: const Text('Завершити'),
          ),
        ],
      ),
    );
    if (confirmed == true) {
      await _completeFinish();
    }
  }

  Future<void> _showPhotoSourceSheet() async {
    await showModalBottomSheet<void>(
      context: context,
      backgroundColor: AppColors.surface,
      builder: (ctx) => SafeArea(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            ListTile(
              leading: const Icon(Icons.camera_alt_outlined),
              title: const Text('Зробити фото камерою'),
              onTap: () {
                Navigator.of(ctx).pop();
                widget.controller.captureWalkPhoto(fromGallery: false);
              },
            ),
            ListTile(
              leading: const Icon(Icons.photo_library_outlined),
              title: const Text('Обрати з галереї'),
              onTap: () {
                Navigator.of(ctx).pop();
                widget.controller.captureWalkPhoto(fromGallery: true);
              },
            ),
          ],
        ),
      ),
    );
  }

  Set<Polyline> _buildLivePolylines(List<GpsTrackPoint> pts) {
    final polylines = <Polyline>{};
    var seg = <LatLng>[];
    var idx = 0;
    for (final pt in pts) {
      if (pt.segmentBreak && seg.isNotEmpty) {
        if (seg.length >= 2) {
          polylines.add(
            Polyline(
              polylineId: PolylineId('live_${idx++}'),
              points: seg,
              color: AppColors.primary,
              width: 5,
            ),
          );
        }
        seg = <LatLng>[];
      }
      seg.add(LatLng(pt.lat, pt.lng));
    }
    if (seg.length >= 2) {
      polylines.add(
        Polyline(
          polylineId: PolylineId('live_$idx'),
          points: seg,
          color: AppColors.primary,
          width: 5,
        ),
      );
    }
    return polylines;
  }

  Set<Marker> _buildLiveMarkers(WalkController c) {
    final markers = <Marker>{};
    if (c.points.isNotEmpty) {
      markers.add(
        Marker(
          markerId: const MarkerId('live_start'),
          position: LatLng(c.points.first.lat, c.points.first.lng),
          icon: BitmapDescriptor.defaultMarkerWithHue(BitmapDescriptor.hueGreen),
          infoWindow: const InfoWindow(title: 'Старт'),
        ),
      );
      final last = c.points.last;
      markers.add(
        Marker(
          markerId: const MarkerId('live_current'),
          position: LatLng(last.lat, last.lng),
          icon: BitmapDescriptor.defaultMarkerWithHue(BitmapDescriptor.hueAzure),
          infoWindow: const InfoWindow(title: 'Поточна позиція'),
        ),
      );
    }
    for (final ev in c.events) {
      if (ev.lat == null || ev.lng == null) continue;
      markers.add(
        Marker(
          markerId: MarkerId('ev_${ev.id}'),
          position: LatLng(ev.lat!, ev.lng!),
          icon: BitmapDescriptor.defaultMarkerWithHue(BitmapDescriptor.hueOrange),
        ),
      );
    }
    return markers;
  }

  Widget _buildBanner(String message, WalkBannerKind kind) {
    final isError = kind == WalkBannerKind.error;
    final bg = isError ? AppColors.danger.withValues(alpha: 0.1) : AppColors.amberSoft;
    final border = isError
        ? AppColors.danger.withValues(alpha: 0.35)
        : AppColors.amber.withValues(alpha: 0.55);
    final fg = isError ? AppColors.danger : AppColors.amberInk;

    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
      decoration: BoxDecoration(
        color: bg,
        borderRadius: BorderRadius.circular(AppTheme.radiusCard),
        border: Border.all(color: border),
      ),
      child: Row(
        children: [
          Icon(
            isError ? Icons.warning_amber_rounded : Icons.info_outline_rounded,
            size: 18,
            color: fg,
          ),
          const SizedBox(width: 8),
          Expanded(
            child: Text(
              message,
              style: TextStyle(color: fg, fontWeight: FontWeight.w500, fontSize: 13.5),
            ),
          ),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final c = widget.controller;
    final isIdle = c.state == WalkState.idle;
    final isRunning = c.state == WalkState.running;

    final initialCenter = c.points.isNotEmpty
        ? LatLng(c.points.last.lat, c.points.last.lng)
        : const LatLng(46.4694, 30.7393);

    final gpsStatusLine = c.isSearchingGps
        ? 'Пошук GPS-сигналу…'
        : (c.lastAccuracyMeters != null
            ? 'Точність GPS: ±${c.lastAccuracyMeters!.round()} м'
            : 'Очікування старту GPS');

    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        if (c.statusMessage != null) ...[
          _buildBanner(c.statusMessage!, c.bannerKind),
          const SizedBox(height: 12),
        ],

        // 1. Жива карта під час прогулянки
        ClipRRect(
          borderRadius: BorderRadius.circular(AppTheme.radiusCard),
          child: SizedBox(
            height: 210,
            child: GoogleMap(
              initialCameraPosition: CameraPosition(target: initialCenter, zoom: 16),
              polylines: _buildLivePolylines(c.points),
              markers: _buildLiveMarkers(c),
              myLocationEnabled: !isIdle,
              myLocationButtonEnabled: false,
              zoomControlsEnabled: false,
              gestureRecognizers: <Factory<OneSequenceGestureRecognizer>>{
                Factory<OneSequenceGestureRecognizer>(() => EagerGestureRecognizer()),
              },
              onMapCreated: (ctrl) => _mapController = ctrl,
            ),
          ),
        ),
        const SizedBox(height: 14),

        // 2. Таймер із монотонним Stopwatch і табличними цифрами
        Text(
          _formatDuration(c.activeMs),
          textAlign: TextAlign.center,
          style: const TextStyle(
            fontSize: 52,
            fontWeight: FontWeight.w700,
            color: AppColors.ink,
            fontFeatures: [FontFeature.tabularFigures()],
          ),
        ),
        const SizedBox(height: 4),
        Text(
          '${(c.distanceMeters / 1000).toStringAsFixed(3)} км · ${c.points.length} GPS-точок',
          textAlign: TextAlign.center,
          style: const TextStyle(
            fontSize: 16,
            color: AppColors.ink,
            fontWeight: FontWeight.w600,
            fontFeatures: [FontFeature.tabularFigures()],
          ),
        ),
        const SizedBox(height: 2),
        Text(
          '${isIdle ? c.activeDog.name : c.dogName} · ${c.locationName} · $gpsStatusLine',
          textAlign: TextAlign.center,
          style: const TextStyle(fontSize: 13, color: AppColors.muted),
        ),
        const SizedBox(height: 16),

        // 3. Кнопки подій (Вода / Туалет / Фото з камери)
        Row(
          children: [
            Expanded(
              child: OutlinedButton(
                onPressed: isRunning ? () => c.logQuickEvent(WalkEventType.water) : null,
                child: Text('Вода (${c.waterCount})'),
              ),
            ),
            const SizedBox(width: 8),
            Expanded(
              child: OutlinedButton(
                onPressed: isRunning ? () => c.logQuickEvent(WalkEventType.toilet) : null,
                child: Text('Туалет (${c.toiletCount})'),
              ),
            ),
            const SizedBox(width: 8),
            Expanded(
              child: OutlinedButton(
                onPressed: isRunning ? _showPhotoSourceSheet : null,
                child: Text('Фото (${c.photoCount})'),
              ),
            ),
          ],
        ),

        // Стрічка останніх подій із часом і мініатюрою фото
        if (c.events.isNotEmpty) ...[
          const SizedBox(height: 12),
          Card(
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
              child: Column(
                children: c.events.take(4).map((ev) {
                  final label = switch (ev.type) {
                    WalkEventType.water => 'Вода',
                    WalkEventType.toilet => 'Туалет',
                    WalkEventType.photo => 'Фотозвіт',
                  };
                  return Padding(
                    padding: const EdgeInsets.symmetric(vertical: 4),
                    child: Row(
                      children: [
                        Text(
                          _formatTime(ev.timestampMs),
                          style: const TextStyle(color: AppColors.muted, fontSize: 13),
                        ),
                        const SizedBox(width: 10),
                        if (ev.photoPath != null && File(ev.photoPath!).existsSync()) ...[
                          ClipRRect(
                            borderRadius: BorderRadius.circular(6),
                            child: Image.file(
                              File(ev.photoPath!),
                              width: 30,
                              height: 30,
                              fit: BoxFit.cover,
                            ),
                          ),
                          const SizedBox(width: 8),
                        ],
                        Expanded(
                          child: Text(
                            label,
                            style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 14),
                          ),
                        ),
                        IconButton(
                          visualDensity: VisualDensity.compact,
                          icon: const Icon(Icons.close, size: 18, color: AppColors.muted),
                          tooltip: 'Видалити подію',
                          onPressed: () => c.removeWalkEvent(ev.id),
                        ),
                      ],
                    ),
                  );
                }).toList(),
              ),
            ),
          ),
        ],
        const SizedBox(height: 18),

        // 4. Керування сесією: Старт / Пауза / Стоп із прогрес-індикатором 1,5 с
        if (isIdle)
          ElevatedButton.icon(
            onPressed: () => c.startWalk(usePlan: false),
            icon: const Icon(Icons.play_arrow_rounded),
            label: const Text('Почати вигул'),
          )
        else ...[
          Row(
            children: [
              Expanded(
                child: ElevatedButton.icon(
                  style: ElevatedButton.styleFrom(
                    backgroundColor: isRunning ? AppColors.amber : AppColors.moss,
                    foregroundColor: isRunning ? AppColors.ink : Colors.white,
                  ),
                  onPressed: () {
                    HapticFeedback.lightImpact();
                    if (isRunning) {
                      c.pauseWalk();
                    } else {
                      c.resumeWalk();
                    }
                  },
                  icon: Icon(isRunning ? Icons.pause_rounded : Icons.play_arrow_rounded),
                  label: Text(isRunning ? 'Пауза' : 'Далі'),
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: GestureDetector(
                  onTapDown: (_) => _holdAnim.forward(from: 0),
                  onTapUp: (_) {
                    if (_holdAnim.isAnimating) _holdAnim.reset();
                  },
                  onTapCancel: () {
                    if (_holdAnim.isAnimating) _holdAnim.reset();
                  },
                  child: ClipRRect(
                    borderRadius: BorderRadius.circular(AppTheme.radiusPill),
                    child: SizedBox(
                      height: 56,
                      child: AnimatedBuilder(
                        animation: _holdAnim,
                        builder: (context, _) {
                          return Stack(
                            fit: StackFit.expand,
                            children: [
                              const ColoredBox(color: AppColors.danger),
                              FractionallySizedBox(
                                alignment: Alignment.centerLeft,
                                widthFactor: _holdAnim.value,
                                child: ColoredBox(
                                  color: AppColors.ink.withValues(alpha: 0.38),
                                ),
                              ),
                              Center(
                                child: Text(
                                  _holdAnim.value > 0.02
                                      ? 'Утримуйте… ${(1.5 - _holdAnim.value * 1.5).toStringAsFixed(1)} с'
                                      : 'Утримуйте: Стоп',
                                  style: const TextStyle(
                                    color: Colors.white,
                                    fontSize: 15,
                                    fontWeight: FontWeight.w600,
                                  ),
                                ),
                              ),
                            ],
                          );
                        },
                      ),
                    ),
                  ),
                ),
              ),
            ],
          ),
          const SizedBox(height: 6),
          // Альтернативний спосіб завершення для доступності (без утримання)
          Center(
            child: TextButton(
              onPressed: _confirmFinishDialog,
              child: const Text('Завершити через підтвердження'),
            ),
          ),
        ],
      ],
    );
  }
}
