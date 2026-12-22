import 'package:flutter/material.dart';
import 'package:google_fonts/google_fonts.dart';

/// Тепла природна палітра та дизайн-система «PawTrack» (60/30/10).
/// Контрастність приведена до стандарту WCAG AA (>= 4.5:1):
/// - Кнопка primaryButton (#BF4B1E) з білим текстом дає ~4.8:1.
/// - Другорядний текст muted (#6B635C) на молочному фоні (#FAF6F0) дає >= 4.9:1.
/// Шрифт: Golos Text (через google_fonts).
class AppColors {
  static const Color primary = Color(0xFFE2693A); // Теплий теракот (лінія маршруту, акценти)
  static const Color primaryButton = Color(0xFFBF4B1E); // Затемнений теракот для кнопок (WCAG AA ~4.8:1)
  static const Color ink = Color(0xFF2B2622); // Теплий графіт
  static const Color background = Color(0xFFFAF6F0); // Теплий молочний
  static const Color surface = Color(0xFFFFFFFF); // Поверхня карток
  static const Color moss = Color(0xFF4F7A5A); // Активний статус, безпечні зони
  static const Color amber = Color(0xFFF0B33C); // Пауза, нагороди, інформаційні плашки
  static const Color amberSoft = Color(0xFFFDF5E4); // М'який фон інфо-повідомлень
  static const Color amberInk = Color(0xFF7A5208); // Контрастний текст інфо-повідомлень
  static const Color danger = Color(0xFFC93A2E); // Червоні зони, SOS, помилки
  static const Color muted = Color(0xFF6B635C); // Другорядний текст (WCAG AA)
  static const Color border = Color(0xFFE8DFD3); // Пісочні межі
}

class AppTheme {
  static const double radiusCard = 12;
  static const double radiusPill = 999;

  static ThemeData get light {
    const colorScheme = ColorScheme(
      brightness: Brightness.light,
      primary: AppColors.primaryButton,
      onPrimary: Colors.white,
      secondary: AppColors.moss,
      onSecondary: Colors.white,
      error: AppColors.danger,
      onError: Colors.white,
      surface: AppColors.surface,
      onSurface: AppColors.ink,
      outline: AppColors.border,
    );

    final baseTextTheme = GoogleFonts.golosTextTextTheme(
      const TextTheme(
        headlineSmall: TextStyle(color: AppColors.ink, fontSize: 22, fontWeight: FontWeight.w700),
        titleMedium: TextStyle(color: AppColors.ink, fontSize: 17, fontWeight: FontWeight.w600),
        bodyMedium: TextStyle(color: AppColors.ink, fontSize: 15, height: 1.4),
        bodySmall: TextStyle(color: AppColors.muted, fontSize: 14),
      ),
    );

    return ThemeData(
      useMaterial3: true,
      colorScheme: colorScheme,
      fontFamily: GoogleFonts.golosText().fontFamily,
      textTheme: baseTextTheme,
      scaffoldBackgroundColor: AppColors.background,
      appBarTheme: AppBarTheme(
        backgroundColor: AppColors.background,
        foregroundColor: AppColors.ink,
        elevation: 0,
        scrolledUnderElevation: 0,
        surfaceTintColor: Colors.transparent,
        titleTextStyle: GoogleFonts.golosText(
          color: AppColors.ink,
          fontSize: 19,
          fontWeight: FontWeight.w700,
        ),
      ),
      navigationBarTheme: NavigationBarThemeData(
        backgroundColor: AppColors.surface,
        indicatorColor: AppColors.primary.withValues(alpha: 0.14),
        labelTextStyle: WidgetStateProperty.resolveWith((states) {
          final selected = states.contains(WidgetState.selected);
          return GoogleFonts.golosText(
            fontSize: 12,
            fontWeight: selected ? FontWeight.w600 : FontWeight.w500,
            color: selected ? AppColors.primaryButton : AppColors.muted,
          );
        }),
      ),
      cardTheme: CardThemeData(
        color: AppColors.surface,
        elevation: 0,
        margin: EdgeInsets.zero,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(radiusCard),
          side: const BorderSide(color: AppColors.border),
        ),
      ),
      elevatedButtonTheme: ElevatedButtonThemeData(
        style: ElevatedButton.styleFrom(
          backgroundColor: AppColors.primaryButton,
          foregroundColor: Colors.white,
          elevation: 0,
          minimumSize: const Size.fromHeight(56),
          textStyle: GoogleFonts.golosText(fontSize: 16, fontWeight: FontWeight.w600),
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(radiusPill),
          ),
        ),
      ),
      outlinedButtonTheme: OutlinedButtonThemeData(
        style: OutlinedButton.styleFrom(
          foregroundColor: AppColors.ink,
          backgroundColor: AppColors.surface,
          side: const BorderSide(color: AppColors.border),
          minimumSize: const Size.fromHeight(48),
          textStyle: GoogleFonts.golosText(fontSize: 15, fontWeight: FontWeight.w600),
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(radiusPill),
          ),
        ),
      ),
      inputDecorationTheme: InputDecorationTheme(
        filled: true,
        fillColor: AppColors.surface,
        contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 14),
        border: OutlineInputBorder(
          borderRadius: BorderRadius.circular(radiusCard),
          borderSide: const BorderSide(color: AppColors.border),
        ),
        enabledBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(radiusCard),
          borderSide: const BorderSide(color: AppColors.border),
        ),
        focusedBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(radiusCard),
          borderSide: const BorderSide(color: AppColors.primary, width: 1.5),
        ),
      ),
    );
  }
}
