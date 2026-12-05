# NOVI AI (โนวี่)

แชตบอทเปิดให้ทุกคนใช้ ถามได้ทุกเรื่อง อ่านรูปภาพและ PDF ได้ ทุกคำตอบขึ้นต้นด้วย TL;DR

## รันบนเครื่อง
1. ติดตั้ง Node.js 18+
2. `npm install`
3. สร้างคีย์ที่ https://console.anthropic.com แล้วรัน:
   - Mac/Linux: `ANTHROPIC_API_KEY=sk-ant-xxx npm start`
   - Windows (PowerShell): `$env:ANTHROPIC_API_KEY="sk-ant-xxx"; npm start`
4. เปิด http://localhost:3000

## เอาขึ้นเน็ตให้คนทั่วไปใช้
อัปโหลดโฟลเดอร์นี้ขึ้น Render / Railway / Fly.io / VPS แล้วตั้ง Environment Variable
`ANTHROPIC_API_KEY` (ดูตัวอย่างใน `.env.example`) คำสั่งสตาร์ท: `npm start`

## หมายเหตุสำคัญ
- คีย์ API อยู่ฝั่งเซิร์ฟเวอร์เท่านั้น ห้ามใส่ใน index.html
- คนใช้ฟรี = คุณจ่ายค่า API เอง จึงมี rate limit ต่อ IP (ปรับด้วย RATE_LIMIT_PER_HOUR)
- แก้บุคลิกและกฎของ NOVI ได้ที่ตัวแปร SYSTEM ใน server.js
- เปลี่ยนโมเดลได้ด้วย MODEL
