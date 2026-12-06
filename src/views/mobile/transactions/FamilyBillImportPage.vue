<template>
    <f7-page>
        <f7-navbar title="截图批量记账" back-link="返回" />
        <f7-block strong>
            <label>
                选择微信或支付宝截图（每批最多 10 张）
                <input type="file" accept="image/*" multiple :disabled="busy || rows.length > 0" @change="recognize" />
            </label>
            <p aria-live="polite">{{ status }}</p>
            <p>图片在本机识别。核对金额和北京时间后再保存；退款和转账请手动登记。</p>
            <label>
                入账账户
                <select v-model="accountId" :disabled="busy">
                    <option value="">请选择人民币账户</option>
                    <option v-for="account in accounts" :key="account.id" :value="account.id">{{ account.name }}</option>
                </select>
            </label>
        </f7-block>
        <f7-block v-for="(row, index) in rows" :key="index" strong>
            <label>
                <input v-model="row.selected" type="checkbox" :disabled="busy || row.kind === 'manual'" />
                保存这笔账单
            </label>
            <div class="family-bill-fields">
                <label>商户 <input v-model.trim="row.merchant" maxlength="120" :disabled="busy" /></label>
                <label>日期 <input v-model="row.date" type="date" :disabled="busy" /></label>
                <label>时间 <input v-model="row.time" type="time" step="1" :disabled="busy" /></label>
                <label>金额（元） <input v-model.trim="row.amount" inputmode="decimal" :disabled="busy" /></label>
                <label>
                    收支
                    <select v-model="row.kind" :disabled="busy || row.kind === 'manual'" @change="row.categoryId = ''">
                        <option value="">请选择</option>
                        <option value="expense">支出</option>
                        <option value="income">收入</option>
                        <option v-if="row.kind === 'manual'" value="manual">请手动记账</option>
                    </select>
                </label>
                <label>
                    分类
                    <select v-model="row.categoryId" :disabled="busy || !row.kind || row.kind === 'manual'">
                        <option value="">请选择分类</option>
                        <option v-for="category in categoriesFor(row.kind)" :key="category.id" :value="category.id">{{ category.name }}</option>
                    </select>
                </label>
            </div>
            <p v-if="row.duplicate">可能重复。请核对后决定是否仍要入账。</p>
            <p v-if="row.source"><small>{{ row.source }}</small></p>
        </f7-block>
        <f7-block v-if="rows.length" strong>
            <label v-if="duplicateReview">
                <input v-model="confirmDuplicates" type="checkbox" :disabled="busy" />
                仍保存所选的疑似重复账单
            </label>
            <f7-button fill :disabled="busy || !ready" @click="save">核对并保存所选账单</f7-button>
            <f7-button :disabled="busy" @click="clear">清空预览</f7-button>
        </f7-block>
    </f7-page>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { CategoryType } from '@/core/category.ts';
import { TransactionType } from '@/core/transaction.ts';
import { Transaction, type TransactionInfoResponse } from '@/models/transaction.ts';
import { familyBillCents, familyBillTimestamp, parseFamilyBillText, type FamilyBill } from '@/lib/family_bill.ts';
import services from '@/lib/services.ts';
import { useAccountsStore } from '@/stores/account.ts';
import { useTransactionCategoriesStore } from '@/stores/transactionCategory.ts';
import { useTransactionsStore } from '@/stores/transaction.ts';

interface BillRow extends FamilyBill {
    source: string;
    amount: string;
    categoryId: string;
    selected: boolean;
    duplicate: boolean;
}

const accountsStore = useAccountsStore();
const categoriesStore = useTransactionCategoriesStore();
const transactionsStore = useTransactionsStore();
const accounts = computed(() => accountsStore.allVisiblePlainAccounts.filter(account => account.currency === 'CNY'));
const accountId = ref('');
const rows = ref<BillRow[]>([]);
const status = ref('');
const busy = ref(false);
const ready = ref(false);
const confirmDuplicates = ref(false);
const duplicateReview = ref('');
const inputSignature = computed(() => JSON.stringify([accountId.value, rows.value.map(row =>
    [row.selected, row.merchant, row.date, row.time, row.amount, row.kind, row.categoryId])]));

watch(inputSignature, () => {
    confirmDuplicates.value = false;
    duplicateReview.value = '';
    for (const row of rows.value) row.duplicate = false;
}, { flush: 'sync' });

onMounted(async () => {
    try {
        await Promise.all([accountsStore.loadAllAccounts({ force: false }), categoriesStore.loadAllCategories({})]);
        ready.value = true;
        if (!accounts.value.length) status.value = '请先创建一个人民币账户，再返回此页。';
    } catch {
        status.value = '账户或分类加载失败，请返回后重试。';
    }
});

function categoriesFor(kind: FamilyBill['kind']) {
    if (kind !== 'income' && kind !== 'expense') return [];
    const categoryType = kind === 'income' ? CategoryType.Income : CategoryType.Expense;
    return (categoriesStore.allTransactionCategories[categoryType] || [])
        .filter(category => category.visible)
        .flatMap(category => (category.subCategories || []).filter(sub => sub.visible));
}

async function recognize(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const files = Array.from(input.files || []);
    input.value = '';
    if (!files.length || busy.value) return;
    if (files.length > 10 || files.some(file => file.size > 12 * 1024 * 1024)) {
        status.value = '每批最多 10 张截图，每张不超过 12 MB。';
        return;
    }
    busy.value = true;
    status.value = '正在载入本地识别组件…';
    const failures: string[] = [];
    try {
        const { createFamilyBillOCR } = await import('@/lib/family_bill_ocr.ts');
        const worker = await createFamilyBillOCR();
        try {
            for (const [index, file] of files.entries()) {
                status.value = `正在识别第 ${index + 1} / ${files.length} 张…`;
                try {
                    const result = await worker.recognize(file);
                    const bills = parseFamilyBillText(result.data.text);
                    if (!bills.length) failures.push(file.name);
                    for (const bill of bills) {
                        const matches = categoriesFor(bill.kind).filter(category => bill.category && category.name.includes(bill.category));
                        rows.value.push({ ...bill, source: file.name, amount: bill.cents === null ? '' : (bill.cents / 100).toFixed(2),
                            categoryId: matches.length === 1 ? matches[0]!.id : '', selected: bill.kind !== 'manual', duplicate: false });
                    }
                } catch {
                    failures.push(file.name);
                }
            }
        } finally {
            await worker.terminate();
        }
        status.value = `识别出 ${rows.value.length} 笔待核对账单。${failures.length ? ' 未能提取账单：' + failures.join('、') : ''}`;
    } catch {
        status.value = '识别组件未能启动。请刷新后重试。';
    } finally {
        busy.value = false;
    }
}

function clear(): void {
    rows.value = [];
    status.value = '';
}

function duplicateKey(transaction: Pick<TransactionInfoResponse, 'type' | 'time' | 'sourceAccountId' | 'sourceAmount' | 'comment'>): string {
    return JSON.stringify([transaction.type, Math.floor(transaction.time / 60), transaction.sourceAccountId, transaction.sourceAmount,
        transaction.comment.normalize('NFKC').replace(/\s+/g, '').toLowerCase()]);
}

async function save(): Promise<void> {
    if (busy.value) return;
    const selected = rows.value.filter(row => row.selected);
    if (!selected.length || !accounts.value.some(account => account.id === accountId.value)) {
        status.value = '请选择入账账户和要保存的账单。';
        return;
    }

    const transactions: Transaction[] = [];
    for (const row of selected) {
        const time = familyBillTimestamp(row.date, row.time);
        const amount = familyBillCents(row.amount);
        if (!time || !amount || !row.merchant || !categoriesFor(row.kind).some(category => category.id === row.categoryId)) {
            status.value = '请补齐所选账单的商户、完整日期、时间、金额、收支和分类。缺失年份需要手动确认。';
            return;
        }
        const type = row.kind === 'income' ? TransactionType.Income : TransactionType.Expense;
        const transaction = Transaction.createNewTransaction(type, time, 'Asia/Shanghai', 480);
        transaction.sourceAccountId = accountId.value;
        transaction.sourceAmount = amount;
        transaction.comment = row.merchant;
        transaction.setCategoryId(row.categoryId);
        transactions.push(transaction);
    }

    busy.value = true;
    let submitting = false;
    try {
        const times = transactions.map(transaction => transaction.time);
        const startTime = Math.floor(Math.min(...times) / 60) * 60;
        const endTime = Math.floor(Math.max(...times) / 60) * 60 + 59;
        const response = await services.getAllTransactions({ startTime, endTime });
        if (!response.data.success || !response.data.result) throw new Error('History unavailable');
        const existing = new Set(response.data.result.map(duplicateKey));
        const keys = transactions.map(duplicateKey);
        const duplicateKeys = new Set(keys.filter((key, index) => existing.has(key) || keys.indexOf(key) !== index));
        selected.forEach((row, index) => {
            row.duplicate = duplicateKeys.has(keys[index]!);
        });
        const signature = JSON.stringify([...duplicateKeys].sort());
        if (duplicateKeys.size && (!confirmDuplicates.value || duplicateReview.value !== signature)) {
            duplicateReview.value = signature;
            confirmDuplicates.value = false;
            status.value = '有疑似重复账单。取消勾选重复项，或确认仍要保存。';
            return;
        }

        submitting = true;
        await transactionsStore.batchCreateTransactions({ transactions });
        rows.value = rows.value.filter(row => !row.selected);
        status.value = `已保存 ${transactions.length} 笔账单。`;
    } catch {
        status.value = submitting ? '无法确认保存结果。请到交易列表核对后再重试。' : '暂时无法核对历史账单，请稍后重试。';
    } finally {
        busy.value = false;
    }
}
</script>

<style scoped>
.family-bill-fields { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; margin-top: 12px; }
label input:not([type=checkbox]), label select { display: block; width: 100%; min-height: 38px; }
</style>
