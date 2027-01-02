import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';
import 'package:url_launcher/url_launcher.dart';

import '../config.dart';
import '../data/catalog.dart';
import '../data/format.dart';
import '../data/geo.dart';
import '../data/models.dart';
import '../state.dart';
import '../theme.dart';

IconData categoryIcon(String id) => switch (id) {
      'agricultural' => Icons.grass,
      'open-plot' => Icons.crop_square,
      'flat' => Icons.apartment,
      'apartment' => Icons.location_city,
      'villa' => Icons.villa,
      'luxury-home' => Icons.star_outline,
      'commercial' => Icons.storefront,
      'farmhouse' => Icons.cottage,
      'rental' => Icons.vpn_key_outlined,
      _ => Icons.home_outlined,
    };

/// 3D artwork for each category (assets/categories/<id>.webp).
/// Each category tile gets its own soft colour so similar-looking icons are
/// still easy to tell apart: (background, border).
const categoryTints = <String, (Color, Color)>{
  'agricultural': (Color(0xFFE6F4EA), Color(0xFFB7DFC3)),
  'open-plot': (Color(0xFFFFF6D6), Color(0xFFF1DE96)),
  'flat': (Color(0xFFE5EFFD), Color(0xFFB8D0F5)),
  'apartment': (Color(0xFFEEE8FB), Color(0xFFCFC2F0)),
  'villa': (Color(0xFFFFEDE0), Color(0xFFF5C9A6)),
  'luxury-home': (Color(0xFFFBF1D9), Color(0xFFE8CF8A)),
  'commercial': (Color(0xFFE0F4F3), Color(0xFFA8DCD8)),
  'farmhouse': (Color(0xFFEEF5DC), Color(0xFFCADFA0)),
  'rental': (Color(0xFFFCE8EF), Color(0xFFF0BCCD)),
};

const categoryArtIds = {
  'agricultural', 'open-plot', 'flat', 'apartment', 'villa',
  'luxury-home', 'commercial', 'farmhouse', 'rental',
};

class CategoryImage extends StatelessWidget {
  const CategoryImage({super.key, required this.id, this.size = 56});
  final String id;
  final double size;

  @override
  Widget build(BuildContext context) {
    final fallback = Icon(categoryIcon(id), size: size * 0.6, color: id == 'agricultural' ? Brand.green : Brand.blue);
    if (!categoryArtIds.contains(id)) return SizedBox.square(dimension: size, child: Center(child: fallback));
    return Image.asset(
      'assets/categories/$id.webp',
      width: size,
      height: size,
      fit: BoxFit.contain,
      cacheWidth: (size * 3).round(),
      errorBuilder: (_, _, _) => SizedBox.square(dimension: size, child: Center(child: fallback)),
    );
  }
}

/// A label that wraps only between words: if the longest word does not fit
/// the width, the font shrinks until it does (never "Commercia/l").
class TileLabel extends StatelessWidget {
  const TileLabel(this.text, {super.key, this.fontSize = 13, this.minFontSize = 9});
  final String text;
  final double fontSize;
  final double minFontSize;

  @override
  Widget build(BuildContext context) {
    return LayoutBuilder(builder: (context, box) {
      final scaler = MediaQuery.textScalerOf(context);
      var size = fontSize;
      if (box.maxWidth.isFinite) {
        final words = text.split(RegExp(r'\s+'));
        double widest(double fs) {
          var w = 0.0;
          for (final word in words) {
            final tp = TextPainter(
              text: TextSpan(text: word, style: TextStyle(fontSize: fs, fontWeight: FontWeight.w600)),
              textDirection: TextDirection.ltr,
              textScaler: scaler,
              maxLines: 1,
            )..layout();
            if (tp.width > w) w = tp.width;
          }
          return w;
        }
        while (size > minFontSize && widest(size) > box.maxWidth) {
          size -= 0.5;
        }
      }
      return Text(
        text,
        textAlign: TextAlign.center,
        maxLines: 2,
        // visible, not ellipsis: ellipsis clips the box and cuts off the
        // lower half of Telugu conjuncts (ఆస్తులు showed as ఆసులు).
        overflow: TextOverflow.visible,
        style: TextStyle(fontSize: size, fontWeight: FontWeight.w600, height: 1.3),
      );
    });
  }
}

/// Shown instead of a photo until the owner uploads one.
class CategoryArt extends StatelessWidget {
  const CategoryArt({super.key, required this.category, this.iconSize = 48});
  final String category;
  final double iconSize;

  @override
  Widget build(BuildContext context) {
    final land = category == 'agricultural' || category == 'open-plot' || category == 'farmhouse';
    return Container(
      color: land ? Brand.greenSoft : Brand.mist,
      alignment: Alignment.center,
      child: Icon(categoryIcon(category), size: iconSize, color: land ? Brand.green : Brand.blue),
    );
  }
}

class PropertyPhoto extends ConsumerWidget {
  const PropertyPhoto({super.key, required this.property, this.path, this.fit = BoxFit.cover});
  final Property property;
  final String? path;
  final BoxFit fit;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final repo = ref.watch(repositoryProvider);
    final p = path ?? property.coverPath;
    if (p == null || repo.isDemo) return CategoryArt(category: property.category);
    return CachedNetworkImage(
      imageUrl: repo.photoUrl(p),
      fit: fit,
      placeholder: (_, _) => Container(color: Brand.mist),
      errorWidget: (_, _, _) => CategoryArt(category: property.category),
    );
  }
}

class DemoBanner extends ConsumerWidget {
  const DemoBanner({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    if (!ref.watch(repositoryProvider).isDemo) return const SizedBox.shrink();
    return Container(
      width: double.infinity,
      color: const Color(0xFFFDF6EC),
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 6),
      child: Text(ref.watch(stringsProvider).demoBanner, style: const TextStyle(fontSize: 12.5, color: Color(0xFF8A4B08))),
    );
  }
}

class PropertyCard extends ConsumerWidget {
  const PropertyCard({super.key, required this.property, this.distance});
  final Property property;

  /// "Near me": km from the phone; exact = the listing has its own GPS point.
  final (double, bool)? distance;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final s = ref.watch(stringsProvider);
    final te = s.te;
    final p = property;
    final saved = ref.watch(favoritesProvider).any((f) => f.id == p.id);
    final cat = byId(categories, p.category);

    return Card(
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: () => context.push('/property/${p.code}'),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            AspectRatio(
              aspectRatio: 16 / 10,
              child: Stack(
                fit: StackFit.expand,
                children: [
                  PropertyPhoto(property: p),
                  Positioned(
                    left: 10,
                    top: 10,
                    child: Container(
                      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                      decoration: BoxDecoration(color: Brand.paper, borderRadius: BorderRadius.circular(20)),
                      child: Text(p.code ?? '', style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w700, color: Brand.ink)),
                    ),
                  ),
                  if (p.showsVideo)
                    Positioned(
                      left: 10,
                      bottom: 10,
                      child: Container(
                        key: Key('video-badge-${p.id}'),
                        padding: const EdgeInsets.fromLTRB(6, 4, 10, 4),
                        decoration: BoxDecoration(color: Colors.black.withValues(alpha: 0.72), borderRadius: BorderRadius.circular(20)),
                        child: Row(mainAxisSize: MainAxisSize.min, children: [
                          const Icon(Icons.play_circle_fill, color: Colors.white, size: 20),
                          const SizedBox(width: 4),
                          Text(s.videoBadge, style: const TextStyle(color: Colors.white, fontSize: 13, fontWeight: FontWeight.w700)),
                        ]),
                      ),
                    ),
                  Positioned(
                    right: 6,
                    top: 6,
                    child: IconButton.filled(
                      style: IconButton.styleFrom(backgroundColor: Brand.paper, foregroundColor: saved ? Brand.green : Brand.inkSoft),
                      tooltip: saved ? s.saved : s.save,
                      icon: Icon(saved ? Icons.favorite : Icons.favorite_border),
                      onPressed: () => ref.read(favoritesProvider.notifier).toggle(p),
                    ),
                  ),
                ],
              ),
            ),
            Padding(
              padding: const EdgeInsets.fromLTRB(14, 12, 14, 14),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text('${categoryOne[p.category]?.label(te) ?? cat?.label(te) ?? p.category}, ${p.purpose == 'rent' ? s.forRent : s.forSale}',
                      style: const TextStyle(color: Brand.green, fontSize: 13, fontWeight: FontWeight.w600)),
                  const SizedBox(height: 2),
                  Text(p.title(te), style: Theme.of(context).textTheme.titleMedium, maxLines: 2, overflow: TextOverflow.ellipsis),
                  const SizedBox(height: 6),
                  _IconLine(
                    icon: Icons.place_outlined,
                    text: distance == null ? p.place.label(te) : '${p.place.label(te)} · ${formatKm(distance!.$1, distance!.$2, s.km)}',
                    key: distance == null ? null : Key('distance-${p.id}'),
                  ),
                  _IconLine(icon: Icons.square_foot, text: formatArea(p.area, p.areaUnit, te)),
                  const SizedBox(height: 8),
                  PriceBlock(property: p),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _IconLine extends StatelessWidget {
  const _IconLine({required this.icon, required this.text, super.key});
  final IconData icon;
  final String text;

  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.only(top: 2),
        child: Row(children: [
          Icon(icon, size: 17, color: Brand.inkSoft),
          const SizedBox(width: 6),
          Expanded(child: Text(text, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(color: Brand.inkSoft, fontSize: 14))),
        ]),
      );
}

class PriceBlock extends ConsumerWidget {
  const PriceBlock({super.key, required this.property, this.large = false});
  final Property property;
  final bool large;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final s = ref.watch(stringsProvider);
    final p = property;
    // Land is compared by its rate, so "₹23 లక్షలు ఎకరానికి" leads and the total sits below it.
    final byUnit = p.priceBasis == 'per-unit';
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text.rich(TextSpan(children: [
          TextSpan(text: formatPrice(byUnit ? p.price : p.total, s.te), style: TextStyle(fontSize: large ? 28 : 21, fontWeight: FontWeight.w800, color: Brand.ink)),
          if (byUnit) TextSpan(text: ' ${perUnit[p.areaUnit]?.label(s.te) ?? ''}', style: TextStyle(fontSize: large ? 18 : 15, fontWeight: FontWeight.w600, color: Brand.ink)),
          if (p.priceBasis == 'per-month') TextSpan(text: '  ${s.perMonth}', style: const TextStyle(fontSize: 14, color: Brand.inkSoft)),
        ])),
        if (byUnit)
          Text('${s.total}: ${formatPrice(p.total, s.te)}', style: const TextStyle(color: Brand.inkSoft, fontSize: 13.5)),
      ],
    );
  }
}

// ---------- outside apps ----------

Uri whatsappUri([String? message]) =>
    Uri.parse('https://wa.me/${AppConfig.whatsapp}${message == null ? '' : '?text=${Uri.encodeComponent(message)}'}');

Future<void> openWhatsApp([String? message]) => launchUrl(whatsappUri(message), mode: LaunchMode.externalApplication);
Future<void> openWhatsAppTo(String phone10, String message) =>
    launchUrl(Uri.parse('https://wa.me/91$phone10?text=${Uri.encodeComponent(message)}'), mode: LaunchMode.externalApplication);
Future<void> callNumber(String phone10) => launchUrl(Uri.parse('tel:+91$phone10'));
Future<void> callOnlineLand() => launchUrl(Uri.parse('tel:+${AppConfig.whatsapp}'));
Future<void> openMap(double lat, double lng) =>
    launchUrl(Uri.parse('https://www.google.com/maps/search/?api=1&query=$lat,$lng'), mode: LaunchMode.externalApplication);

void showSnack(BuildContext context, String text) {
  ScaffoldMessenger.of(context)
    ..hideCurrentSnackBar()
    ..showSnackBar(SnackBar(content: Text(text)));
}

/// Opens WhatsApp with a ready message and link (the user picks the chat or group).
Future<void> shareOnWhatsApp(String text, String link) =>
    launchUrl(Uri.parse('https://wa.me/?text=${Uri.encodeComponent('$text\n$link')}'), mode: LaunchMode.externalApplication);

/// dd/mm/yyyy
String shortDate(DateTime d) => '${d.day.toString().padLeft(2, '0')}/${d.month.toString().padLeft(2, '0')}/${d.year}';
