import { describe, expect, it } from 'vitest';
import { familyBillCents, familyBillTimestamp, parseFamilyBillText } from '@/lib/family_bill.ts';

describe('family screenshot bills', () => {
    it('uses a visible WeChat year and parses a signed expense', () => {
        expect(parseFamilyBillText('微 信 支 付\n2026 年 12 月\n虚构 餐饮 店\n-38.50\n\n12 月 05 日 18:35')).toEqual([
            { merchant: '虚构餐饮店', date: '2026-12-05', time: '18:35', cents: 3850, kind: 'expense', category: '餐饮' }
        ]);
    });

    it('reads a full Alipay date and seconds', () => {
        expect(parseFamilyBillText('支付宝\n商家：虚构加油站\n支出\n￥326.80\n2026-11-28 08:42:36')[0]).toEqual(
            { merchant: '虚构加油站', date: '2026-11-28', time: '08:42:36', cents: 32680, kind: 'expense', category: '加油' }
        );
    });

    it('requires the year rather than using the device year', () => {
        expect(parseFamilyBillText('虚构商店\n-15.00\n12月31日 23:40')[0]?.date).toBe('');
        expect(parseFamilyBillText('2026年12月\n2027年1月\n虚构商店\n-15.00\n12月31日 23:40')[0]?.date).toBe('');
    });

    it('keeps refunds and transfers out of bulk expense recording', () => {
        expect(parseFamilyBillText('虚构退款\n+38.50\n2026-12-05 18:35')[0]?.kind).toBe('manual');
        expect(parseFamilyBillText('转账\n-38.50\n2026-12-05 18:35')[0]?.kind).toBe('manual');
        expect(parseFamilyBillText('虚构工资\n+38.50\n2026-12-05 18:35')[0]?.kind).toBe('income');
        expect(parseFamilyBillText('虚构商店\n38.50\n2026-12-05 18:35')[0]?.kind).toBe('');
    });

    it('reads more than one transaction in a screenshot', () => {
        expect(parseFamilyBillText('2026年12月\n虚构餐饮店\n-38.50\n12月05日 18:35\n虚构母婴店\n-38.50\n12月06日 09:20')
            .map(bill => [bill.merchant, bill.cents, bill.category])).toEqual([
            ['虚构餐饮店', 3850, '餐饮'], ['虚构母婴店', 3850, '新生儿']
        ]);
    });

    it('validates dates and computes China time regardless of the device', () => {
        expect(familyBillTimestamp('2026-11-28', '08:42:36')).toBe(Date.parse('2026-11-28T00:42:36Z') / 1000);
        expect(familyBillTimestamp('2026-02-30', '08:42')).toBeNull();
        expect(familyBillTimestamp('2026-11-28', '24:00')).toBeNull();
        expect(familyBillCents('￥1,236.80')).toBe(123680);
        expect(familyBillCents('12,36.80')).toBeNull();
    });
});
