import { EmailBlock, EmailTemplate, VariableSyntax } from './types';
import { escapeHtml, escapeRegex } from './utils';

export const SYNTAX_PRESETS: Record<string, VariableSyntax> = {
  mustache: { mode: 'mustache', openToken: '{{', closeToken: '}}', namePrefix: '' },
  dollarMustache: { mode: 'dollarMustache', openToken: '{{', closeToken: '}}', namePrefix: '$' },
  brace: { mode: 'brace', openToken: '{', closeToken: '}', namePrefix: '' },
};

function getVariableRegex(syntax: VariableSyntax) {
  if (syntax.mode === 'custom' && syntax.variableRegex) {
    return new RegExp(syntax.variableRegex, 'g');
  }
  const open = escapeRegex(syntax.openToken || '{{');
  const close = escapeRegex(syntax.closeToken || '}}');
  const prefix = escapeRegex(syntax.namePrefix || '');
  return new RegExp(`${open}\\s*${prefix}([a-zA-Z0-9_.-]+)\\s*${close}`, 'g');
}

export function getValueByPath(data: Record<string, unknown>, path: string) {
  return path.split('.').reduce<unknown>((acc, key) => {
    if (acc && typeof acc === 'object' && key in acc) return (acc as Record<string, unknown>)[key];
    return undefined;
  }, data);
}

export function renderString(input: string, data: Record<string, unknown>, syntax: VariableSyntax, htmlEscape = false) {
  const regex = getVariableRegex(syntax);
  return input.replace(regex, (_, key: string) => {
    const value = getValueByPath(data, key);
    if (value === undefined || value === null) return '';
    const text = String(value);
    return htmlEscape ? escapeHtml(text) : text;
  });
}

export function extractVariables(input: string, syntax: VariableSyntax) {
  const regex = getVariableRegex(syntax);
  const variables = new Set<string>();
  let match: RegExpExecArray | null;
  while ((match = regex.exec(input))) {
    variables.add(match[1]);
  }
  return Array.from(variables).sort();
}

function baseEmailShell(body: string, preheader = '') {
  return `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<meta name="supported-color-schemes" content="light dark">
<style>
  body { margin:0; padding:0; background:#f5f7fb; color:#101828; font-family: Arial, Helvetica, sans-serif; }
  .email-wrap { width:100%; background:#f5f7fb; padding:24px 0; }
  .email-card { max-width:640px; margin:0 auto; background:#ffffff; border-radius:20px; overflow:hidden; box-shadow:0 16px 40px rgba(16,24,40,.08); }
  .email-section { padding:28px 32px; }
  .muted { color:#667085; }
  a.btn { display:inline-block; background:#111827; color:#ffffff !important; padding:13px 18px; border-radius:12px; text-decoration:none; font-weight:700; }
  .info { border:1px solid #e5e7eb; background:#f9fafb; border-radius:16px; padding:16px; }
  .qr { max-width:180px; border-radius:16px; border:1px solid #e5e7eb; padding:8px; background:#fff; }
  @media (prefers-color-scheme: dark) {
    body, .email-wrap { background:#0b1020 !important; color:#f9fafb !important; }
    .email-card { background:#111827 !important; }
    .muted { color:#cbd5e1 !important; }
    .info { background:#1f2937 !important; border-color:#374151 !important; }
  }
  @media only screen and (max-width: 640px) {
    .email-section { padding:22px 20px !important; }
    .email-card { border-radius:0 !important; }
  }
</style>
</head>
<body>
<div style="display:none; max-height:0; overflow:hidden; opacity:0;">${escapeHtml(preheader)}</div>
<div class="email-wrap">
  <div class="email-card">
    ${body}
  </div>
</div>
</body>
</html>`;
}

export function blocksToHtml(blocks: EmailBlock[], preheader = '') {
  const body = blocks.map((block) => {
    const p = block.props;
    switch (block.type) {
      case 'banner':
        return `<img src="${escapeHtml(p.imageUrl || 'https://dummyimage.com/1280x420/f3f4f6/111827&text=Email+Banner')}" alt="${escapeHtml(p.alt || 'Banner')}" style="width:100%; display:block;">`;
      case 'heading':
        return `<div class="email-section"><h1 style="margin:0; font-size:28px; line-height:1.25;">${escapeHtml(p.text || 'Tiêu đề email')}</h1>${p.subtext ? `<p class="muted" style="margin:10px 0 0; font-size:15px; line-height:1.6;">${escapeHtml(p.subtext)}</p>` : ''}</div>`;
      case 'text':
        return `<div class="email-section" style="padding-top:0;"><div style="font-size:15px; line-height:1.75;">${(p.html || '<p>Nội dung email...</p>')}</div></div>`;
      case 'button':
        return `<div class="email-section" style="padding-top:0;"><a class="btn" href="${escapeHtml(p.url || '#')}">${escapeHtml(p.label || 'Xem chi tiết')}</a></div>`;
      case 'info':
        return `<div class="email-section" style="padding-top:0;"><div class="info"><strong>${escapeHtml(p.title || 'Thông tin')}</strong><div style="height:8px"></div><div class="muted" style="font-size:14px; line-height:1.7;">${(p.html || 'Mã đơn: {{order_code}}<br>Ngày: {{date}}')}</div></div></div>`;
      case 'qr':
        return `<div class="email-section" style="padding-top:0; text-align:center;"><img class="qr" src="${escapeHtml(p.imageUrl || 'https://api.qrserver.com/v1/create-qr-code/?size=220x220&data={{qr_payload}}')}" alt="QR Code"><p class="muted" style="font-size:13px; margin:10px 0 0;">${escapeHtml(p.caption || 'Quét mã để tiếp tục')}</p></div>`;
      case 'divider':
        return `<div style="height:1px; background:#eaecf0; margin:0 32px;"></div>`;
      case 'footer':
        return `<div class="email-section" style="background:#f9fafb;"><p class="muted" style="font-size:13px; line-height:1.6; margin:0;">${escapeHtml(p.text || 'Bạn nhận được email này vì đã sử dụng dịch vụ của chúng tôi.')}</p></div>`;
      default:
        return '';
    }
  }).join('\n');
  return baseEmailShell(body, preheader);
}

export function renderTemplate(template: EmailTemplate, variables: Record<string, unknown>) {
  const sourceHtml = template.html?.trim() ? template.html : blocksToHtml(template.blocks, template.preheader);
  return {
    subject: renderString(template.subject, variables, template.syntax, false),
    html: renderString(sourceHtml, variables, template.syntax, false),
    text: template.text ? renderString(template.text, variables, template.syntax, false) : '',
  };
}
