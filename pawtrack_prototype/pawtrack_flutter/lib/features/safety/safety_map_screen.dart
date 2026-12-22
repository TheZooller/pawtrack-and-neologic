import 'package:flutter/foundation.dart';
import 'package:flutter/gestures.dart';
import 'package:flutter/material.dart';
import 'package:google_maps_flutter/google_maps_flutter.dart';

import '../../core/theme/app_theme.dart';
import '../../models/app_models.dart';
import '../walk/walk_controller.dart';

/// Екран карти безпеки із червоними зонами, підтвердженням актуальності (+14 днів до expiresAt)
/// та EagerGestureRecognizer для зручного керування картою всередині ListView.
class SafetyMapScreen extends StatefulWidget {
  final WalkController controller;

  const SafetyMapScreen({super.key, required this.controller});

  @override
  State<SafetyMapScreen> createState() => _SafetyMapScreenState();
}

class _SafetyMapScreenState extends State<SafetyMapScreen> {
  static const Map<String, LatLng> _odessaLocations = {
    'Старосінний сквер': LatLng(46.4694, 30.7393),
    'Сквер Куликове поле': LatLng(46.4655, 30.7438),
    'ЦПКіВ ім. Т.Г. Шевченка': LatLng(46.4754, 30.7556),
  };

  GoogleMapController? _mapController;

  @override
  void dispose() {
    _mapController?.dispose();
    _mapController = null;
    super.dispose();
  }

  String _fmtDate(DateTime dt) {
    final d = dt.day.toString().padLeft(2, '0');
    final m = dt.month.toString().padLeft(2, '0');
    return '$d.$m.${dt.year}';
  }

  Future<void> _showAddMarkDialog() async {
    SafetyMarkType selectedType = SafetyMarkType.danger;
    String selectedLoc = _odessaLocations.keys.first;
    final descCtrl = TextEditingController();

    await showDialog<void>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setModalState) => AlertDialog(
          backgroundColor: AppColors.surface,
          title: const Text('Додати мітку безпеки'),
          content: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                DropdownButtonFormField<SafetyMarkType>(
                  value: selectedType,
                  decoration: const InputDecoration(labelText: 'Тип мітки'),
                  items: const [
                    DropdownMenuItem(
                      value: SafetyMarkType.danger,
                      child: Text('Червона зона (небезпека)'),
                    ),
                    DropdownMenuItem(
                      value: SafetyMarkType.convenient,
                      child: Text('Майданчик для вигулу'),
                    ),
                    DropdownMenuItem(
                      value: SafetyMarkType.favorite,
                      child: Text('Улюблене місце'),
                    ),
                  ],
                  onChanged: (v) {
                    if (v != null) setModalState(() => selectedType = v);
                  },
                ),
                const SizedBox(height: 10),
                DropdownButtonFormField<String>(
                  value: selectedLoc,
                  decoration: const InputDecoration(labelText: 'Локація'),
                  items: _odessaLocations.keys
                      .map((loc) => DropdownMenuItem(value: loc, child: Text(loc)))
                      .toList(),
                  onChanged: (v) {
                    if (v != null) setModalState(() => selectedLoc = v);
                  },
                ),
                const SizedBox(height: 10),
                TextField(
                  controller: descCtrl,
                  decoration: const InputDecoration(
                    labelText: 'Опис (напр., бродячі пси)',
                  ),
                ),
              ],
            ),
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.of(ctx).pop(),
              child: const Text('Скасувати'),
            ),
            ElevatedButton(
              style: ElevatedButton.styleFrom(minimumSize: const Size(110, 44)),
              onPressed: () async {
                final text = descCtrl.text.trim();
                if (text.isEmpty) return;
                final base = _odessaLocations[selectedLoc]!;
                await widget.controller.addSafetyMark(
                  type: selectedType,
                  locationName: selectedLoc,
                  description: text,
                  lat: base.latitude + 0.0004,
                  lng: base.longitude + 0.0004,
                );
                if (ctx.mounted) Navigator.of(ctx).pop();
              },
              child: const Text('Додати'),
            ),
          ],
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final marks = widget.controller.activeSafetyMarks;

    final markers = marks.map((m) {
      final hue = switch (m.type) {
        SafetyMarkType.danger => BitmapDescriptor.hueRed,
        SafetyMarkType.convenient => BitmapDescriptor.hueGreen,
        SafetyMarkType.favorite => BitmapDescriptor.hueOrange,
      };
      return Marker(
        markerId: MarkerId(m.id),
        position: LatLng(m.lat, m.lng),
        icon: BitmapDescriptor.defaultMarkerWithHue(hue),
        infoWindow: InfoWindow(title: m.locationName, snippet: m.description),
      );
    }).toSet();

    final circles = marks
        .where((m) => m.type == SafetyMarkType.danger)
        .map(
          (m) => Circle(
            circleId: CircleId('zone_${m.id}'),
            center: LatLng(m.lat, m.lng),
            radius: 65,
            fillColor: AppColors.danger.withValues(alpha: 0.22),
            strokeColor: AppColors.danger,
            strokeWidth: 2,
          ),
        )
        .toSet();

    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        Row(
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            Text('Карта безпеки', style: Theme.of(context).textTheme.titleMedium),
            OutlinedButton.icon(
              style: OutlinedButton.styleFrom(minimumSize: const Size(120, 40)),
              onPressed: _showAddMarkDialog,
              icon: const Icon(Icons.add_location_alt_outlined, size: 18),
              label: const Text('Додати'),
            ),
          ],
        ),
        const SizedBox(height: 10),
        ClipRRect(
          borderRadius: BorderRadius.circular(AppTheme.radiusCard),
          child: SizedBox(
            height: 220,
            child: GoogleMap(
              initialCameraPosition: const CameraPosition(
                target: LatLng(46.4694, 30.7438),
                zoom: 13.5,
              ),
              markers: markers,
              circles: circles,
              zoomControlsEnabled: false,
              myLocationButtonEnabled: false,
              gestureRecognizers: <Factory<OneSequenceGestureRecognizer>>{
                Factory<OneSequenceGestureRecognizer>(() => EagerGestureRecognizer()),
              },
              onMapCreated: (ctrl) => _mapController = ctrl,
            ),
          ),
        ),
        const SizedBox(height: 16),
        for (final m in marks) ...[
          Card(
            child: Padding(
              padding: const EdgeInsets.all(14),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      Text(
                        m.type == SafetyMarkType.danger
                            ? 'Червона зона'
                            : (m.type == SafetyMarkType.convenient
                                ? 'Майданчик'
                                : 'Улюблене місце'),
                        style: TextStyle(
                          fontWeight: FontWeight.w700,
                          color: m.type == SafetyMarkType.danger
                              ? AppColors.danger
                              : AppColors.moss,
                        ),
                      ),
                      Text(
                        'Діє до ${_fmtDate(m.expiresAt)}',
                        style: const TextStyle(fontSize: 12, color: AppColors.muted),
                      ),
                    ],
                  ),
                  const SizedBox(height: 4),
                  Text(m.locationName, style: const TextStyle(fontWeight: FontWeight.w600)),
                  Text(m.description, style: Theme.of(context).textTheme.bodySmall),
                  const SizedBox(height: 8),
                  Row(
                    children: [
                      TextButton(
                        onPressed: () => widget.controller.confirmSafetyMark(m.id),
                        child: Text('Актуально (${m.confirmations})'),
                      ),
                      TextButton(
                        onPressed: () => widget.controller.removeSafetyMark(m.id),
                        child: const Text(
                          'Вже ні',
                          style: TextStyle(color: AppColors.danger),
                        ),
                      ),
                      const Spacer(),
                      IconButton(
                        tooltip: 'Показати на карті',
                        icon: const Icon(Icons.my_location, size: 18, color: AppColors.muted),
                        onPressed: () {
                          _mapController?.animateCamera(
                            CameraUpdate.newLatLngZoom(LatLng(m.lat, m.lng), 16),
                          );
                        },
                      ),
                    ],
                  ),
                ],
              ),
            ),
          ),
          const SizedBox(height: 10),
        ],
      ],
    );
  }
}
