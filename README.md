# AI Email Template Studio

Mini app local-first để quản lý, chỉnh sửa, preview, export, sync và gửi test email template.

## Chạy local

```bash
npm install
npm run dev
```

Mở: http://localhost:3030

## Tính năng trong bản MVP

- CRUD email templates.
- Editor HTML trực tiếp.
- Canvas block editor đơn giản: banner, heading, text, button, info, QR image, divider, footer.
- Preview live theo desktop/tablet/mobile.
- Preview light/dark mode.
- Sample variables bằng JSON.
- Quy tắc biến linh hoạt:
  - `{{name}}`
  - `{{$name}}`
  - `{name}`
  - custom open token / close token / prefix.
- Export HTML đã render sample variables.
- Sync template tới API bất kỳ bằng integration config.
- Gửi test qua SMTP hoặc generic API.
- Optional AI draft helper nếu cấu hình `OPENAI_API_KEY`.

## Lưu trữ dữ liệu

Dữ liệu app nằm tại:

```txt
data/templates.json
data/integrations.json
```

Đây là bản local tool, không nên đưa public internet khi chưa bổ sung auth, encryption và secret vault.

## Cấu hình Integration Generic API

Ví dụ config:

```json
{
  "url": "https://api.example.com/templates",
  "method": "POST",
  "headers": {
    "Authorization": "Bearer YOUR_TOKEN"
  },
  "syncBodyTemplate": "{\"name\":\"{{name}}\",\"subject\":\"{{subject}}\",\"html\":\"{{html}}\"}",
  "sendUrl": "https://api.example.com/send",
  "sendMethod": "POST",
  "sendBodyTemplate": "{\"to\":\"{{to}}\",\"from\":\"{{from}}\",\"subject\":\"{{subject}}\",\"html\":\"{{html}}\",\"text\":\"{{text}}\"}"
}
```

Supported placeholders trong sync body:

```txt
{{id}}, {{name}}, {{slug}}, {{category}}, {{description}}, {{subject}}, {{html}}, {{text}}
```

Supported placeholders trong send body:

```txt
{{to}}, {{from}}, {{subject}}, {{html}}, {{text}}
```

## Postmark sample

Postmark template API dùng `X-Postmark-Server-Token` và body thường có các trường `Name`, `Alias`, `Subject`, `HtmlBody`, `TextBody`. Preset mẫu đã nằm trong `data/integrations.json`.

## SendGrid/Mailchimp

App không hard-code vào provider. Bạn tạo integration mới rồi mapping URL/header/body theo API hiện tại của nền tảng đó.

## AI helper optional

Copy file `.env.example` thành `.env.local`:

```bash
cp .env.example .env.local
```

Thêm:

```env
OPENAI_API_KEY=your-key
OPENAI_BASE_URL=https://api.openai.com/v1
OPENAI_MODEL=gpt-4o-mini
```

Sau đó restart `npm run dev`.

## Gợi ý roadmap phase 2

- Drag/drop thật bằng GrapesJS hoặc dnd-kit.
- Asset manager upload ảnh/logo/banner.
- Versioning template.
- Template approval workflow.
- Send log.
- HTML sanitizer.
- Provider adapters riêng cho Postmark, SendGrid, Mailchimp.
- Secret encryption.
- User login/RBAC.
