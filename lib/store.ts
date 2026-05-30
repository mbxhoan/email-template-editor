import { promises as fs } from 'fs';
import path from 'path';
import { EmailBlock, EmailTemplate, Integration } from './types';
import { SYNTAX_PRESETS, blocksToHtml } from './template-engine';
import { slugify, uid } from './utils';

const dataDir = path.join(process.cwd(), 'data');
const templatesPath = path.join(dataDir, 'templates.json');
const integrationsPath = path.join(dataDir, 'integrations.json');

async function ensureDataDir() {
  await fs.mkdir(dataDir, { recursive: true });
}

async function readJson<T>(filePath: string, fallback: T): Promise<T> {
  try {
    const raw = await fs.readFile(filePath, 'utf-8');
    return JSON.parse(raw) as T;
  } catch {
    await ensureDataDir();
    await fs.writeFile(filePath, JSON.stringify(fallback, null, 2));
    return fallback;
  }
}

async function writeJson<T>(filePath: string, data: T): Promise<T> {
  await ensureDataDir();
  await fs.writeFile(filePath, JSON.stringify(data, null, 2));
  return data;
}

export function defaultBlocks(): EmailBlock[] {
  return [
    { id: uid('block'), type: 'banner', props: { imageUrl: 'https://dummyimage.com/1280x420/e0f2fe/0f172a&text=Welcome+Banner', alt: 'Welcome banner' } },
    { id: uid('block'), type: 'heading', props: { text: 'Xin chào {{name}}', subtext: 'Cảm ơn bạn đã đồng hành cùng chúng tôi.' } },
    { id: uid('block'), type: 'text', props: { html: '<p>Đây là phần nội dung chính của email. Bạn có thể chỉnh trực tiếp HTML hoặc dùng block canvas để tạo bố cục nhanh.</p>' } },
    { id: uid('block'), type: 'info', props: { title: 'Thông tin cần lưu ý', html: 'Mã tham chiếu: {{reference_code}}<br>Thời gian: {{date}}' } },
    { id: uid('block'), type: 'button', props: { label: 'Xem chi tiết', url: '{{action_url}}' } },
    { id: uid('block'), type: 'footer', props: { text: 'Nếu bạn cần hỗ trợ, vui lòng phản hồi email này.' } },
  ];
}

export function makeDefaultTemplate(): EmailTemplate {
  const now = new Date().toISOString();
  const blocks = defaultBlocks();
  return {
    id: uid('tpl'),
    name: 'Booking Confirmation Demo',
    slug: 'booking-confirmation-demo',
    category: 'transactional',
    description: 'Template mẫu để test preview, variables, export và gửi thử.',
    subject: 'Xác nhận yêu cầu của {{name}}',
    preheader: 'Thông tin xác nhận và bước tiếp theo.',
    html: blocksToHtml(blocks, 'Thông tin xác nhận và bước tiếp theo.'),
    text: 'Xin chào {{name}}, yêu cầu của bạn đã được ghi nhận. Mã tham chiếu: {{reference_code}}.',
    syntax: SYNTAX_PRESETS.mustache,
    sampleVariables: {
      name: 'Nguyễn Minh Anh',
      reference_code: 'BK-2026-0001',
      date: '30/05/2026 14:30',
      action_url: 'https://example.com/booking/BK-2026-0001',
      qr_payload: 'BK-2026-0001'
    },
    blocks,
    createdAt: now,
    updatedAt: now,
  };
}

export async function listTemplates() {
  return readJson<EmailTemplate[]>(templatesPath, [makeDefaultTemplate()]);
}

export async function getTemplate(id: string) {
  const all = await listTemplates();
  return all.find(t => t.id === id) || null;
}

export async function saveTemplate(input: Partial<EmailTemplate>) {
  const all = await listTemplates();
  const now = new Date().toISOString();
  if (input.id) {
    const idx = all.findIndex(t => t.id === input.id);
    if (idx >= 0) {
      all[idx] = {
        ...all[idx],
        ...input,
        slug: input.slug || slugify(input.name || all[idx].name),
        updatedAt: now,
      } as EmailTemplate;
      await writeJson(templatesPath, all);
      return all[idx];
    }
  }
  const blocks = input.blocks?.length ? input.blocks : defaultBlocks();
  const tpl: EmailTemplate = {
    id: uid('tpl'),
    name: input.name || 'Untitled Template',
    slug: input.slug || slugify(input.name || 'Untitled Template'),
    category: input.category || 'transactional',
    description: input.description || '',
    subject: input.subject || 'New email for {{name}}',
    preheader: input.preheader || '',
    html: input.html || blocksToHtml(blocks, input.preheader || ''),
    text: input.text || '',
    syntax: input.syntax || SYNTAX_PRESETS.mustache,
    sampleVariables: input.sampleVariables || { name: 'Demo User' },
    blocks,
    createdAt: now,
    updatedAt: now,
  };
  all.unshift(tpl);
  await writeJson(templatesPath, all);
  return tpl;
}

export async function deleteTemplate(id: string) {
  const all = await listTemplates();
  await writeJson(templatesPath, all.filter(t => t.id !== id));
}

export async function listIntegrations() {
  return readJson<Integration[]>(integrationsPath, []);
}

export async function getIntegration(id: string) {
  const all = await listIntegrations();
  return all.find(i => i.id === id) || null;
}

export async function saveIntegration(input: Partial<Integration>) {
  const all = await listIntegrations();
  const now = new Date().toISOString();
  if (input.id) {
    const idx = all.findIndex(i => i.id === input.id);
    if (idx >= 0) {
      all[idx] = { ...all[idx], ...input, updatedAt: now } as Integration;
      await writeJson(integrationsPath, all);
      return all[idx];
    }
  }
  const integration: Integration = {
    id: uid('int'),
    name: input.name || 'Generic API',
    type: input.type || 'generic_api',
    enabled: input.enabled ?? true,
    config: input.config || {},
    createdAt: now,
    updatedAt: now,
  };
  all.unshift(integration);
  await writeJson(integrationsPath, all);
  return integration;
}

export async function deleteIntegration(id: string) {
  const all = await listIntegrations();
  await writeJson(integrationsPath, all.filter(i => i.id !== id));
}
