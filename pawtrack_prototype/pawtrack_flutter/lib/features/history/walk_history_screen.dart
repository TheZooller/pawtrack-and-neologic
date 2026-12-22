import 'dart:math';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../../core/theme/app_theme.dart';
import '../../models/app_models.dart';
import '../walk/walk_controller.dart';
import '../walk/walk_summary_screen.dart';

/// Екран історії вигулів із фільтром за собакою, переглядом повного підсумку
/// (точки підвантажуються із SQLite за вимогою) та прямим експортом JSON-журналу.
class WalkHistoryScreen extends StatefulWidget {
  final WalkController controller;

  const WalkHistoryScreen({super.key, required this.controller});

  @override
  State<WalkHistoryScreen> createState() => _WalkHistoryScreenState();
}

class _WalkHistoryScreenState extends State<WalkHistoryScreen> {
  String _dogFilterId = 'all';

  String _formatDuration(int ms) {
    final totalSec = max(0, ms ~/ 1000);
    final m = (totalSec ~/ 60).toString().padLeft(2, '0');
    final s = (totalSec % 60).toString().padLeft(2, '0');
    return '$m:$s';
  }

  String _formatDate(DateTime dt) {
    final d = dt.day.toString().padLeft(2, '0');
    final m = dt.month.toString().padLeft(2, '0');
    final h = dt.hour.toString().padLeft(2, '0');
    final min = dt.minute.toString().padLeft(2, '0');
    return '$d.$m.${dt.year}, $h:$min';
  }

  Future<void> _exportItem(WalkSummary item) async {
    final res = await widget.controller.exportSummaryToJsonFile(item);
    await Clipboard.setData(ClipboardData(text: res.jsonContent));
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(content: Text('JSON збережено та скопійовано: ${res.filePath}')),
    );
  }

  @override
  Widget build(BuildContext context) {
    final c = widget.controller;
    final filtered = _dogFilterId == 'all'
        ? c.history
        : c.history.where((h) => h.dogId == _dogFilterId).toList();

    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        Wrap(
          spacing: 8,
          runSpacing: 8,
          children: [
            ChoiceChip(
              label: Text('Усі (${c.history.length})'),
              selected: _dogFilterId == 'all',
              onSelected: (_) => setState(() => _dogFilterId = 'all'),
            ),
            for (final d in c.dogs)
              ChoiceChip(
                label: Text(d.name),
                selected: _dogFilterId == d.id,
                onSelected: (_) => setState(() => _dogFilterId = d.id),
              ),
          ],
        ),
        const SizedBox(height: 16),
        if (filtered.isEmpty)
          Card(
            child: Padding(
              padding: const EdgeInsets.all(24),
              child: Text(
                'Історія вигулів поки порожня. Почніть першу прогулянку у вкладці «Вигул».',
                textAlign: TextAlign.center,
                style: Theme.of(context).textTheme.bodySmall,
              ),
            ),
          )
        else
          for (final item in filtered) ...[
            Card(
              child: ListTile(
                contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
                title: Text(
                  '${item.locationName} · ${item.dogName}',
                  style: const TextStyle(fontWeight: FontWeight.w600),
                ),
                subtitle: Text(
                  '${_formatDate(item.finishedAt)}\n'
                  '${_formatDuration(item.activeMs)} · ${(item.distanceMeters / 1000).toStringAsFixed(3)} км · ${item.pointsCount} точок',
                  style: const TextStyle(color: AppColors.muted, height: 1.35),
                ),
                isThreeLine: true,
                trailing: IconButton(
                  tooltip: 'Експортувати JSON',
                  icon: const Icon(Icons.download_rounded, color: AppColors.primaryButton),
                  onPressed: () => _exportItem(item),
                ),
                onTap: () {
                  Navigator.of(context).push(
                    MaterialPageRoute<void>(
                      builder: (_) => WalkSummaryScreen(
                        summary: item,
                        controller: c,
                      ),
                    ),
                  );
                },
              ),
            ),
            const SizedBox(height: 10),
          ],
      ],
    );
  }
}
