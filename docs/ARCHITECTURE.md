# Architecture

## Mục tiêu

App tập trung vào email template authoring. Các nền tảng như Postmark, SendGrid, Mailchimp chỉ là integration adapter.

## Module

1. Template Studio
   - CRUD template.
   - Subject, preheader, html, text fallback.
   - Flexible variable syntax.

2. Variable Engine
   - Render sample variables.
   - Extract variables từ subject/html/text.
   - Hỗ trợ open token, close token, prefix.

3. Canvas Builder
   - Blocks: banner, heading, text, button, info, QR, divider, footer.
   - Regenerate HTML từ blocks.

4. Preview Engine
   - iframe preview.
   - device width presets.
   - light/dark background emulation.

5. Integration Engine
   - Generic HTTP sync.
   - Generic HTTP send.
   - SMTP send via Nodemailer.

6. Optional AI Helper
   - OpenAI-compatible chat completions.
   - Trả JSON subject/preheader/html/text/sampleVariables.

## Data

Local JSON file store:

- `data/templates.json`
- `data/integrations.json`

## Security note

API keys đang nằm trong local JSON. Chỉ dùng cho local/private LAN. Production cần:

- Auth.
- Secret vault/encryption.
- Audit log.
- Rate limit.
- CSRF protection.
- Template HTML sanitizer.
