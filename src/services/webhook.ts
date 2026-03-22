import express from 'express';

const app = express();
app.use(express.json());

// Android webhook point for SMS Parsing
app.post('/api/webhook/android', (req, res) => {
    // Kelajakda SMS / Notification ma'lumotlari shu yerga keladi
    console.log("Received data from Android:", req.body);
    // Masalan: req.body ichida { user_id, amount_spent, msg_text }
    
    // Todo: DB ga history jadvaliga yozib, Bot orqali foydalanuvchiga xabar berish
    
    res.status(200).send({ success: true, message: "Parsed successfully" });
});

export function startWebhookServer(port: number | string = 3000) {
    app.listen(port, () => {
        console.log(`Webhook server is running on port ${port}`);
    });
}
