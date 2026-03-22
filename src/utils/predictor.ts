import { DateTime } from 'luxon';

/**
 * Bugungi harajat limitning necha foizini tashkil qilganini hisoblab emoji qaytaradi
 * @param spent_total shu oygacha sarflangan summa
 * @param monthly_limit oylik limit
 * @returns emoji indikator
 */
export function getProgressIndicator(spent_total: number, monthly_limit: number): string {
    if (monthly_limit <= 0) return '🟢';
    const percentage = (spent_total / monthly_limit) * 100;
    
    if (percentage >= 75) return '🔴';
    if (percentage >= 50) return '🟡';
    return '🟢';
}

/**
 * Bashorat formulasini hisoblaydi
 * @param spent_total Oydagi shu kungacha sarflangan jami summa
 * @param days_passed Oydan o'tgan kunlar soni
 * @param remaining_days_in_month Oydan qolgan kunlar soni
 * @returns Qolgan kunlardagi kutilayotgan sarf
 */
export function calculatePrediction(spent_total: number, days_passed: number, remaining_days_in_month: number): number {
    if (days_passed <= 0) return 0;
    return (spent_total / days_passed) * remaining_days_in_month;
}

/**
 * Aqlli maslahat generatori
 * @param spent_total Oydagi shu kungacha sarflangan jami summa
 * @param monthly_limit Oylik byudjet limiti
 * @param days_passed Oydan o'tgan kunlar soni
 * @param days_in_month Oydagi jami kunlar soni
 * @param userTimeZone Foydalanuvchi vaqt zonasi
 * @returns Aqlli maslahat matni
 */
export function generateAdvice(
    spent_total: number, 
    monthly_limit: number, 
    days_passed: number, 
    days_in_month: number,
    userTimeZone: string = 'Asia/Tashkent'
): string {
    const daily_avg_spend = spent_total / days_passed;
    const remaining_limit = monthly_limit - spent_total;
    
    if (daily_avg_spend <= 0) return "Ajoyib ketyapsiz! Hali hech narsa sarflamadingiz. 🟢";
    if (remaining_limit <= 0) return "Diqqat: Siz oylik limitdan oshib ketdingiz! 🔴 Iltimos, xarajatlarni to'xtating.";
    
    // Qolgan pul necha kunga yetishini hisoblaymiz
    const days_left_with_current_spend = Math.floor(remaining_limit / daily_avg_spend);
    const remaining_days_in_month = days_in_month - days_passed;

    if (days_left_with_current_spend < remaining_days_in_month) {
        // Pul erta tugaydi
        const empty_date = DateTime.now().setZone(userTimeZone).plus({ days: days_left_with_current_spend });
        const recommended_daily_spend = Math.floor(remaining_limit / remaining_days_in_month);
        
        return `⚠️ Diqqat: Siz hozirgi tempda ketsangiz, ${empty_date.toFormat('dd-MMMM')} kuni pulingiz tugaydi. Kunlik harajatni ${recommended_daily_spend.toLocaleString()} ga tushiring.`;
    }

    return "Yaxshi ketyapsiz, oylik lag'jat yetarli! 🟢";
}

/**
 * Oyning bugungi holati haqida ma'lumot beruvchi funksiya
 */
export function getMonthStats(userTimeZone: string = 'Asia/Tashkent') {
    const now = DateTime.now().setZone(userTimeZone);
    const days_in_month = now.daysInMonth || 30; // Xavfsizlik uchun
    const days_passed = now.day;

    return {
        days_in_month,
        days_passed,
        today_date_str: now.toFormat('yyyy-MM-dd')
    };
}
