<template>
    <f7-page>
        <f7-navbar title="家庭统计" back-link="返回" />
        <f7-block strong>
            <label>月份 <input v-model="month" type="month" /></label>
            <dl v-if="monthly">
                <dt>人民币收入</dt><dd>{{ money(monthly.income) }}</dd>
                <dt>人民币支出</dt><dd>{{ money(monthly.expense) }}</dd>
                <dt>结余</dt><dd>{{ money(monthly.income - monthly.expense) }}</dd>
                <dt>新生儿支出</dt><dd>{{ money(monthly.nursery) }}</dd>
            </dl>
            <p>记账时使用「新生儿」分类或其子分类，即可计入专项支出。</p>
            <p v-if="reportError" role="alert">{{ reportError }}</p>
        </f7-block>
        <f7-block-title>储蓄目标</f7-block-title>
        <f7-block strong>
            <label>
                储蓄账户
                <select v-model="goalAccountId" :disabled="!goalReady || saving">
                    <option value="">请选择人民币资产账户</option>
                    <option v-for="account in accounts" :key="account.id" :value="account.id">{{ account.name }}</option>
                </select>
            </label>
            <label>目标金额（元） <input v-model.trim="goalAmount" inputmode="decimal" :disabled="!goalReady || saving" /></label>
            <dl v-if="goalAccount && target">
                <dt>当前余额</dt><dd>{{ money(goalAccount.numericBalance) }}</dd>
                <dt>距离目标</dt><dd>{{ money(Math.max(0, target - goalAccount.numericBalance)) }}</dd>
            </dl>
            <f7-button fill :disabled="!goalReady || saving" @click="saveGoal">保存储蓄目标</f7-button>
            <p aria-live="polite">{{ goalStatus }}</p>
        </f7-block>
    </f7-page>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { CategoryType } from '@/core/category.ts';
import { TransactionType } from '@/core/transaction.ts';
import { familyBillCents, familyBillTimestamp } from '@/lib/family_bill.ts';
import services from '@/lib/services.ts';
import { useAccountsStore } from '@/stores/account.ts';
import { useTransactionCategoriesStore } from '@/stores/transactionCategory.ts';

const goalKey = 'familySavingsGoal';
const months = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit' });
const moneyFormat = new Intl.NumberFormat('zh-CN', { style: 'currency', currency: 'CNY' });
const month = ref(months.format(new Date()));
const accountsStore = useAccountsStore();
const categoriesStore = useTransactionCategoriesStore();
const accounts = computed(() => accountsStore.allVisiblePlainAccounts.filter(account => account.currency === 'CNY' && account.isAsset));
const goalAccountId = ref('');
const goalAmount = ref('');
const goalStatus = ref('');
const reportError = ref('');
const goalReady = ref(false);
const reportReady = ref(false);
const saving = ref(false);
const monthly = ref<{ income: number; expense: number; nursery: number }>();
const goalAccount = computed(() => accounts.value.find(account => account.id === goalAccountId.value));
const target = computed(() => amountInCents(goalAmount.value));

function money(cents: number): string {
    return moneyFormat.format(cents / 100);
}

function amountInCents(amount: string): number | null {
    return familyBillCents(/^\d+$/.test(amount) ? amount + '.00' : /^\d+\.\d$/.test(amount) ? amount + '0' : amount);
}

onMounted(async () => {
    try {
        await Promise.all([accountsStore.loadAllAccounts({ force: false }), categoriesStore.loadAllCategories({})]);
        reportReady.value = true;
    } catch {
        reportError.value = '账户或分类加载失败。';
    }
    try {
        const response = await services.getUserApplicationCloudSettings();
        if (!response.data.success) throw new Error('Settings unavailable');
        const setting = Array.isArray(response.data.result) ? response.data.result.find(item => item.settingKey === goalKey) : undefined;
        if (setting) {
            const match = /^(\d+):(\d+)$/.exec(setting.settingValue);
            if (match) {
                goalAccountId.value = match[1] || '';
                goalAmount.value = (Number(match[2]) / 100).toFixed(2);
            }
        }
        goalReady.value = true;
    } catch {
        goalStatus.value = '储蓄目标加载失败，请返回后重试。';
    }
});

watch([month, reportReady], async ([selected, ready], _old, onCleanup) => {
    if (!ready || !/^\d{4}-(0[1-9]|1[0-2])$/.test(selected)) return;
    let current = true;
    onCleanup(() => { current = false; });
    monthly.value = undefined;
    reportError.value = '';
    const startTime = familyBillTimestamp(selected + '-01', '00:00');
    const nextMonth = new Date(selected + '-01T00:00:00Z');
    nextMonth.setUTCMonth(nextMonth.getUTCMonth() + 1);
    const next = familyBillTimestamp(nextMonth.toISOString().slice(0, 10), '00:00');
    if (!startTime || !next) return;
    try {
        const response = await services.getAllTransactions({ startTime, endTime: next - 1 });
        if (!response.data.success || !response.data.result) throw new Error('Transactions unavailable');
        const currencyAccounts = new Set(accountsStore.allPlainAccounts.filter(account => account.currency === 'CNY').map(account => account.id));
        const nurseryIds = new Set((categoriesStore.allTransactionCategories[CategoryType.Expense] || []).flatMap(parent =>
            (parent.subCategories || []).filter(category => parent.name === '新生儿' || category.name === '新生儿').map(category => category.id)));
        const totals = { income: 0, expense: 0, nursery: 0 };
        for (const item of response.data.result) {
            if (!currencyAccounts.has(item.sourceAccountId)) continue;
            if (item.type === TransactionType.Income) totals.income += item.sourceAmount;
            if (item.type === TransactionType.Expense) {
                totals.expense += item.sourceAmount;
                if (nurseryIds.has(item.categoryId)) totals.nursery += item.sourceAmount;
            }
        }
        if (current) monthly.value = totals;
    } catch {
        if (current) reportError.value = '统计加载失败，请换个月份或稍后重试。';
    }
});

async function saveGoal(): Promise<void> {
    if (!target.value || !goalAccount.value) {
        goalStatus.value = '请选择储蓄账户并输入大于零的目标金额。';
        return;
    }
    saving.value = true;
    try {
        const response = await services.updateUserApplicationCloudSettings({
            fullUpdate: false,
            settings: [{ settingKey: goalKey, settingValue: goalAccount.value.id + ':' + target.value }]
        });
        if (!response.data.success || response.data.result !== true) throw new Error('Unable to save goal');
        goalStatus.value = '已保存到本账本。';
    } catch {
        goalStatus.value = '保存失败，请重试。';
    } finally {
        saving.value = false;
    }
}
</script>

<style scoped>
label { display: block; margin-block: 12px; }
label input, label select { display: block; min-height: 38px; width: 100%; }
dl { display: grid; grid-template-columns: 1fr auto; gap: 8px; }
dd { margin: 0; }
</style>
