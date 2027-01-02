import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import 'state.dart';
import 'theme.dart';
import 'ui/home.dart';
import 'ui/login.dart';
import 'ui/my_leads.dart';
import 'ui/onboarding.dart';
import 'ui/plan.dart';
import 'ui/property_page.dart';
import 'ui/services.dart';

/// Website property link → the same property in the app; everything else stays as it is.
/// The app keeps the language its user chose.
String _inApp(Uri uri) {
  final s = uri.pathSegments;
  if (s.length != 3 || s[1] != 'properties') return Uri(path: uri.path, query: uri.hasQuery ? uri.query : null).toString();
  final ref = uri.queryParameters['ref'];
  return Uri(path: '/property/${s[2]}', queryParameters: ref == null || ref.isEmpty ? null : {'ref': ref}).toString();
}

final routerProvider = Provider<GoRouter>((ref) {
  return GoRouter(
    initialLocation: '/',
    redirect: (context, state) {
      final onboarded = ref.read(onboardedProvider);
      if (!onboarded && state.matchedLocation != '/welcome') {
        // Opened from a shared link before the first launch: show the link's property after the intro.
        return state.uri.path == '/' ? '/welcome' : Uri(path: '/welcome', queryParameters: {'next': _inApp(state.uri)}).toString();
      }
      return null;
    },
    routes: [
      GoRoute(path: '/', builder: (_, _) => const HomeShell()),
      GoRoute(path: '/welcome', builder: (_, state) => OnboardingScreen(next: state.uri.queryParameters['next'])),
      GoRoute(path: '/login', builder: (_, _) => const LoginScreen()),
      GoRoute(path: '/plan', builder: (_, _) => const MyPlanPage()),
      GoRoute(path: '/leads', builder: (_, _) => const MyLeadsPage()),
      GoRoute(path: '/services', builder: (_, _) => const ServicesPage()),
      GoRoute(path: '/property/:code', builder: (_, state) => PropertyPage(code: state.pathParameters['code'] ?? '', refId: state.uri.queryParameters['ref'])),
      // Website links (onlineland.in/te/properties/OL-1009?ref=…) opened from WhatsApp etc.
      GoRoute(path: '/:lang(te|en)/properties/:code', redirect: (_, state) => _inApp(state.uri)),
    ],
  );
});

class OnlineLandApp extends ConsumerWidget {
  const OnlineLandApp({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final locale = ref.watch(localeProvider);
    return MaterialApp.router(
      title: 'OnlineLand',
      debugShowCheckedModeBanner: false,
      theme: buildTheme(),
      locale: Locale(locale),
      supportedLocales: const [Locale('te'), Locale('en')],
      localizationsDelegates: GlobalMaterialLocalizations.delegates,
      routerConfig: ref.watch(routerProvider),
    );
  }
}
