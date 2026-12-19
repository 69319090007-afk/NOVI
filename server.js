import express from "express";
import rateLimit from "express-rate-limit";
import { GoogleGenAI } from "@google/genai";

const app = express();
app.set("trust proxy", 1); // ถ้าอยู่หลัง Nginx/Cloudflare/Render ฯลฯ
app.use(express.json({ limit: "25mb" }));
app.get("/healthz", (_req, res) => res.type("text").send("ok")); // ไว้ให้บริการปลุกเว็บยิงเรียก
app.use(express.static("public"));

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
const MODEL = process.env.MODEL || "gemini-3.1-flash-lite";
// ระดับการคิดของโมเดล: MINIMAL เร็วสุด, LOW, MEDIUM, HIGH ช้าแต่คิดลึก
const THINKING = (process.env.THINKING_LEVEL || "MINIMAL").toUpperCase();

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

// โหมดการใช้งาน: ฝั่งเซิร์ฟเวอร์รับเฉพาะชื่อโหมดที่กำหนดไว้ ไม่รับข้อความจากหน้าเว็บ
const MODE_PROMPTS = {
  general: "",
  tutor: "\n\nโหมดติวหนังสือ: อธิบายทีละขั้นตอนให้เข้าใจง่าย ยกตัวอย่างประกอบ และปิดท้ายด้วยคำถามทบทวน 1 ข้อ",
  doc: "\n\nโหมดสรุปเอกสาร: สรุปจากไฟล์หรือรูปที่แนบเท่านั้น จัดเป็นหัวข้อสั้น ๆ ถ้าอ่านไฟล์ไม่ได้ให้บอกตรง ๆ ห้ามเดาเนื้อหาที่ไม่มีในไฟล์",
  code: "\n\nโหมดเขียนโค้ด: ให้โค้ดที่รันได้ในบล็อกโค้ด อธิบายสั้น ๆ และบอกวิธีรัน",
  write: "\n\nโหมดเขียนงาน: เขียนด้วยภาษาธรรมชาติ สละสลวย ถ้าเหมาะให้เสนอสำนวนทางเลือก 2 แบบ",
};

const limiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: Number(process.env.RATE_LIMIT_PER_HOUR || 20),
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "ใช้งานบ่อยเกินไปแล้ว รอสักพักแล้วลองใหม่นะครับ" },
});

const IMG = ["image/png", "image/jpeg", "image/gif", "image/webp"];

function toContents(messages) {
  return messages.slice(-20).map((m) => {
    const parts = [];
    for (const f of (m.files || []).slice(0, 4)) {
      if (IMG.includes(f.type) || f.type === "application/pdf")
        parts.push({ inlineData: { mimeType: f.type, data: f.data } });
    }
    parts.push({ text: (m.text || "").trim().slice(0, 8000) || "(ดูไฟล์ที่แนบ)" });
    return { role: m.role === "assistant" ? "model" : "user", parts };
  });
}

app.post("/api/chat", limiter, async (req, res) => {
  const { messages, mode } = req.body || {};
  if (!Array.isArray(messages) || !messages.length || messages.at(-1).role !== "user")
    return res.status(400).json({ error: "ข้อมูลไม่ถูกต้อง" });

  res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("X-Accel-Buffering", "no");
  res.flushHeaders();
  const send = (o) => res.write(`data: ${JSON.stringify(o)}\n\n`);

  // กันค้างเป็นนาที: ถ้า 30 วิแรกยังไม่มีคำตอบ หรือรวมเกิน 90 วิ ให้ตัดและแจ้งผู้ใช้
  const ac = new AbortController();
  let timedOut = false;
  const cut = () => { timedOut = true; ac.abort(); };
  const firstTimer = setTimeout(cut, 30000);
  const hardTimer = setTimeout(cut, 90000);
  res.on("close", () => { if (!res.writableEnded) ac.abort(); });

  const t0 = Date.now();
  let first = true;
  try {
    const stream = await ai.models.generateContentStream({
      model: MODEL,
      contents: toContents(messages),
      config: {
        systemInstruction: SYSTEM + (Object.hasOwn(MODE_PROMPTS, mode) ? MODE_PROMPTS[mode] : ""),
        maxOutputTokens: 4000,
        abortSignal: ac.signal,
        ...(MODEL.startsWith("gemini-3") ? { thinkingConfig: { thinkingLevel: THINKING } } : {}),
      },
    });
    for await (const chunk of stream) {
      if (!chunk.text) continue;
      if (first) {
        first = false;
        clearTimeout(firstTimer);
        console.log(`[timing] ${MODEL} thinking=${THINKING} คำแรกมาใน ${Date.now() - t0} ms`);
      }
      send({ t: chunk.text });
    }
    console.log(`[timing] จบทั้งหมดใน ${Date.now() - t0} ms`);
    send({ done: true });
  } catch (e) {
    console.error(`[error] หลัง ${Date.now() - t0} ms:`, e?.status || "", String(e?.message || e).slice(0, 300));
    const quota = e?.status === 429 || /quota|RESOURCE_EXHAUSTED/i.test(String(e?.message));
    send({
      error: timedOut
        ? "NOVI ตอบช้าผิดปกติ ลองส่งอีกครั้งนะครับ"
        : quota
          ? "ตอนนี้มีคนใช้เยอะ โควตาเต็มชั่วคราว รอสักครู่แล้วลองใหม่นะครับ"
          : "ขออภัย NOVI ติดขัดชั่วคราว ลองใหม่อีกครั้งนะครับ",
    });
  } finally {
    clearTimeout(firstTimer);
    clearTimeout(hardTimer);
  }
  res.end();
});

app.listen(process.env.PORT || 3000, () => console.log("NOVI พร้อมแล้วที่ http://localhost:" + (process.env.PORT || 3000)));
