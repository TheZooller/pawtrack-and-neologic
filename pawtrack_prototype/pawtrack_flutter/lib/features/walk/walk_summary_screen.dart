import 'dart:io';
import 'dart:math';

import 'package:flutter/foundation.dart';
import 'package:flutter/gestures.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:google_maps_flutter/google_maps_flutter.dart';

import '../../core/theme/app_theme.dart';
import '../../models/app_models.dart';
import 'walk_controller.dart';

/// Окремий екран підсумку вигулу з автоматичним масштабуванням маршруту (LatLngBounds),
/// маркерами старту/фінішу та подій, EagerGestureRecognizer для коректної прокрутки карти
/// всередині ListView, перевіркою mounted та експортом JSON-журналу.
class WalkSummaryScreen extends StatefulWidget {
  final WalkSummary summary;
  final WalkController controller;

  const WalkSummaryScreen({
    super.key,
    required this.summary,
    required this.controller,
  });

  @override
  State<WalkSummaryScreen> createState() => _WalkSummaryScreenState();
}

class _WalkSummaryScreenState extends State<WalkSummaryScreen> {
  GoogleMapController? _mapController;
  late WalkSummary _fullSummary;
  bool _isLoadingPoints = false;

  @override
  void initState() {
    super.initState();
    _fullSummary = widget.summary;
    if (_fullSummary.points.isEmpty && _fullSummary.pointsCount > 0) {
      _loadFullTrack();
    }
  }

  Future<void> _loadFullTrack() async {
    setState(() => _isLoadingPoints = true);
    final loaded = await widget.controller.loadFullWalkSummary(widget.summary);
    if (!mounted) return;
    setState(() {
      _fullSummary = loaded;
      _isLoadingPoints = false;
    });
    _fitCameraSafely();
  }

  @override
  void dispose() {
    _mapController?.dispose();
    _mapController = null;
    super.dispose();
  }

  String _formatDuration(int ms) {
    final totalSec = max(0, ms ~/ 1000);
    final m = (totalSec ~/ 60).toString().padLeft(2, '0');
    final s = (totalSec % 60).toString().padLeft(2, '0');
    return '$m:$s';
  }

  String _formatEventTime(int timestampMs) {
    final dt = DateTime.fromMillisecondsSinceEpoch(timestampMs);
    final h = dt.hour.toString().padLeft(2, '0');
    final m = dt.minute.toString().padLeft(2, '0');
    return '$h:$m';
  }

  Set<Polyline> _buildPolylines() {
    final result = <Polyline>{};
    var current = <LatLng>[];
    var idx = 0;

    for (final pt in _fullSummary.points) {
      if (pt.segmentBreak && current.isNotEmpty) {
        if (current.length >= 2) {
          result.add(
            Polyline(
              polylineId: PolylineId('seg_${idx++}'),
              points: current,
              color: AppColors.primary,
              width: 5,
            ),
          );
        }
        current = <LatLng>[];
      }
      current.add(LatLng(pt.lat, pt.lng));
    }

    if (current.length >= 2) {
      result.add(
        Polyline(
          polylineId: PolylineId('seg_$idx'),
          points: current,
          color: AppColors.primary,
          width: 5,
        ),
      );
    }
    return result;
  }

  Set<Marker> _buildMarkers() {
    final markers = <Marker>{};
    final pts = _fullSummary.points;
    if (pts.isNotEmpty) {
      markers.add(
        Marker(
          markerId: const MarkerId('start'),
          position: LatLng(pts.first.lat, pts.first.lng),
          icon: BitmapDescriptor.defaultMarkerWithHue(BitmapDescriptor.hueGreen),
          infoWindow: const InfoWindow(title: 'Старт вигулу'),
        ),
      );
      if (pts.length >= 2) {
        markers.add(
          Marker(
            markerId: const MarkerId('finish'),
            position: LatLng(pts.last.lat, pts.last.lng),
            icon: BitmapDescriptor.defaultMarkerWithHue(BitmapDescriptor.hueRed),
            infoWindow: const InfoWindow(title: 'Фініш вигулу'),
          ),
        );
      }
    }

    for (final ev in _fullSummary.events) {
      if (ev.lat == null || ev.lng == null) continue;
      final label = switch (ev.type) {
        WalkEventType.water => 'Вода',
        WalkEventType.toilet => 'Туалет',
        WalkEventType.photo => 'Фото',
      };
      markers.add(
        Marker(
          markerId: MarkerId('ev_${ev.id}'),
          position: LatLng(ev.lat!, ev.lng!),
          icon: BitmapDescriptor.defaultMarkerWithHue(BitmapDescriptor.hueOrange),
          infoWindow: InfoWindow(
            title: '$label (${_formatEventTime(ev.timestampMs)})',
          ),
        ),
      );
    }
    return markers;
  }

  LatLngBounds? _computeBounds() {
    if (_fullSummary.points.length < 2) return null;
    double minLat = _fullSummary.points.first.lat;
    double maxLat = _fullSummary.points.first.lat;
    double minLng = _fullSummary.points.first.lng;
    double maxLng = _fullSummary.points.first.lng;

    for (final p in _fullSummary.points) {
      minLat = min(minLat, p.lat);
      maxLat = max(maxLat, p.lat);
      minLng = min(minLng, p.lng);
      maxLng = max(maxLng, p.lng);
    }
    return LatLngBounds(
      southwest: LatLng(minLat, minLng),
      northeast: LatLng(maxLat, maxLng),
    );
  }

  void _fitCameraSafely() {
    Future.delayed(const Duration(milliseconds: 250), () {
      if (!mounted || _mapController == null) return;
      final bounds = _computeBounds();
      if (bounds != null) {
        _mapController!.animateCamera(CameraUpdate.newLatLngBounds(bounds, 44));
      } else if (_fullSummary.points.length == 1) {
        final only = _fullSummary.points.first;
        _mapController!.animateCamera(
          CameraUpdate.newLatLngZoom(LatLng(only.lat, only.lng), 16),
        );
      }
    });
  }

  Future<void> _exportJson() async {
    final exported = await widget.controller.exportSummaryToJsonFile(_fullSummary);
    await Clipboard.setData(ClipboardData(text: exported.jsonContent));
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text('JSON збережено у файл та скопійовано: ${exported.filePath}'),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final initialTarget = _fullSummary.points.isNotEmpty
        ? LatLng(_fullSummary.points.first.lat, _fullSummary.points.first.lng)
        : const LatLng(46.4694, 30.7393);
    final photoEvents = _fullSummary.events
        .where((e) => e.type == WalkEventType.photo && e.photoPath != null)
        .toList();

    return Scaffold(
      appBar: AppBar(title: const Text('Підсумок вигулу')),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          ClipRRect(
            borderRadius: BorderRadius.circular(AppTheme.radiusCard),
            child: SizedBox(
              height: 230,
              child: GoogleMap(
                initialCameraPosition: CameraPosition(target: initialTarget, zoom: 16),
                polylines: _buildPolylines(),
                markers: _buildMarkers(),
                zoomControlsEnabled: false,
                myLocationButtonEnabled: false,
                gestureRecognizers: <Factory<OneSequenceGestureRecognizer>>{
                  Factory<OneSequenceGestureRecognizer>(() => EagerGestureRecognizer()),
                },
                onMapCreated: (mapCtrl) {
                  _mapController = mapCtrl;
                  _fitCameraSafely();
                },
              ),
            ),
          ),
          if (_isLoadingPoints) ...[
            const SizedBox(height: 8),
            const LinearProgressIndicator(),
          ],
          const SizedBox(height: 16),
          Card(
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Column(
                children: [
                  _kv('Формат', _fullSummary.isWalkerOrder ? 'Заявка вигульнику' : 'Самостійний вигул'),
                  _kv('Собака', _fullSummary.dogName),
                  _kv('Локація', _fullSummary.locationName),
                  _kv('Активний час', _formatDuration(_fullSummary.activeMs)),
                  _kv('Дистанція', '${(_fullSummary.distanceMeters / 1000).toStringAsFixed(3)} км'),
                  _kv('GPS-точок', '${_fullSummary.pointsCount}'),
                  _kv(
                    'Події',
                    'Вода: ${_fullSummary.waterCount} · Туалет: ${_fullSummary.toiletCount} · Фото: ${_fullSummary.photoCount}',
                  ),
                ],
              ),
            ),
          ),
          if (photoEvents.isNotEmpty) ...[
            const SizedBox(height: 16),
            Text('Фото з вигулу', style: Theme.of(context).textTheme.titleMedium),
            const SizedBox(height: 8),
            SizedBox(
              height: 96,
              child: ListView.separated(
                scrollDirection: Axis.horizontal,
                itemCount: photoEvents.length,
                separatorBuilder: (_, __) => const SizedBox(width: 8),
                itemBuilder: (_, i) {
                  final file = File(photoEvents[i].photoPath!);
                  return ClipRRect(
                    borderRadius: BorderRadius.circular(AppTheme.radiusCard),
                    child: file.existsSync()
                        ? Image.file(file, width: 96, height: 96, fit: BoxFit.cover)
                        : Container(
                            width: 96,
                            height: 96,
                            color: AppColors.border,
                            child: const Icon(Icons.photo, color: AppColors.muted),
                          ),
                  );
                },
              ),
            ),
          ],
          if (_fullSummary.events.isNotEmpty) ...[
            const SizedBox(height: 16),
            Text('Хронологія подій', style: Theme.of(context).textTheme.titleMedium),
            const SizedBox(height: 8),
            Card(
              child: Padding(
                padding: const EdgeInsets.all(12),
                child: Column(
                  children: _fullSummary.events.map((ev) {
                    final title = switch (ev.type) {
                      WalkEventType.water => 'Вода',
                      WalkEventType.toilet => 'Туалет',
                      WalkEventType.photo => 'Фото',
                    };
                    final coords = (ev.lat != null && ev.lng != null)
                        ? ' (${ev.lat!.toStringAsFixed(5)}, ${ev.lng!.toStringAsFixed(5)})'
                        : '';
                    return Padding(
                      padding: const EdgeInsets.symmetric(vertical: 4),
                      child: Row(
                        mainAxisAlignment: MainAxisAlignment.spaceBetween,
                        children: [
                          Text(
                            _formatEventTime(ev.timestampMs),
                            style: const TextStyle(color: AppColors.muted),
                          ),
                          Flexible(
                            child: Text(
                              '$title$coords',
                              textAlign: TextAlign.end,
                              style: const TextStyle(fontWeight: FontWeight.w600),
                            ),
                          ),
                        ],
                      ),
                    );
                  }).toList(),
                ),
              ),
            ),
          ],
          const SizedBox(height: 16),
          OutlinedButton.icon(
            onPressed: _exportJson,
            icon: const Icon(Icons.download_rounded),
            label: const Text('Експортувати JSON-журнал'),
          ),
          const SizedBox(height: 10),
          ElevatedButton(
            onPressed: () => Navigator.of(context).pop(),
            child: const Text('Повернутися'),
          ),
        ],
      ),
    );
  }

  Widget _kv(String label, String value) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 6),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        children: [
          Text(label, style: const TextStyle(color: AppColors.muted, fontSize: 15)),
          Flexible(
            child: Text(
              value,
              textAlign: TextAlign.end,
              style: const TextStyle(color: AppColors.ink, fontSize: 15, fontWeight: FontWeight.w600),
            ),
          ),
        ],
      ),
    );
  }
}
