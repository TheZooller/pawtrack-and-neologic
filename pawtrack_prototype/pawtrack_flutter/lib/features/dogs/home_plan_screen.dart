import 'package:flutter/material.dart';

import '../../core/theme/app_theme.dart';
import '../../models/app_models.dart';
import '../walk/walk_controller.dart';

/// Головний екран MVP: перемикання та додавання/редагування профілю собаки,
/// планування вигулу зі збереженням між перезапусками та швидкий старт.
class HomePlanScreen extends StatefulWidget {
  final WalkController controller;
  final VoidCallback onOpenWalkTab;

  const HomePlanScreen({
    super.key,
    required this.controller,
    required this.onOpenWalkTab,
  });

  @override
  State<HomePlanScreen> createState() => _HomePlanScreenState();
}

class _HomePlanScreenState extends State<HomePlanScreen> {
  static const _locations = [
    'Старосінний сквер',
    'Сквер Куликове поле',
    'ЦПКіВ ім. Т.Г. Шевченка',
  ];

  String _selectedLocation = _locations.first;
  int _durationMinutes = 30;
  bool _isWalkerOrder = false;
  late final TextEditingController _noteCtrl;

  @override
  void initState() {
    super.initState();
    final plan = widget.controller.activePlan;
    if (plan != null) {
      if (_locations.contains(plan.locationName)) {
        _selectedLocation = plan.locationName;
      }
      _durationMinutes = plan.durationMinutes;
      _isWalkerOrder = plan.isWalkerOrder;
    }
    _noteCtrl = TextEditingController(
      text: plan?.note.isNotEmpty == true ? plan!.note : 'Взяти воду, спокійний темп',
    );
  }

  @override
  void dispose() {
    _noteCtrl.dispose();
    super.dispose();
  }

  Future<void> _showDogDialog([DogProfile? existing]) async {
    final nameCtrl = TextEditingController(text: existing?.name ?? '');
    final breedCtrl = TextEditingController(text: existing?.breed ?? '');
    final ageCtrl = TextEditingController(
      text: existing != null ? '${existing.ageYears}' : '3',
    );
    final weightCtrl = TextEditingController(
      text: existing != null ? '${existing.weightKg}' : '12.0',
    );
    final medCtrl = TextEditingController(text: existing?.medicalNote ?? '');
    String? errorText;

    await showDialog<void>(
      context: context,
      builder: (ctx) {
        return StatefulBuilder(
          builder: (ctx, setModalState) {
            return AlertDialog(
              backgroundColor: AppColors.surface,
              title: Text(existing == null ? 'Додати собаку' : 'Редагувати собаку'),
              content: SingleChildScrollView(
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    TextField(
                      controller: nameCtrl,
                      decoration: const InputDecoration(labelText: 'Кличка *'),
                    ),
                    const SizedBox(height: 10),
                    TextField(
                      controller: breedCtrl,
                      decoration: const InputDecoration(labelText: 'Порода *'),
                    ),
                    const SizedBox(height: 10),
                    Row(
                      children: [
                        Expanded(
                          child: TextField(
                            controller: ageCtrl,
                            keyboardType: TextInputType.number,
                            decoration: const InputDecoration(labelText: 'Вік (років)'),
                          ),
                        ),
                        const SizedBox(width: 8),
                        Expanded(
                          child: TextField(
                            controller: weightCtrl,
                            keyboardType: const TextInputType.numberWithOptions(decimal: true),
                            decoration: const InputDecoration(labelText: 'Вага (кг)'),
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 10),
                    TextField(
                      controller: medCtrl,
                      decoration: const InputDecoration(labelText: 'Медзамітки / особливості'),
                    ),
                    if (errorText != null) ...[
                      const SizedBox(height: 10),
                      Text(
                        errorText!,
                        style: const TextStyle(color: AppColors.danger, fontSize: 13),
                      ),
                    ],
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
                    final name = nameCtrl.text.trim();
                    final breed = breedCtrl.text.trim();
                    final age = int.tryParse(ageCtrl.text.trim());
                    final weight = double.tryParse(
                      weightCtrl.text.trim().replaceAll(',', '.'),
                    );
                    final hasLetters = RegExp(r'[a-zA-Zа-яА-ЯіїєґІЇЄҐ]');

                    if (name.isEmpty || !hasLetters.hasMatch(name)) {
                      setModalState(() => errorText = 'Вкажіть коректну кличку.');
                      return;
                    }
                    if (breed.isEmpty || !hasLetters.hasMatch(breed)) {
                      setModalState(() => errorText = 'Порода має містити літери.');
                      return;
                    }
                    if (age == null || age < 0 || age > 30) {
                      setModalState(() => errorText = 'Вік: ціле число від 0 до 30.');
                      return;
                    }
                    if (weight == null || weight < 0.5 || weight > 120) {
                      setModalState(() => errorText = 'Вага: від 0.5 до 120 кг.');
                      return;
                    }

                    final profile = DogProfile(
                      id: existing?.id ?? 'dog_${DateTime.now().millisecondsSinceEpoch}',
                      name: name,
                      breed: breed,
                      ageYears: age,
                      weightKg: weight,
                      medicalNote: medCtrl.text.trim(),
                      xp: existing?.xp ?? 0,
                      bonesBalance: existing?.bonesBalance ?? 0,
                    );
                    await widget.controller.saveDogProfile(profile);
                    if (ctx.mounted) Navigator.of(ctx).pop();
                  },
                  child: const Text('Зберегти'),
                ),
              ],
            );
          },
        );
      },
    );
  }

  Future<void> _savePlan() async {
    final dog = widget.controller.activeDog;
    final plan = WalkPlan(
      id: 'plan_${DateTime.now().millisecondsSinceEpoch}',
      dogId: dog.id,
      dogName: dog.name,
      locationName: _selectedLocation,
      scheduledAt: DateTime.now().add(const Duration(hours: 1)),
      durationMinutes: _durationMinutes,
      isWalkerOrder: _isWalkerOrder,
      note: _noteCtrl.text.trim(),
    );
    await widget.controller.saveWalkPlan(plan);
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(
      const SnackBar(content: Text('План вигулу збережено')),
    );
  }

  @override
  Widget build(BuildContext context) {
    final c = widget.controller;
    final dog = c.activeDog;
    final plan = c.activePlan;

    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        // 1. Перемикач собак
        Wrap(
          spacing: 8,
          runSpacing: 8,
          children: [
            for (final d in c.dogs)
              ChoiceChip(
                label: Text(d.name),
                selected: d.id == dog.id,
                onSelected: (_) => c.selectActiveDog(d.id),
              ),
            ActionChip(
              avatar: const Icon(Icons.add, size: 18),
              label: const Text('Додати'),
              onPressed: () => _showDogDialog(),
            ),
          ],
        ),
        const SizedBox(height: 14),

        // 2. Картка профілю собаки
        Card(
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    CircleAvatar(
                      radius: 26,
                      backgroundColor: AppColors.primary.withValues(alpha: 0.15),
                      child: const Icon(Icons.pets, color: AppColors.primaryButton),
                    ),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(dog.name, style: Theme.of(context).textTheme.headlineSmall),
                          Text(
                            '${dog.breed} · ${dog.ageYears} р. · ${dog.weightKg} кг',
                            style: Theme.of(context).textTheme.bodySmall,
                          ),
                        ],
                      ),
                    ),
                    TextButton(
                      onPressed: () => _showDogDialog(dog),
                      child: const Text('Змінити'),
                    ),
                  ],
                ),
                if (dog.medicalNote.isNotEmpty) ...[
                  const SizedBox(height: 8),
                  Text(
                    'Особливості: ${dog.medicalNote}',
                    style: Theme.of(context).textTheme.bodySmall,
                  ),
                ],
                const SizedBox(height: 10),
                Text(
                  '${dog.xp} XP · ${dog.bonesBalance} кісточок · Вигулів в історії: ${c.history.length}',
                  style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 14),
                ),
              ],
            ),
          ),
        ),
        const SizedBox(height: 16),

        // 3. Швидкий старт або повернення до активного вигулу
        ElevatedButton.icon(
          onPressed: () async {
            if (c.state == WalkState.idle) {
              await c.startWalk(usePlan: false);
            }
            widget.onOpenWalkTab();
          },
          icon: Icon(c.state == WalkState.idle ? Icons.directions_walk : Icons.navigation),
          label: Text(
            c.state == WalkState.idle ? 'Гуляти зараз (${dog.name})' : 'Повернутися до активного вигулу',
          ),
        ),
        const SizedBox(height: 20),

        // 4. Поточний збережений план
        if (plan != null) ...[
          Text('Найближчий збережений план', style: Theme.of(context).textTheme.titleMedium),
          const SizedBox(height: 8),
          Card(
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Text(
                    '${plan.locationName} · ${plan.durationMinutes} хв',
                    style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 16),
                  ),
                  const SizedBox(height: 4),
                  Text(
                    'Собака: ${plan.dogName} · ${plan.isWalkerOrder ? "Заявка вигульнику" : "Самостійний вигул"}',
                    style: Theme.of(context).textTheme.bodySmall,
                  ),
                  if (plan.note.isNotEmpty) ...[
                    const SizedBox(height: 4),
                    Text('Нотатка: ${plan.note}', style: Theme.of(context).textTheme.bodySmall),
                  ],
                  if (c.state == WalkState.idle) ...[
                    const SizedBox(height: 12),
                    OutlinedButton.icon(
                      onPressed: () async {
                        await c.startWalk(usePlan: true);
                        widget.onOpenWalkTab();
                      },
                      icon: const Icon(Icons.play_arrow_rounded),
                      label: const Text('Почати за планом'),
                    ),
                  ],
                ],
              ),
            ),
          ),
          const SizedBox(height: 20),
        ],

        // 5. Форма планування вигулу
        Text('Запланувати вигул', style: Theme.of(context).textTheme.titleMedium),
        const SizedBox(height: 8),
        Card(
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                DropdownButtonFormField<String>(
                  value: _selectedLocation,
                  decoration: const InputDecoration(labelText: 'Локація (м. Одеса)'),
                  items: _locations
                      .map((loc) => DropdownMenuItem(value: loc, child: Text(loc)))
                      .toList(),
                  onChanged: (v) {
                    if (v != null) setState(() => _selectedLocation = v);
                  },
                ),
                const SizedBox(height: 12),
                Wrap(
                  spacing: 8,
                  children: [20, 30, 60].map((min) {
                    return ChoiceChip(
                      label: Text('$min хв'),
                      selected: _durationMinutes == min,
                      onSelected: (_) => setState(() => _durationMinutes = min),
                    );
                  }).toList(),
                ),
                const SizedBox(height: 8),
                SwitchListTile(
                  contentPadding: EdgeInsets.zero,
                  title: const Text('Заявка вигульнику'),
                  subtitle: const Text('Увімкніть для замовлення послуги вигульника'),
                  value: _isWalkerOrder,
                  onChanged: (v) => setState(() => _isWalkerOrder = v),
                ),
                const SizedBox(height: 8),
                TextField(
                  controller: _noteCtrl,
                  decoration: const InputDecoration(labelText: 'Нотатка до маршруту'),
                ),
                const SizedBox(height: 14),
                OutlinedButton(
                  onPressed: _savePlan,
                  child: const Text('Зберегти план вигулу'),
                ),
              ],
            ),
          ),
        ),
      ],
    );
  }
}
