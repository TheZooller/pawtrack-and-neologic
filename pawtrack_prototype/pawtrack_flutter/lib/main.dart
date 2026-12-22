import 'package:flutter/material.dart';

import 'core/theme/app_theme.dart';
import 'features/dogs/home_plan_screen.dart';
import 'features/history/walk_history_screen.dart';
import 'features/safety/safety_map_screen.dart';
import 'features/walk/active_walk_screen.dart';
import 'features/walk/walk_controller.dart';

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  runApp(const PawTrackApp());
}

class PawTrackApp extends StatelessWidget {
  const PawTrackApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'PawTrack',
      debugShowCheckedModeBanner: false,
      theme: AppTheme.light,
      home: const PawTrackShell(),
    );
  }
}

/// Головна оболонка MVP із 4 вкладками:
/// 1. Головна (профіль собаки та планування вигулу)
/// 2. Вигул (жива карта, таймер Stopwatch, події Вода/Туалет/Камера, Стоп 1,5 с)
/// 3. Історія (SQLite-журнал вигулів, перегляд підсумку та експорт JSON)
/// 4. Карта (червоні зони та мітки безпеки з терміном дії expiresAt 14 днів)
class PawTrackShell extends StatefulWidget {
  const PawTrackShell({super.key});

  @override
  State<PawTrackShell> createState() => _PawTrackShellState();
}

class _PawTrackShellState extends State<PawTrackShell> {
  final WalkController _controller = WalkController();
  int _tabIndex = 0;

  @override
  void initState() {
    super.initState();
    _controller.addListener(_onUpdate);
    _controller.initialize().then((_) {
      if (mounted && _controller.state != WalkState.idle) {
        setState(() => _tabIndex = 1);
      }
    });
  }

  void _onUpdate() {
    if (mounted) setState(() {});
  }

  @override
  void dispose() {
    _controller.removeListener(_onUpdate);
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final isRunning = _controller.state == WalkState.running;
    final isPaused = _controller.state == WalkState.paused;

    final statusColor = isRunning
        ? AppColors.moss
        : (isPaused ? AppColors.amber : AppColors.border);
    final statusText = isRunning
        ? 'Активно'
        : (isPaused ? 'Пауза' : 'Очікування');

    final screens = [
      HomePlanScreen(
        controller: _controller,
        onOpenWalkTab: () => setState(() => _tabIndex = 1),
      ),
      ActiveWalkScreen(controller: _controller),
      WalkHistoryScreen(controller: _controller),
      SafetyMapScreen(controller: _controller),
    ];

    return Scaffold(
      appBar: AppBar(
        title: const Text('PawTrack'),
        actions: [
          Padding(
            padding: const EdgeInsets.only(right: 16),
            child: Chip(
              label: Text(
                statusText,
                style: TextStyle(
                  color: isRunning ? Colors.white : AppColors.ink,
                  fontWeight: FontWeight.w600,
                  fontSize: 13,
                ),
              ),
              backgroundColor: statusColor,
              side: BorderSide.none,
              shape: const StadiumBorder(),
            ),
          ),
        ],
      ),
      body: SafeArea(child: screens[_tabIndex]),
      bottomNavigationBar: NavigationBar(
        selectedIndex: _tabIndex,
        onDestinationSelected: (idx) => setState(() => _tabIndex = idx),
        destinations: [
          const NavigationDestination(
            icon: Icon(Icons.pets_outlined),
            selectedIcon: Icon(Icons.pets),
            label: 'Головна',
          ),
          NavigationDestination(
            icon: Badge(
              isLabelVisible: _controller.state != WalkState.idle,
              backgroundColor: isRunning ? AppColors.moss : AppColors.amber,
              child: const Icon(Icons.navigation_outlined),
            ),
            selectedIcon: const Icon(Icons.navigation),
            label: 'Вигул',
          ),
          const NavigationDestination(
            icon: Icon(Icons.history_outlined),
            selectedIcon: Icon(Icons.history),
            label: 'Історія',
          ),
          const NavigationDestination(
            icon: Icon(Icons.map_outlined),
            selectedIcon: Icon(Icons.map),
            label: 'Карта',
          ),
        ],
      ),
    );
  }
}
