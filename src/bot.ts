import { Telegraf, Context, Markup } from 'telegraf';
import { db } from './db/database';
import { generateAdvice, getMonthStats, getProgressIndicator, calculatePrediction, parseCurrency } from './utils/predictor';
import { startCronJobs } from './services/cron';
import { startWebhookServer } from './services/webhook';
import dotenv from 'dotenv';

dotenv.config();

const token = process.env.TELEGRAM_BOT_TOKEN;
if (!token) {
    console.error("TELEGRAM_BOT_TOKEN is not defined in .env");
    process.exit(1);
}

const bot = new Telegraf(token, {
    telegram: {
        apiRoot: process.env.TELEGRAM_API_ROOT || 'https://api.telegram.org'
    }
});

// Foydalanuvchi holatini saqlash (limit kiritish kutyaptimi qoldiqmi?)
const userState = new Map<number, 'AWAITING_LIMIT' | 'AWAITING_BALANCE' | 'NONE'>();

const mainMenuKeyboard = Markup.keyboard([
    ['💰 Qoldiqni kiritish', '📊 Statistika'],
    ['⚙️ Limitni o\'zgartirish']
]).resize();

bot.start((ctx) => {
    const userId = ctx.from.id;
    
    // Foydalanuvchi bazada bormi?
    db.get("SELECT id FROM users WHERE id = ?", [userId], (err, row) => {
        if (err) {
            console.error("DB error:", err.message);
            return ctx.reply("System error. Iltimos keyinroq urinib ko'ring.");
        }

        if (row) {
            userState.set(userId, 'NONE');
            ctx.reply("Siz allaqachon ro'yxatdan o'tgansiz! Hozirgi qoldiqni kiritish uchun shunchaki summani jo'nating.");
        } else {
            userState.set(userId, 'AWAITING_LIMIT');
            ctx.reply(
                "Xush kelibsiz! 👋 Men sizning xarajatlaringizni aqlli bashorat qilib turuvchi botman.\n\n" +
                "Keling, hisob-kitobni boshlashimiz uchun, <b>oylik budjet limitingiz</b> qancha ekanligini kiriting (faqat raqam bilan, masalan: 5000000):",
                { parse_mode: 'HTML' }
            );
        }
    });
});

bot.command('stats', (ctx) => {
    const userId = ctx.from.id;
    sendStats(ctx, userId);
});

bot.hears('📊 Statistika', (ctx) => {
    const userId = ctx.from.id;
    sendStats(ctx, userId);
});

bot.hears('⚙️ Limitni o\'zgartirish', (ctx) => {
    const userId = ctx.from.id;
    userState.set(userId, 'AWAITING_LIMIT');
    ctx.reply("Yangi oylik limitingiz qancha bo'lishini xohlaysiz? O'zgartirish uchun raqam formatida kiriting (Masalan: 5000000):");
});

bot.hears('💰 Qoldiqni kiritish', (ctx) => {
    ctx.reply("Bugungi qolgan qoldiq summangizni raqam formatida kiriting (Masalan: 4500000):");
});

bot.on('text', (ctx) => {
    const userId = ctx.from.id;
    const text = ctx.message.text.trim().replace(/\s/g, ''); // Bosh joylarni olib tashlaymiz
    const val = parseCurrency(text);
    
    if (val === null || val < 0) {
        return ctx.reply("Iltimos, to'g'ri raqam kiriting (Masalan: 50k, 2.5m, 150000).");
    }

    const state = userState.get(userId) || 'NONE';

    db.get("SELECT * FROM users WHERE id = ?", [userId], (err, userRowRaw) => {
        if (err) return;
        const userRow = userRowRaw as { monthly_limit: number, currency: string, time_zone: string } | undefined;

        // Limiti kiritish bosqichi
        if (state === 'AWAITING_LIMIT' || !userRow) {
            db.run("INSERT OR REPLACE INTO users (id, monthly_limit) VALUES (?, ?)", [userId, val], (err) => {
                if (err) {
                    console.error("Error inserting user:", err.message);
                    return ctx.reply("Limitni saqlashda xatolik yuz berdi.");
                }
                userState.set(userId, 'NONE');
                ctx.reply(`✅ Oylik limitingiz saqlandi: ${val.toLocaleString()} UZS.\nEndilikda kun oxirida qoldiqni kiritishingiz mumkin.`, mainMenuKeyboard);
            });
            return;
        }

        // Qoldiqni kiritish bosqichi (default action is assuming it's a balance)
        const current_balance = val;

        const stats = getMonthStats();
        // Foydalanuvchi "har safar kiritilganda eskini yo'q qilib yangisini qo'yish kerak" degani uchun 
        // bugungi sana uchun balance ni yangilaymiz bo'ldi. Jami sarfni doim (limit - hozirgi qoldiq) deb bilamiz.
        db.get("SELECT * FROM history WHERE user_id = ? AND date = ?", [userId, stats.today_date_str], (err, todayRow) => {
            const tr = todayRow as {balance: number} | undefined;
            const previous_balance = tr ? tr.balance : current_balance; // Kiritishdan oldingi qoldiq

            if (tr) {
                db.run("UPDATE history SET balance = ?, spent_today = 0 WHERE user_id = ? AND date = ?", 
                    [current_balance, userId, stats.today_date_str], () => {
                        sendStatsAfterUpdate(ctx, userId, userRow as any, previous_balance);
                });
            } else {
                db.run("INSERT INTO history (user_id, balance, spent_today, date) VALUES (?, ?, 0, ?)", 
                    [userId, current_balance, stats.today_date_str], () => {
                        sendStatsAfterUpdate(ctx, userId, userRow as any, previous_balance);
                });
            }
        });
    });
});

function sendStatsAfterUpdate(ctx: Context, userId: number, userRow: {monthly_limit: number, currency: string, time_zone: string}, previous_balance?: number) {
    sendStats(ctx, userId, userRow, previous_balance);
}

function sendStats(ctx: Context, userId: number, userRowPassed?: any, previous_balance?: number) {
    db.get("SELECT * FROM users WHERE id = ?", [userId], (err, fetchedUserRow) => {
        const userRow = userRowPassed || fetchedUserRow;
        if (!userRow) return ctx.reply("Siz hali limitni belgilamagansiz. Iltimos /start ni bosing.");

        const stats = getMonthStats(userRow.time_zone);
        
        // Oxirgi kiritilgan qoldiqni olib (Limit - Qoldiq) formulasida sarfni hisoblaymiz
        db.get("SELECT balance FROM history WHERE user_id = ? ORDER BY date DESC LIMIT 1", [userId], (err, row) => {
            const maxRow = row as {balance: number} | undefined;
            const current_balance = maxRow ? maxRow.balance : userRow.monthly_limit;
            
            const spent_total = userRow.monthly_limit - current_balance;
            const remaining_days_in_month = (stats.days_in_month - stats.days_passed) || 1; 
            const recommended_daily_spend = Math.max(0, Math.floor(current_balance / remaining_days_in_month));

            const pIndicator = getProgressIndicator(spent_total, userRow.monthly_limit);
            const prediction = calculatePrediction(spent_total, stats.days_passed, remaining_days_in_month);
            const advice = generateAdvice(spent_total, userRow.monthly_limit, stats.days_passed, stats.days_in_month, userRow.time_zone);

            const msg = `📊 <b>Sizning Xarajat Statistikangiz</b>\n\n` +
                        `💰 Oylik limit: <b>${userRow.monthly_limit.toLocaleString()} ${userRow.currency}</b>\n` +
                        `🏦 Ortib qolgan budjet: <b>${current_balance.toLocaleString()} ${userRow.currency}</b>\n` +
                        `📅 Oylik kunlar: ${stats.days_passed}/${stats.days_in_month} (qoldi: ${remaining_days_in_month} kun)\n\n` +
                        `💸 Shu kungacha jami sarf: <b>${spent_total.toLocaleString()} ${userRow.currency}</b>\n` +
                        `📌 Holat: ${pIndicator}\n\n` +
                        `🎯 Kunlik tavsiya: <b>~${recommended_daily_spend.toLocaleString()} ${userRow.currency} gacha</b>\n\n` +
                        `📈 Kutilma (shu zaylda davom etsangiz qolgan kunlarda yana):\n<b>~${Math.round(prediction).toLocaleString()} ${userRow.currency} xarajat qilasiz</b>\n\n` +
                        `💡 <b>Aqlli Maslahat:</b>\n<i>${advice}</i>\n`;

            ctx.reply(msg, { 
                parse_mode: 'HTML',
                ...mainMenuKeyboard
            }).then(() => {
                // Xato kiritilganda qaytarish imkoni uchun inline tugma alohida xabarda jo'natiladi
                // (Chunki bitta xabarda ham Keyboard ham InlineKeyboard yig'ilmaydi)
                if (previous_balance !== undefined) {
                    ctx.reply("Mabodo xato yozib yuborgan bo'lsangiz:", Markup.inlineKeyboard([
                        Markup.button.callback('↩️ Xato yozdim (Bekor qilish)', `undo_${previous_balance}`)
                    ])).catch(() => {});
                }
            });
        });
    });
}

bot.action(/^undo_(\d+)$/, (ctx) => {
    const userId = ctx.from?.id;
    if (!userId) return;
    const previous_balance = parseInt(ctx.match[1], 10);
    const stats = getMonthStats();

    db.run("UPDATE history SET balance = ? WHERE user_id = ? AND date = ?", 
        [previous_balance, userId, stats.today_date_str], () => {
            ctx.answerCbQuery("✅ Bekor qilindi. Oldingi qoldiq tiklandi!");
            // delete message or edit it to simple text
            ctx.editMessageText("<i>Bekor qilindi. Oldingi qoldig'ingiz tiklandi.</i>", { parse_mode: 'HTML' }).catch(() => {});
            sendStats(ctx as any, userId);
    });
});

// Global xatoliklarni ushlash
bot.catch((err, ctx) => {
    console.error(`Ooops, encountered an error for ${ctx.updateType}`, err);
});

// Botni va Servislarni ishga tushirish
console.log("Starting bot...");
bot.launch();

startCronJobs(bot);
startWebhookServer(process.env.PORT || 3000);

// Graceful stop
process.once('SIGINT', () => bot.stop('SIGINT'));
process.once('SIGTERM', () => bot.stop('SIGTERM'));
