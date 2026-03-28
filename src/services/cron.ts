import cron from 'node-cron';
import { db } from '../db/database';
import { Telegraf } from 'telegraf';
import { DateTime } from 'luxon';

export function startCronJobs(bot: Telegraf) {
    // Har kuni ertalab 09:00
    cron.schedule('0 9 * * *', () => {
        console.log('Running morning motivation prompt...');
        db.all("SELECT id, currency, time_zone FROM users", [], (err, rows) => {
            if (err) return;
            const users = rows as Array<{id: number, currency: string, time_zone: string}>;
            users.forEach(user => {
                bot.telegram.sendMessage(
                    user.id, 
                    `🌅 Kuningiz xayrli o'tsin!\n\nBugun byudjetingizga amal qilib, moliya rejangizdan chetga chiqmasligingizga ishonamiz. Omad!`
                ).catch(() => {});
            });
        });
    }, { timezone: "Asia/Tashkent" });

    // Har kuni kechqurun 21:00
    cron.schedule('0 21 * * *', () => {
        console.log('Running evening balance check prompt...');
        db.all("SELECT id, currency, time_zone FROM users", [], (err, rows) => {
            if (err) return;
            const users = rows as Array<{id: number, currency: string, time_zone: string}>;
            users.forEach(user => {
                bot.telegram.sendMessage(
                    user.id, 
                    `🌙 Kechki xulosa vaqti!\n\nBugun o'z byudjetingizga qanday amal qildingiz? Iltimos, hozirgi qoldig'ingizni kiritib qo'ying yoki 💰 Qoldiqni kiritish menyusidan foydalaning.`
                ).catch(() => {});
            });
        });
    }, { timezone: "Asia/Tashkent" });
}
