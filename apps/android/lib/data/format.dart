import 'catalog.dart';

String _trim(num n) {
  if (n == n.roundToDouble()) return n.toInt().toString();
  return n.toStringAsFixed(2).replaceFirst(RegExp(r'\.?0+$'), '');
}

/// Indian grouping: 1234567 → 12,34,567
String groupIndian(num n) {
  final s = n.round().toString();
  if (s.length <= 3) return s;
  final last3 = s.substring(s.length - 3);
  var rest = s.substring(0, s.length - 3);
  final parts = <String>[];
  while (rest.length > 2) {
    parts.insert(0, rest.substring(rest.length - 2));
    rest = rest.substring(0, rest.length - 2);
  }
  if (rest.isNotEmpty) parts.insert(0, rest);
  return '${parts.join(',')},$last3';
}

/// ₹16 లక్షలు / ₹1.2 crore / ₹9,000
String formatPrice(num rupees, bool te) {
  if (rupees >= 10000000) return te ? '₹${_trim(rupees / 10000000)} కోట్లు' : '₹${_trim(rupees / 10000000)} crore';
  if (rupees >= 100000) return te ? '₹${_trim(rupees / 100000)} లక్షలు' : '₹${_trim(rupees / 100000)} lakh';
  return '₹${groupIndian(rupees)}';
}

/// One-line price for share messages. Rate first, then the total:
/// "₹23 లక్షలు ఎకరానికి, మొత్తం ₹2.19 కోట్లు". Other listings: just the price.
String priceLine({required num price, required num total, required String basis, required String unit, required bool te}) {
  if (basis != 'per-unit') return formatPrice(total, te);
  final per = perUnit[unit]?.label(te) ?? '';
  return '${formatPrice(price, te)} $per, ${te ? 'మొత్తం' : 'total'} ${formatPrice(total, te)}';
}

/// Almost certainly typed wrong ("17" for ₹17 lakh). Keep in step with `priceLooksWrong` in packages/shared.
bool priceLooksWrong({required num price, required String basis, required String unit}) {
  if (basis == 'per-month') return price < 500;
  if (basis == 'per-unit') return price < (const {'acre': 100000, 'gunta': 2500, 'sq-yd': 100, 'sq-ft': 20}[unit] ?? 0);
  return price < 50000;
}

/// Keeps the decimals people actually typed: 9.5 → 9.5, 1150 → 1,150.
/// (Rounding here once showed 9.5 acres as "10 ఎకరాలు".)
String _areaNumber(num n) {
  final parts = _trim(n).split('.');
  return [groupIndian(num.parse(parts[0])), ...parts.skip(1)].join('.');
}

String formatArea(num area, String unit, bool te) {
  final u = byId(areaUnits, unit);
  var label = u?.label(te) ?? unit;
  if (!te && area == 1) label = label.replaceFirst(RegExp(r's$'), '');
  return '${_areaNumber(area)} $label';
}

/// "1000000-2500000" → (1000000, 2500000); "10000000-" → (10000000, null)
(num, num?)? parseBudget(String? key) {
  if (key == null || key.isEmpty) return null;
  final m = RegExp(r'^(\d+)-(\d*)$').firstMatch(key);
  if (m == null) return null;
  final min = num.parse(m.group(1)!);
  final max = m.group(2)!.isEmpty ? null : num.parse(m.group(2)!);
  if (max != null && max <= min) return null;
  return (min, max);
}

/// "98765 43210", "+91 98765-43210", "09876543210" → "9876543210"
String normalizeMobile(String input) {
  final d = input.replaceAll(RegExp(r'\D'), '');
  if (d.length == 12 && d.startsWith('91')) return d.substring(2);
  if (d.length == 11 && d.startsWith('0')) return d.substring(1);
  return d;
}

bool isMobile(String digits) => RegExp(r'^[6-9]\d{9}$').hasMatch(digits);
