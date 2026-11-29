// File: packages/shared/src/bill-calc.test.ts
import { describe, expect, it } from 'vitest';
import {
  calculateBill,
  calculateMemberItemLines,
  sumItemPrices,
  type CalcAttendee,
  type CalcItem,
  applyCharges,
  billGrandTotal,
  sumExemptPrices,
} from './bill-calc';

const attendees: CalcAttendee[] = [
  { memberId: 'm1', drinkChoice: 'LIQUOR' },
  { memberId: 'm2', drinkChoice: 'LIQUOR' },
  { memberId: 'm3', drinkChoice: 'BEER' },
  { memberId: 'm4', drinkChoice: 'NONE' },
];

// helper: spread defaults so tests stay readable
function item(partial: Partial<CalcItem> & Pick<CalcItem, 'id' | 'price' | 'itemType'>): CalcItem {
  return { extraMemberIds: [], ...partial };
}

describe('calculateBill', () => {
  it('splits SHARED items equally across all attendees', () => {
    const { shares } = calculateBill([item({ id: 'i1', price: 400, itemType: 'SHARED' })], attendees);
    for (const s of shares) expect(s.sharedAmount).toBe(100);
  });

  it('NONE drinker pays only for SHARED items by default', () => {
    const items: CalcItem[] = [
      item({ id: 'i1', price: 400, itemType: 'SHARED' }),
      item({ id: 'i2', price: 600, itemType: 'LIQUOR' }),
      item({ id: 'i3', price: 200, itemType: 'BEER' }),
    ];
    const { shares } = calculateBill(items, attendees);
    const none = shares.find((s) => s.memberId === 'm4');
    expect(none?.sharedAmount).toBe(100);
    expect(none?.drinkAmount).toBe(0);
    expect(none?.mixerAmount).toBe(0);
    expect(none?.amount).toBe(100);
  });

  it('LIQUOR items split only among liquor drinkers (default)', () => {
    const { shares } = calculateBill([item({ id: 'i1', price: 600, itemType: 'LIQUOR' })], attendees);
    expect(shares.find((s) => s.memberId === 'm1')?.drinkAmount).toBe(300);
    expect(shares.find((s) => s.memberId === 'm2')?.drinkAmount).toBe(300);
    expect(shares.find((s) => s.memberId === 'm3')?.drinkAmount).toBe(0);
    expect(shares.find((s) => s.memberId === 'm4')?.drinkAmount).toBe(0);
  });

  it('MIXER default = liquor drinkers + non-drinkers (not beer)', () => {
    // m1, m2 (LIQUOR) + m4 (NONE) = 3 eligible; m3 (BEER) excluded
    const { shares } = calculateBill([item({ id: 'i1', price: 180, itemType: 'MIXER' })], attendees);
    expect(shares.find((s) => s.memberId === 'm1')?.mixerAmount).toBe(60);
    expect(shares.find((s) => s.memberId === 'm2')?.mixerAmount).toBe(60);
    expect(shares.find((s) => s.memberId === 'm3')?.mixerAmount).toBe(0);
    expect(shares.find((s) => s.memberId === 'm4')?.mixerAmount).toBe(60);
  });

  it('extraMemberIds adds a beer drinker to a MIXER item', () => {
    // Pull m3 (BEER) into the mixer split → 4 eligible
    const { shares } = calculateBill(
      [item({ id: 'i1', price: 200, itemType: 'MIXER', extraMemberIds: ['m3'] })],
      attendees,
    );
    expect(shares.find((s) => s.memberId === 'm3')?.mixerAmount).toBe(50);
    expect(shares.find((s) => s.memberId === 'm1')?.mixerAmount).toBe(50);
  });

  it('extraMemberIds can cross types — beer drinker added to a LIQUOR item', () => {
    // Default LIQUOR: m1, m2. Add m3 (BEER) → 3 eligible.
    const { shares } = calculateBill(
      [item({ id: 'i1', price: 300, itemType: 'LIQUOR', extraMemberIds: ['m3'] })],
      attendees,
    );
    expect(shares.find((s) => s.memberId === 'm3')?.drinkAmount).toBe(100);
    expect(shares.find((s) => s.memberId === 'm1')?.drinkAmount).toBe(100);
  });

  it('extraMemberIds is a UNION — duplicates ignored, base members not double-counted', () => {
    // m1 is already in LIQUOR default; adding to extras should not double their charge.
    const { shares } = calculateBill(
      [item({ id: 'i1', price: 200, itemType: 'LIQUOR', extraMemberIds: ['m1', 'm2'] })],
      attendees,
    );
    expect(shares.find((s) => s.memberId === 'm1')?.drinkAmount).toBe(100);
    expect(shares.find((s) => s.memberId === 'm2')?.drinkAmount).toBe(100);
  });

  it('SHARED items: extras have no extra effect (everyone already in)', () => {
    const { shares } = calculateBill(
      [item({ id: 'i1', price: 400, itemType: 'SHARED', extraMemberIds: ['m1'] })],
      attendees,
    );
    for (const s of shares) expect(s.sharedAmount).toBe(100);
  });

  it('rounds UP (ceil) — collector favored', () => {
    const three: CalcAttendee[] = [
      { memberId: 'a', drinkChoice: 'LIQUOR' },
      { memberId: 'b', drinkChoice: 'LIQUOR' },
      { memberId: 'c', drinkChoice: 'LIQUOR' },
    ];
    const { shares, total } = calculateBill([item({ id: 'i1', price: 100, itemType: 'SHARED' })], three);
    for (const s of shares) expect(s.sharedAmount).toBe(34);
    expect(total).toBe(102);
  });

  it('emits NO_ELIGIBLE_LIQUOR warning when no one qualifies and no extras', () => {
    const noLiquor: CalcAttendee[] = [
      { memberId: 'a', drinkChoice: 'BEER' },
      { memberId: 'b', drinkChoice: 'NONE' },
    ];
    const { warnings, total } = calculateBill(
      [item({ id: 'i1', price: 500, itemType: 'LIQUOR' }), item({ id: 'i2', price: 100, itemType: 'SHARED' })],
      noLiquor,
    );
    expect(warnings).toContain('NO_ELIGIBLE_LIQUOR:i1');
    expect(total).toBe(100);
  });

  it('extras can rescue an item that would otherwise have no eligible (e.g. no liquor drinkers)', () => {
    const noLiquor: CalcAttendee[] = [
      { memberId: 'a', drinkChoice: 'BEER' },
      { memberId: 'b', drinkChoice: 'NONE' },
    ];
    const { shares, warnings } = calculateBill(
      [item({ id: 'i1', price: 100, itemType: 'LIQUOR', extraMemberIds: ['a'] })],
      noLiquor,
    );
    expect(warnings).not.toContain('NO_ELIGIBLE_LIQUOR:i1');
    expect(shares.find((s) => s.memberId === 'a')?.drinkAmount).toBe(100);
  });

  it('emits NO_ATTENDEES when attendee list empty', () => {
    const { shares, warnings, total } = calculateBill(
      [item({ id: 'i1', price: 100, itemType: 'SHARED' })],
      [],
    );
    expect(shares).toEqual([]);
    expect(warnings).toContain('NO_ATTENDEES');
    expect(total).toBe(0);
  });

  it('throws on negative price', () => {
    expect(() => calculateBill([item({ id: 'i1', price: -5, itemType: 'SHARED' })], attendees)).toThrow(
      /Invalid item price/,
    );
  });

  it('throws on non-integer price', () => {
    expect(() => calculateBill([item({ id: 'i1', price: 100.5, itemType: 'SHARED' })], attendees)).toThrow(
      /Invalid item price/,
    );
  });

  it('ignores zero-price items', () => {
    const { shares, total } = calculateBill([item({ id: 'i1', price: 0, itemType: 'SHARED' })], attendees);
    for (const s of shares) expect(s.amount).toBe(0);
    expect(total).toBe(0);
  });

  it('full integration: shared + liquor + beer + mixer with realistic extras', () => {
    // 4 attendees: m1, m2 LIQUOR; m3 BEER; m4 NONE
    // Items:
    //   food 1200 SHARED                        → ceil(1200/4)=300 each
    //   whisky 700 LIQUOR                       → ceil(700/2)=350 for m1, m2
    //   beer 360 BEER                           → 360 for m3
    //   soda 180 MIXER + extras=[m3]            → m1,m2,m4 (default) + m3 each ceil(180/4)=45
    const items: CalcItem[] = [
      item({ id: 'food', price: 1200, itemType: 'SHARED' }),
      item({ id: 'whisky', price: 700, itemType: 'LIQUOR' }),
      item({ id: 'beer', price: 360, itemType: 'BEER' }),
      item({ id: 'soda', price: 180, itemType: 'MIXER', extraMemberIds: ['m3'] }),
    ];
    const { shares } = calculateBill(items, attendees);
    const m1 = shares.find((s) => s.memberId === 'm1')!;
    const m2 = shares.find((s) => s.memberId === 'm2')!;
    const m3 = shares.find((s) => s.memberId === 'm3')!;
    const m4 = shares.find((s) => s.memberId === 'm4')!;

    expect(m1.amount).toBe(300 + 350 + 45);
    expect(m2.amount).toBe(300 + 350 + 45);
    expect(m3.amount).toBe(300 + 360 + 45);
    expect(m4.amount).toBe(300 + 45);
  });
});

describe('calculateMemberItemLines', () => {
  const items: CalcItem[] = [
    item({ id: 'food', price: 400, itemType: 'SHARED' }),
    item({ id: 'liquor', price: 600, itemType: 'LIQUOR' }),
    item({ id: 'beer', price: 200, itemType: 'BEER' }),
    item({ id: 'mixer', price: 120, itemType: 'MIXER' }),
  ];

  it('lists only items the member pays into', () => {
    // m3 = BEER drinker → SHARED (all) + BEER only — no liquor, no mixer.
    const lines = calculateMemberItemLines(items, attendees, 'm3');
    const ids = lines.map((l) => l.itemId).sort();
    expect(ids).toEqual(['beer', 'food']);
  });

  it('each line is the member share = ceil(price / eligible)', () => {
    const lines = calculateMemberItemLines(items, attendees, 'm3');
    expect(lines.find((l) => l.itemId === 'food')?.amount).toBe(100); // 400/4
    expect(lines.find((l) => l.itemId === 'beer')?.amount).toBe(200); // 200/1
    expect(lines.find((l) => l.itemId === 'mixer')).toBeUndefined(); // beer drinkers skip mixers
    const none = calculateMemberItemLines(items, attendees, 'm4'); // non-drinker
    expect(none.find((l) => l.itemId === 'mixer')?.amount).toBe(40); // 120/3 (m1, m2, m4)
  });

  it('tags each line with its display bucket', () => {
    const lines = calculateMemberItemLines(items, attendees, 'm1'); // LIQUOR drinker
    expect(lines.find((l) => l.itemId === 'food')?.bucket).toBe('shared');
    expect(lines.find((l) => l.itemId === 'liquor')?.bucket).toBe('drink');
    expect(lines.find((l) => l.itemId === 'mixer')?.bucket).toBe('mixer');
  });

  it('CUSTOM items land in the shared bucket and only for chosen members', () => {
    const custom = [item({ id: 'c1', price: 90, itemType: 'CUSTOM', customMemberIds: ['m2'] })];
    expect(calculateMemberItemLines(custom, attendees, 'm2')).toEqual([
      { itemId: 'c1', bucket: 'shared', amount: 90, chargesExempt: false },
    ]);
    expect(calculateMemberItemLines(custom, attendees, 'm1')).toEqual([]);
  });

  it('line amounts sum exactly to the member bucket totals from calculateBill', () => {
    const { shares } = calculateBill(items, attendees);
    for (const a of attendees) {
      const lines = calculateMemberItemLines(items, attendees, a.memberId);
      const share = shares.find((s) => s.memberId === a.memberId)!;
      const sum = (b: string) =>
        lines.filter((l) => l.bucket === b).reduce((t, l) => t + l.amount, 0);
      expect(sum('shared')).toBe(share.sharedAmount);
      expect(sum('drink')).toBe(share.drinkAmount);
      expect(sum('mixer')).toBe(share.mixerAmount);
    }
  });

  it('skips zero-price items', () => {
    const lines = calculateMemberItemLines(
      [item({ id: 'free', price: 0, itemType: 'SHARED' })],
      attendees,
      'm1',
    );
    expect(lines).toEqual([]);
  });
});

describe('sumItemPrices', () => {
  it('sums prices', () => {
    expect(
      sumItemPrices([
        { id: 'a', price: 100, itemType: 'SHARED', extraMemberIds: [] },
        { id: 'b', price: 50, itemType: 'BEER', extraMemberIds: [] },
      ]),
    ).toBe(150);
  });
});

describe('service charge and VAT', () => {
  it('applies Thai-receipt style: service on subtotal, VAT on subtotal + service', () => {
    // 400 → +10% = 440 → +7% = 470.8 → 471
    expect(applyCharges(400, { serviceChargePercent: 10, vatPercent: 7 })).toEqual({ serviceAmount: 40, vatAmount: 31, total: 471 });
  });

  it('service only / VAT only / none', () => {
    expect(applyCharges(496, { serviceChargePercent: 10 })).toEqual({ serviceAmount: 50, vatAmount: 0, total: 546 }); // 545.6
    expect(applyCharges(100, { vatPercent: 7 })).toEqual({ serviceAmount: 0, vatAmount: 7, total: 107 });
    expect(applyCharges(250)).toEqual({ serviceAmount: 0, vatAmount: 0, total: 250 });
    expect(applyCharges(0, { serviceChargePercent: 10, vatPercent: 7 })).toEqual({ serviceAmount: 0, vatAmount: 0, total: 0 });
  });

  it('charges each person in proportion to their own subtotal', () => {
    const charges = { serviceChargePercent: 10, vatPercent: 7 };
    const { shares, total } = calculateBill(
      [item({ id: 'food', price: 400, itemType: 'SHARED' }), item({ id: 'whisky', price: 1000, itemType: 'LIQUOR' })],
      attendees, // m1, m2 LIQUOR; m3 BEER; m4 NONE
      charges,
    );
    const m1 = shares.find((s) => s.memberId === 'm1')!; // 100 + 500 = 600 → 706.2 → 707
    const m4 = shares.find((s) => s.memberId === 'm4')!; // 100 → 117.7 → 118
    expect(m1).toMatchObject({ sharedAmount: 100, drinkAmount: 500, serviceAmount: 60, vatAmount: 47, amount: 707 });
    expect(m4).toMatchObject({ sharedAmount: 100, drinkAmount: 0, serviceAmount: 10, vatAmount: 8, amount: 118 });
    for (const s of shares) {
      expect(s.amount).toBe(s.sharedAmount + s.drinkAmount + s.mixerAmount + s.serviceAmount + s.vatAmount);
    }
    // Collected never falls short of what the restaurant charges.
    expect(total).toBeGreaterThanOrEqual(billGrandTotal(1400, charges)); // 1647.8 → 1648
  });

  it('billGrandTotal matches the receipt', () => {
    // From a real receipt: items 31,260 · service 10% 3,126 · VAT 7% 2,407 → 36,793
    expect(billGrandTotal(31260, { serviceChargePercent: 10, vatPercent: 7 })).toBe(36793);
  });
});

describe('items bought outside the venue', () => {
  const charges = { serviceChargePercent: 10, vatPercent: 7 };

  it('are split as usual but carry no service charge / VAT', () => {
    const { shares } = calculateBill(
      [
        item({ id: 'food', price: 400, itemType: 'SHARED' }), // 100 each
        item({ id: 'cake', price: 800, itemType: 'SHARED', chargesExempt: true }), // 200 each, no %
      ],
      attendees,
      charges,
    );
    const m4 = shares.find((s) => s.memberId === 'm4')!;
    // charges only on 100: 100 → 117.7 → 118; plus cake 200 → 318
    expect(m4).toMatchObject({ sharedAmount: 300, serviceAmount: 10, vatAmount: 8, amount: 318 });
  });

  it('billGrandTotal leaves the exempt part out of the %', () => {
    expect(billGrandTotal(1200, charges, 800)).toBe(Math.round(400 * 1.1 * 1.07) + 800); // 471 + 800
    expect(sumExemptPrices([item({ id: 'a', price: 50, itemType: 'SHARED', chargesExempt: true }), item({ id: 'b', price: 70, itemType: 'SHARED' })])).toBe(50);
  });

  it('member item lines say which items are exempt', () => {
    const lines = calculateMemberItemLines([item({ id: 'cake', price: 800, itemType: 'SHARED', chargesExempt: true })], attendees, 'm1');
    expect(lines[0]).toMatchObject({ itemId: 'cake', chargesExempt: true });
  });
});
