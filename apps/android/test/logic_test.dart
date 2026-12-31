import 'package:flutter_test/flutter_test.dart';
import 'package:onlineland/data/demo_repository.dart';
import 'package:onlineland/data/filters.dart';
import 'package:onlineland/data/format.dart';
import 'package:onlineland/data/models.dart';
import 'package:onlineland/l10n.dart';

void main() {
  group('format', () {
    test('prices in lakh and crore, Telugu and English', () {
      expect(formatPrice(7000000, true), '₹70 లక్షలు');
      expect(formatPrice(12000000, true), '₹1.2 కోట్లు');
      expect(formatPrice(1600000, false), '₹16 lakh');
      expect(formatPrice(9000, true), '₹9,000');
      expect(groupIndian(1234567), '12,34,567');
    });
    test('share price: per-acre rate first, then the total', () {
      expect(priceLine(price: 2300000, total: 21850000, basis: 'per-unit', unit: 'acre', te: true), startsWith('₹23 లక్షలు ఎకరానికి, మొత్తం ₹2.1'));
      expect(priceLine(price: 1400000, total: 7000000, basis: 'per-unit', unit: 'acre', te: false), '₹14 lakh per acre, total ₹70 lakh');
      expect(priceLine(price: 7000000, total: 7000000, basis: 'total', unit: 'acre', te: true), '₹70 లక్షలు');
    });
    test('enquiry message carries the price and the link', () {
      final m = const S(true).waMessage('OL-1003', 'కెనాల్ వాటర్', '₹23 లక్షలు ఎకరానికి', shareLink('OL-1003', 'te'));
      expect(m, endsWith('ధర: ₹23 లక్షలు ఎకరానికి\nhttps://onlineland.in/te/properties/OL-1003'));
    });
    test('prices that look mistyped', () {
      expect(priceLooksWrong(price: 17, basis: 'per-unit', unit: 'acre'), isTrue);
      expect(priceLooksWrong(price: 1700000, basis: 'per-unit', unit: 'acre'), isFalse);
      expect(priceLooksWrong(price: 8000, basis: 'per-month', unit: 'sq-ft'), isFalse);
      expect(priceLooksWrong(price: 45, basis: 'total', unit: 'sq-yd'), isTrue);
    });
    test('areas', () {
      expect(formatArea(5, 'acre', true), '5 ఎకరాలు');
      expect(formatArea(1, 'acre', false), '1 Acre');
      expect(formatArea(9.5, 'acre', true), '9.5 ఎకరాలు');
      expect(formatArea(2.25, 'acre', false), '2.25 Acres');
      expect(formatArea(1150.5, 'sq-yd', false), startsWith('1,150.5 '));
      expect(formatArea(1150, 'sq-ft', false), '1,150 Sq. ft');
    });
    test('mobile numbers', () {
      expect(normalizeMobile('+91 98765-43210'), '9876543210');
      expect(normalizeMobile('09876543210'), '9876543210');
      expect(isMobile('9876543210'), isTrue);
      expect(isMobile('1234567890'), isFalse);
      expect(isMobile('98765'), isFalse);
    });
    test('budgets', () {
      expect(parseBudget('1000000-2500000'), (1000000, 2500000));
      expect(parseBudget('10000000-'), (10000000, null));
      expect(parseBudget('9-1'), isNull);
    });
  });

  group('filters (same results as the website)', () {
    late List<Property> all;
    setUp(() async => all = await DemoRepository(now: DateTime(2026, 11, 17)).approvedProperties());
    List<String?> codes(Filters f) => applyFilters(all, f).map((p) => p.code).toList();

    test('sale listings, featured first', () {
      final r = codes(const Filters());
      expect(r.length, 9);
      expect(r.first, 'OL-1001');
    });
    test('type + district + mandal + budget', () {
      expect(codes(const Filters(type: 'agricultural', district: 'narayanpet')).length, 3);
      expect(codes(const Filters(type: 'agricultural', district: 'narayanpet', mandal: 'makthal')), ['OL-1001']);
      expect(codes(const Filters(type: 'agricultural', district: 'narayanpet', budget: '1000000-2500000')), ['OL-1004']);
      expect(codes(const Filters(purpose: 'rent')), ['OL-1008']);
    });
    test('sort by price', () {
      expect(codes(const Filters(district: 'narayanpet', sort: 'price-asc')).first, 'OL-1010');
      expect(codes(const Filters(sort: 'price-desc')).first, 'OL-1007');
    });
    test('changing district clears a mandal from another district; changing purpose clears budget', () {
      const f = Filters(district: 'narayanpet', mandal: 'makthal', budget: '0-1000000');
      expect(f.copyWith(district: () => 'hyderabad').mandal, isNull);
      expect(f.copyWith(purpose: 'rent').budget, isNull);
    });
    test('place labels do not repeat the mandal', () {
      const p = Place(district: 'narayanpet', mandal: 'makthal', village: 'Makthal');
      expect(p.label(true), 'మక్తల్, నారాయణపేట');
      expect(const Place(district: 'narayanpet', mandal: 'makthal', village: 'Makthal town').label(false), 'Makthal town, Makthal, Narayanpet');
    });
  });
}
