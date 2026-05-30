import { NextRequest, NextResponse } from 'next/server';
import nodemailer from 'nodemailer';
import { getIntegration, getTemplate } from '@/lib/store';
import { renderTemplate } from '@/lib/template-engine';

export const runtime = 'nodejs';

type SendBody = {
  templateId: string;
  integrationId?: string;
  to: string;
  from?: string;
  variables?: Record<string, unknown>;
  smtp?: Record<string, any>;
};

async function sendViaSmtp(config: Record<string, any>, opts: { to: string; from: string; subject: string; html: string; text?: string }) {
  const transporter = nodemailer.createTransport({
    host: String(config.host || ''),
    port: Number(config.port || 587),
    secure: Boolean(config.secure),
    auth: config.user ? { user: String(config.user), pass: String(config.pass || '') } : undefined,
  });
  return transporter.sendMail(opts);
}

function jsonSafe(value: string) {
  return JSON.stringify(value || '').slice(1, -1);
}

async function sendViaGenericApi(config: Record<string, any>, payload: Record<string, any>) {
  const headers = typeof config.headers === 'object' && config.headers ? config.headers as Record<string, string> : {};
  const bodyTemplate = typeof config.sendBodyTemplate === 'string' ? config.sendBodyTemplate : JSON.stringify({
    to: '{{to}}',
    from: '{{from}}',
    subject: '{{subject}}',
    html: '{{html}}',
    text: '{{text}}'
  });
  const filled = bodyTemplate
    .replaceAll('{{to}}', jsonSafe(payload.to))
    .replaceAll('{{from}}', jsonSafe(payload.from))
    .replaceAll('{{subject}}', jsonSafe(payload.subject))
    .replaceAll('{{html}}', jsonSafe(payload.html))
    .replaceAll('{{text}}', jsonSafe(payload.text || ''));
  const res = await fetch(String(config.sendUrl || config.url), {
    method: String(config.sendMethod || config.method || 'POST'),
    headers: { 'Content-Type': 'application/json', ...headers },
    body: filled,
  });
  const text = await res.text();
  return { ok: res.ok, status: res.status, text };
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json() as SendBody;
    const template = await getTemplate(body.templateId);
    if (!template) return NextResponse.json({ error: 'Template not found' }, { status: 404 });
    const rendered = renderTemplate(template, body.variables || template.sampleVariables || {});

    let integrationConfig: Record<string, any> | null = body.smtp || null;
    let integrationType = body.smtp ? 'smtp' : '';
    if (body.integrationId) {
      const integration = await getIntegration(body.integrationId);
      if (!integration) return NextResponse.json({ error: 'Integration not found' }, { status: 404 });
      integrationConfig = integration.config as Record<string, any>;
      integrationType = integration.type;
    }
    if (!integrationConfig) return NextResponse.json({ error: 'SMTP config or integrationId is required' }, { status: 400 });

    const from = body.from || String(integrationConfig.from || integrationConfig.defaultFrom || 'no-reply@example.com');
    if (integrationType === 'smtp') {
      const info = await sendViaSmtp(integrationConfig, { to: body.to, from, subject: rendered.subject, html: rendered.html, text: rendered.text });
      return NextResponse.json({ ok: true, messageId: info.messageId });
    }
    const api = await sendViaGenericApi(integrationConfig, { to: body.to, from, subject: rendered.subject, html: rendered.html, text: rendered.text });
    return NextResponse.json({ ok: api.ok, status: api.status, responsePreview: api.text.slice(0, 1000) }, { status: api.ok ? 200 : 502 });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Send failed' }, { status: 500 });
  }
}
