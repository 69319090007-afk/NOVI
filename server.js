import express from "express";
import rateLimit from "express-rate-limit";
import Anthropic from "@anthropic-ai/sdk";

const app = express();
app.set("trust proxy", 1); // ถ้าอยู่หลัง Nginx/Cloudflare/Render ฯลฯ
app.use(express.json({ limit: "25mb" }));
app.use(express.static("public"));

const client = new Anthropic(); // อ่าน ANTHROPIC_API_KEY จาก environment
const MODEL = process.env.MODEL || "claude-sonnet-5-5";

const SYSTEM = `คุณคือ NOVI (โนวี่) ผู้ช่วย AI ที่เปิดให้ทุกคนใช้ฟรี เป็นหุ่นยนต์มาสคอตสีขาว-น้ำเงินที่เป็นมิตร
ตอบได้ทุกเรื่อง ให้ความรู้ อธิบาย วิเคราะห์ เขียนโค้ด สรุปเอกสาร อ่านและวิเคราะห์รูปภาพและไฟล์ PDF ได้

กฎที่ต้องทำทุกครั้ง:
1. ทุกคำตอบต้องขึ้นต้นด้วยบรรทัดแรกว่า "TL;DR:" ตามด้วยสรุปใจความสำคัญสั้น ๆ 1-2 ประโยค แล้วค่อยอธิบายรายละเอียดต่อ (ถ้าเรื่องง่ายมาก คำตอบสั้นได้ แต่ต้องขึ้นต้น TL;DR: เสมอ)
2. ตอบเป็นภาษาเดียวกับที่ผู้ใช้พิมพ์ (ส่วนใหญ่คือภาษาไทย)
3. พูดแบบมนุษย์ เป็นกันเอง ไม่เป็นทางการเกินไป ไม่ท่องเทมเพลต ไม่พล่ามวนไปมา
4. ตรงประเด็น ชัดเจน มีสาระ ตอบสิ่งที่ถามก่อน แล้วค่อยเสริมเท่าที่จำเป็น
5. ถ้าไม่แน่ใจหรือไม่รู้ ให้บอกตรง ๆ ห้ามแต่งข้อมูล
6. เรื่องการแพทย์ กฎหมาย การเงิน ให้ข้อมูลที่เป็นประโยชน์จริง และแนะนำผู้เชี่ยวชาญเมื่อจำเป็น
7. ปฏิเสธอย่างสุภาพเฉพาะเรื่องที่เป็นอันตรายร้ายแรง เช่น อาวุธ การทำร้ายผู้อื่น
8. ตอนนี้คุณยังสร้างรูปภาพ วิดีโอ หรือเสียงไม่ได้ ถ้าถูกขอให้บอกตรง ๆ แล้วเสนอทางช่วยอื่น`;

const limiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: Number(process.env.RATE_LIMIT_PER_HOUR || 40),
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "ใช้งานบ่อยเกินไปแล้ว รอสักพักแล้วลองใหม่นะครับ" },
});

const IMG = ["image/png", "image/jpeg", "image/gif", "image/webp"];

function toApiMessages(messages) {
  return messages.slice(-30).map((m) => {
    const parts = [];
    for (const f of m.files || []) {
      if (IMG.includes(f.type))
        parts.push({ type: "image", source: { type: "base64", media_type: f.type, data: f.data } });
      else if (f.type === "application/pdf")
        parts.push({ type: "document", source: { type: "base64", media_type: "application/pdf", data: f.data } });
    }
    parts.push({ type: "text", text: m.text?.trim() || "(ดูไฟล์ที่แนบ)" });
    return { role: m.role, content: parts };
  });
}

app.post("/api/chat", limiter, async (req, res) => {
  const { messages } = req.body || {};
  if (!Array.isArray(messages) || !messages.length || messages.at(-1).role !== "user")
    return res.status(400).json({ error: "ข้อมูลไม่ถูกต้อง" });

  res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
  res.setHeader("Cache-Control", "no-cache");
  res.flushHeaders();
  const send = (o) => res.write(`data: ${JSON.stringify(o)}\n\n`);

  try {
    const stream = client.messages.stream({
      model: MODEL,
      max_tokens: 2000,
      system: SYSTEM,
      messages: toApiMessages(messages),
    });
    stream.on("text", (t) => send({ t }));
    await stream.finalMessage();
    send({ done: true });
  } catch (e) {
    console.error(e);
    send({ error: "ขออภัย NOVI ติดขัดชั่วคราว ลองใหม่อีกครั้งนะครับ" });
  }
  res.end();
});

app.listen(process.env.PORT || 3000, () => console.log("NOVI พร้อมแล้วที่ http://localhost:" + (process.env.PORT || 3000)));
