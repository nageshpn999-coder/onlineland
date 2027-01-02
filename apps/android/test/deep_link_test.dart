import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:onlineland/data/models.dart';

import 'helpers.dart';

/// What Android sends when a verified onlineland.in link is tapped while the app runs.
Future<void> openLink(WidgetTester tester, String url) async {
  final data = const JSONMethodCodec().encodeMethodCall(MethodCall('pushRouteInformation', {'location': url, 'state': null}));
  await tester.binding.defaultBinaryMessenger.handlePlatformMessage('flutter/navigation', data, (_) {});
  await tester.pumpAndSettle();
}

void main() {
  testWidgets('a shared link opens the same property, with a way home', (tester) async {
    await pumpApp(tester);
    await openLink(tester, 'https://onlineland.in/te/properties/OL-1001');
    expect(find.text('OL-1001'), findsWidgets);
    expect(find.byKey(const Key('whatsapp-button')), findsOneWidget);
    expect(find.byKey(const Key('dealer-note')), findsNothing);
    await tester.tap(find.byKey(const Key('go-home')));
    await tester.pumpAndSettle();
    expect(find.byKey(const Key('whatsapp-button')), findsNothing);
  });

  testWidgets('a paid dealer link shows the dealer and credits the enquiry', (tester) async {
    final repo = await pumpApp(tester);
    repo.dealers['seed-owner'] = const DealerContact(name: 'Sai Estates', phone: '9000000101', verified: true);
    await openLink(tester, 'https://onlineland.in/te/properties/OL-1001?ref=seed-owner');
    await scrollTo(tester, find.byKey(const Key('dealer-note')));
    expect(find.text('Sai Estates ✓ Verified dealer'), findsOneWidget);
    await tester.tap(find.byKey(const Key('whatsapp-button')));
    await tester.pumpAndSettle();
    expect(repo.leads.last['refId'], 'seed-owner');
  });

  testWidgets('someone else’s ref is ignored', (tester) async {
    final repo = await pumpApp(tester);
    repo.dealers['stranger'] = const DealerContact(name: 'Stranger', phone: '9000000102', verified: false);
    await openLink(tester, 'https://onlineland.in/en/properties/OL-1001?ref=stranger');
    expect(find.text('Stranger'), findsNothing);
    await tester.tap(find.byKey(const Key('whatsapp-button')));
    await tester.pumpAndSettle();
    expect(repo.leads.last['refId'], isNull);
  });

  testWidgets('first launch from a link: intro first, then the property', (tester) async {
    await pumpApp(tester, onboarded: false);
    await openLink(tester, 'https://onlineland.in/te/properties/OL-1001');
    expect(find.text('భాష ఎంచుకోండి'), findsOneWidget);
    expect(find.byKey(const Key('whatsapp-button')), findsNothing);
  });
}
