import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../data/catalog.dart';
import '../data/format.dart';
import '../data/models.dart';
import '../l10n.dart';
import '../state.dart';
import '../theme.dart';
import 'forms.dart';
import 'services.dart';
import 'video.dart';
import 'widgets.dart';

class PropertyPage extends ConsumerWidget {
  const PropertyPage({super.key, required this.code, this.refId});
  final String code;

  /// From a dealer's share link (?ref=…).
  final String? refId;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final s = ref.watch(stringsProvider);
    final async = ref.watch(propertyByCodeProvider(code));
    return async.when(
      loading: () => Scaffold(appBar: AppBar(leading: homeIfRoot(context, s)), body: const Center(child: CircularProgressIndicator())),
      error: (_, _) => Scaffold(
        appBar: AppBar(leading: homeIfRoot(context, s)),
        body: Center(child: Padding(padding: const EdgeInsets.all(24), child: Text(s.loadError, textAlign: TextAlign.center))),
      ),
      data: (p) => p == null
          ? Scaffold(appBar: AppBar(leading: homeIfRoot(context, s)), body: Center(child: Padding(padding: const EdgeInsets.all(24), child: Text(s.notFound, textAlign: TextAlign.center))))
          : _PropertyView(property: p, refId: refId != null && refId == p.ownerId ? refId : null),
    );
  }
}

/// Opened straight from a link there is nothing to go back to, so offer the home page instead.
Widget? homeIfRoot(BuildContext context, S s) => context.canPop()
    ? null
    : IconButton(key: const Key('go-home'), tooltip: s.goHome, icon: const Icon(Icons.home_outlined), onPressed: () => context.go('/'));

class _PropertyView extends ConsumerWidget {
  const _PropertyView({required this.property, this.refId});
  final Property property;

  /// The listing's own dealer/owner whose link was opened (checked against ownerId; rules check it too).
  final String? refId;

  void _logClick(WidgetRef ref, String channel) {
    ref.read(repositoryProvider).createLead(propertyId: property.id, channel: channel, locale: ref.read(localeProvider), refId: refId).catchError((_) {});
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final s = ref.watch(stringsProvider);
    final te = s.te;
    final p = property;
    final saved = ref.watch(favoritesProvider).any((f) => f.id == p.id);
    final cat = byId(categories, p.category);
    final title = p.title(te);

    final facts = <(String, String)>[
      (s.code, p.code ?? ''),
      (s.category, '${categoryOne[p.category]?.label(te) ?? cat?.label(te) ?? p.category}, ${p.purpose == 'rent' ? s.forRent : s.forSale}'),
      (s.area, formatArea(p.area, p.areaUnit, te)),
      (s.location, p.place.label(te)),
      if (p.facing != null) (s.facing, s.facingName(p.facing!)),
      if (p.roadAccess != null) (s.road, p.roadAccess! ? s.yes : s.no),
      if (p.waterSource != null) (s.water, p.waterSource!),
      if (p.docsVerified) (s.docs, s.docsVerified),
    ];

    final price = priceLine(price: p.price, total: p.total, basis: p.priceBasis, unit: p.areaUnit, te: te);
    final dealer = refId == null ? null : ref.watch(dealerContactProvider(refId!)).value;
    void share() {
      final user = ref.read(authProvider).value;
      final own = user != null && user.uid == p.ownerId;
      ref.read(repositoryProvider).track(p.id, 'share');
      shareOnWhatsApp(
        s.shareText(title, price, p.code ?? ''),
        shareLink(p.code ?? '', ref.read(localeProvider), refId: own ? user.uid : refId),
      );
    }

    return Scaffold(
      appBar: AppBar(
        leading: homeIfRoot(context, s),
        title: Text(p.code ?? ''),
        actions: [
          IconButton(
            key: const Key('share-property'),
            tooltip: s.share,
            icon: const Icon(Icons.share),
            onPressed: share,
          ),
          IconButton(
            key: const Key('favorite-toggle'),
            tooltip: saved ? s.saved : s.save,
            icon: Icon(saved ? Icons.favorite : Icons.favorite_border, color: saved ? Brand.green : null),
            onPressed: () => ref.read(favoritesProvider.notifier).toggle(p),
          ),
        ],
      ),
      body: ListView(padding: const EdgeInsets.only(bottom: 24), children: [
        _TrackView(propertyId: p.id),
        _Gallery(property: p),
        for (final v in p.videos)
          Padding(padding: const EdgeInsets.fromLTRB(16, 12, 16, 0), child: ListingVideoTile(video: v, title: title)),
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 16, 16, 0),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(title, style: Theme.of(context).textTheme.headlineSmall),
            const SizedBox(height: 4),
            Text(p.place.label(te), style: const TextStyle(color: Brand.inkSoft)),
            const SizedBox(height: 12),
            PriceBlock(property: p, large: true),
            const SizedBox(height: 14),
            // The share icon in the app bar is easy to miss; people tapped the enquiry button instead.
            SizedBox(
              width: double.infinity,
              child: OutlinedButton.icon(
                key: const Key('share-property-big'),
                onPressed: share,
                icon: const Icon(Icons.share),
                label: Text(s.shareThis),
              ),
            ),
            if (dealer != null) ...[
              const SizedBox(height: 14),
              Container(
                key: const Key('dealer-note'),
                width: double.infinity,
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(color: Brand.greenSoft, borderRadius: BorderRadius.circular(8)),
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text('${dealer.name}${dealer.verified ? ' ✓ ${s.verifiedDealer}' : ''}', style: const TextStyle(fontWeight: FontWeight.w700, color: Brand.green)),
                  Text(s.dealerNote(dealer.name)),
                ]),
              ),
            ],
            const SizedBox(height: 20),
            Text(s.details, style: Theme.of(context).textTheme.titleLarge),
            const SizedBox(height: 8),
            Container(
              decoration: BoxDecoration(border: Border.all(color: Brand.line), borderRadius: BorderRadius.circular(8)),
              child: Column(children: [
                for (var i = 0; i < facts.length; i++) ...[
                  if (i > 0) const Divider(),
                  Padding(
                    padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
                    child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      SizedBox(width: 120, child: Text(facts[i].$1, style: const TextStyle(color: Brand.inkSoft))),
                      Expanded(child: Text(facts[i].$2, style: const TextStyle(fontWeight: FontWeight.w600))),
                    ]),
                  ),
                ],
              ]),
            ),
            if (p.description(te).isNotEmpty) ...[
              const SizedBox(height: 20),
              Text(s.about, style: Theme.of(context).textTheme.titleLarge),
              const SizedBox(height: 6),
              Text(p.description(te)),
            ],
            if (p.place.lat != null && p.place.lng != null) ...[
              const SizedBox(height: 12),
              OutlinedButton.icon(
                onPressed: () => openMap(p.place.lat!, p.place.lng!),
                icon: const Icon(Icons.map_outlined),
                label: Text(s.openMap),
              ),
            ],
            const SizedBox(height: 20),
            OutlinedButton.icon(
              key: const Key('open-enquiry'),
              onPressed: () => showFormSheet(context, EnquiryForm(propertyId: p.id, refId: refId)),
              icon: const Icon(Icons.edit_note),
              label: Text(s.callMeBack),
            ),
            const SizedBox(height: 10),
            OutlinedButton.icon(
              key: const Key('open-visit'),
              onPressed: () => showFormSheet(context, SiteVisitForm(propertyId: p.id, refId: refId)),
              icon: const Icon(Icons.event_available),
              label: Text(s.bookVisit),
            ),
            if (p.purpose == 'sale') ...[
              const SizedBox(height: 16),
              Card(
                color: Brand.greenSoft,
                child: ListTile(
                  key: const Key('docs-check'),
                  leading: const Icon(Icons.verified_user_outlined, color: Brand.green),
                  title: Text(s.docsCheck, style: const TextStyle(fontWeight: FontWeight.w700)),
                  subtitle: Text(s.docsCheckBody),
                  trailing: const Icon(Icons.chevron_right),
                  onTap: () => showServiceRequestSheet(context, ref, serviceId: 'documents', propertyId: p.id),
                ),
              ),
            ],
          ]),
        ),
      ]),
      bottomNavigationBar: SafeArea(
        child: Container(
          decoration: const BoxDecoration(color: Brand.paper, border: Border(top: BorderSide(color: Brand.line))),
          padding: const EdgeInsets.fromLTRB(12, 10, 12, 10),
          child: Row(children: [
            Expanded(
              child: FilledButton.icon(
                key: const Key('whatsapp-button'),
                style: FilledButton.styleFrom(backgroundColor: Brand.green, padding: const EdgeInsets.symmetric(horizontal: 10)),
                onPressed: () {
                  _logClick(ref, 'whatsapp');
                  final code = p.code ?? '';
                  final link = shareLink(code, ref.read(localeProvider), refId: dealer == null ? null : refId);
                  // A paid dealer's own link goes to the dealer (D7), as on the website.
                  if (dealer != null) {
                    openWhatsAppTo(dealer.phone, s.waMessageDealer(dealer.name, code, title, price, link));
                  } else {
                    openWhatsApp(s.waMessage(code, title, price, link));
                  }
                },
                icon: const Icon(Icons.chat),
                label: FittedBox(fit: BoxFit.scaleDown, child: Text(s.askForDetails)),
              ),
            ),
            const SizedBox(width: 10),
            Expanded(
              child: OutlinedButton.icon(
                style: OutlinedButton.styleFrom(padding: const EdgeInsets.symmetric(horizontal: 10)),
                onPressed: () {
                  _logClick(ref, 'call');
                  dealer != null ? callNumber(dealer.phone) : callOnlineLand();
                },
                icon: const Icon(Icons.call),
                label: FittedBox(fit: BoxFit.scaleDown, child: Text(s.call)),
              ),
            ),
          ]),
        ),
      ),
    );
  }
}

class _Gallery extends ConsumerStatefulWidget {
  const _Gallery({required this.property});
  final Property property;

  @override
  ConsumerState<_Gallery> createState() => _GalleryState();
}

class _GalleryState extends ConsumerState<_Gallery> {
  int _index = 0;

  @override
  Widget build(BuildContext context) {
    final s = ref.watch(stringsProvider);
    final photos = widget.property.photos;
    if (photos.isEmpty || ref.watch(repositoryProvider).isDemo) {
      return AspectRatio(
        aspectRatio: 4 / 3,
        child: Stack(fit: StackFit.expand, children: [
          CategoryArt(category: widget.property.category, iconSize: 72),
          Positioned(
            left: 12,
            bottom: 12,
            child: Chip(label: Text(s.noPhotos)),
          ),
        ]),
      );
    }
    return AspectRatio(
      aspectRatio: 4 / 3,
      child: Stack(fit: StackFit.expand, children: [
        PageView.builder(
          itemCount: photos.length,
          onPageChanged: (i) => setState(() => _index = i),
          itemBuilder: (_, i) => Container(
            color: Brand.ink,
            child: PropertyPhoto(property: widget.property, path: photos[i], fit: BoxFit.contain),
          ),
        ),
        Positioned(
          right: 12,
          bottom: 12,
          child: Container(
            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
            decoration: BoxDecoration(color: Brand.ink.withValues(alpha: 0.75), borderRadius: BorderRadius.circular(20)),
            child: Text(s.photo(_index + 1, photos.length), style: const TextStyle(color: Brand.paper, fontSize: 13)),
          ),
        ),
      ]),
    );
  }
}

/// Counts one view for the owner's stats when the page opens.
class _TrackView extends ConsumerStatefulWidget {
  const _TrackView({required this.propertyId});
  final String propertyId;
  @override
  ConsumerState<_TrackView> createState() => _TrackViewState();
}

class _TrackViewState extends ConsumerState<_TrackView> {
  @override
  void initState() {
    super.initState();
    ref.read(repositoryProvider).track(widget.propertyId, 'view');
  }

  @override
  Widget build(BuildContext context) => const SizedBox.shrink();
}
