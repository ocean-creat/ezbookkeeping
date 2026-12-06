export interface FamilyBill {
    merchant: string;
    date: string;
    time: string;
    cents: number | null;
    kind: 'expense' | 'income' | 'manual' | '';
    category: string;
}

const datePattern = /(?:(\d{4})[年/.-]\s*)?(\d{1,2})[月/.-]\s*(\d{1,2})(?:日|号)?/;
const timePattern = /\b(\d{1,2}):(\d{2})(?::(\d{2}))?\b/;
const amountPattern = /^([+\-−]?)\s*[¥￥]?\s*([+\-−]?)\s*(\d{1,3}(?:,\d{3})+|\d+)\.(\d{2})\s*(?:元)?$/;

export function familyBillCents(amount: string): number | null {
    const match = amount.normalize('NFKC').trim().match(amountPattern);
    if (!match) {
        return null;
    }
    const cents = Number(match[3]?.replaceAll(',', '')) * 100 + Number(match[4]);
    return Number.isSafeInteger(cents) && cents > 0 ? cents : null;
}

export function familyBillTimestamp(date: string, time: string): number | null {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
    const clock = /^(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(time);
    if (!match || !clock || Number(clock[1]) > 23 || Number(clock[2]) > 59 || Number(clock[3] || 0) > 59) {
        return null;
    }
    const midnight = new Date(`${date}T00:00:00Z`);
    if (!Number.isFinite(midnight.valueOf()) || midnight.toISOString().slice(0, 10) !== date) {
        return null;
    }
    const timeValue = Date.parse(`${date}T${clock[1]}:${clock[2]}:${clock[3] || '00'}+08:00`) / 1000;
    return timeValue > 0 ? timeValue : null;
}

export function familyBillCategory(merchant: string): string {
    if (/加油|油站|石化|石油/.test(merchant)) return '加油';
    if (/奶粉|尿布|纸尿裤|母婴|婴儿/.test(merchant)) return '新生儿';
    if (/餐厅|餐饮|早餐|小吃|咖啡|奶茶|外卖|面馆|饭店/.test(merchant)) return '餐饮';
    if (/地铁|公交|停车|打车/.test(merchant)) return '交通';
    return '';
}

export function parseFamilyBillText(text: string): FamilyBill[] {
    const normalized = text.normalize('NFKC').replace(/\r/g, '')
        .replace(/(?<=\p{Script=Han})[ \t]+(?=\p{Script=Han})/gu, '')
        .replace(/(?<=\d)[ \t]+(?=[年月日号])/g, '');
    const headerYears = [...normalized.matchAll(/^\s*(\d{4})年(?:\s*\d{1,2}月)?\s*$/gm)].map(match => match[1]);
    const year = new Set(headerYears).size === 1 ? headerYears[0] : undefined;
    const rows: FamilyBill[] = [];
    let block: string[] = [];
    for (const line of normalized.split('\n').map(line => line.trim()).filter(Boolean)) {
        if (/^\d{4}年(?:\s*\d{1,2}月)?$/.test(line)) continue;
        block.push(line);
        if (timePattern.test(line) && block.some(line => familyBillCents(line.replace(/^金额[:：]?\s*/, '')) !== null)) {
            rows.push(parseBlock(block, year));
            block = [];
        }
    }
    if (block.some(line => familyBillCents(line.replace(/^金额[:：]?\s*/, '')) !== null)) {
        rows.push(parseBlock(block, year));
    }
    return rows;
}

function parseBlock(lines: string[], year?: string): FamilyBill {
    const joined = lines.join('\n');
    const dateLine = lines.find(line => timePattern.test(line))?.replace(timePattern, '') || '';
    const day = dateLine.match(datePattern) ?? lines.filter(line => familyBillCents(line) === null)
        .map(line => line.match(datePattern)).find(Boolean);
    const clock = joined.match(timePattern);
    const chosenYear = day?.[1] || year;
    const date = day && chosenYear ? `${chosenYear}-${day[2]?.padStart(2, '0')}-${day[3]?.padStart(2, '0')}` : '';
    const time = clock ? `${clock[1]?.padStart(2, '0')}:${clock[2]}${clock[3] ? ':' + clock[3] : ''}` : '';
    const amounts = lines.map(line => line.replace(/^金额[:：]?\s*/, '')).filter(line => familyBillCents(line) !== null);
    const amount = amounts.length === 1 ? amounts[0] ?? '' : '';
    const explicitMerchant = lines.find(line => /^(?:商户|商家|交易对方|收款方)[:：]/.test(line));
    const merchant = (explicitMerchant?.split(/[:：]/).slice(1).join(':') || [...lines].reverse().find(line =>
        !datePattern.test(line) && !timePattern.test(line) && !amounts.includes(line.replace(/^金额[:：]?\s*/, '')) &&
        !/^(?:账单|微信支付|支付宝|支出|收入|支付成功|交易成功|交易时间|支付时间|当前状态|商品说明)/.test(line)) || '').trim();
    const kind = /退款|转账|充值|提现|红包|理财/.test(joined) ? 'manual' :
        /收入/.test(joined) || /^(?:¥\s*)?\+/.test(amount) ? 'income' :
            /支出|消费|支付成功/.test(joined) || /^[-−]|^¥\s*[-−]/.test(amount) ? 'expense' : '';
    return { merchant, date, time, cents: familyBillCents(amount), kind, category: familyBillCategory(merchant) };
}
