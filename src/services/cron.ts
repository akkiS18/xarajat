import cron from 'node-cron';
import { db } from '../db/database';
import { Telegraf } from 'telegraf';
import { DateTime } from 'luxon';

export function startCronJobs(bot: Telegraf) {
    // Har kuni soat 23:00 da ishga tushadi
    cron.schedule('0 23 * * *', () => {
        console.log('Running daily balance check prompt...');
        
        db.all("SELECT id, currency, time_zone FROM users", [], (err, rows) => {
            if (err) {
                console.error("Cron error fetching users:", err.message);
                return;
            }

            // `rows` type is any. Let's cast it locally.
            const users = rows as Array<{id: number, currency: string, time_zone: string}>;
            
            users.forEach(user => {
                // Vaqt zonasini tekshirish uchun:
                // Masalan faqat hozir rostan ham 23:00 bo'lgan foydalanuvchilarga jo'natadi
                // Hozirgi sodda variantda har kuni bot ishga tushadi va jo'natadi (hamma uchun 23:00 deb qabul qilingan).
                // Ammo vaqt zonasiga mos tushirishni `node-cron` orqali alohida timezone bo'yicha e'lon qilish mumkin.
                
                bot.telegram.sendMessage(
                    user.id, 
                    `🌙 Xayrli kech! Bugungi xarajatlarni sarhisob qilish vaqti keldi.\n\nIltimos, kartangizdagi hozirgi qoldiqni kiriting (raqam ko'rinishida, masalan: 500000).`
                ).catch(err => {
                    console.error(`Error sending message to ${user.id}:`, err.message);
                });
            });
        });
    }, {
        timezone: "Asia/Tashkent" // Asosiy vaqt zonasi
    });
}
