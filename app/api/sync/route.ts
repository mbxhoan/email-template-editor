import { NextRequest, NextResponse } from 'next/server';
import { getIntegration, getTemplate } from '@/lib/store';
import { renderTemplate } from '@/lib/template-engine';

export const runtime = 'nodejs';

function jsonSafe(value: string) {
  return JSON.stringify(value).slice(1, -1);
}

function fillText(input: string, values: Record<string, string>) {
  return Object.entries(values).reduce((acc, [key, value]) => acc.replaceAll(`{{${key}}}`, jsonSafe(value)), input);
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const template = await getTemplate(body.templateId);
    if (!template) return NextResponse.json({ error: 'Template not found' }, { status: 404 });
    const integration = await getIntegration(body.integrationId);
    if (!integration) return NextResponse.json({ error: 'Integration not found' }, { status: 404 });

    const config = integration.config as Record<string, any>;
    const rendered = renderTemplate(template, body.variables || template.sampleVariables || {});
    const headers = typeof config.headers === 'object' && config.headers ? config.headers as Record<string, string> : {};

    const defaultBody = JSON.stringify({
      name: '{{name}}',
      alias: '{{slug}}',
      subject: '{{subject}}',
      html: '{{html}}',
      text: '{{text}}'
    });
    const bodyTemplate = String(config.syncBodyTemplate || defaultBody);
    const payload = fillText(bodyTemplate, {
      id: template.id,
      name: template.name,
      slug: template.slug,
      category: template.category,
      description: template.description || '',
      subject: rendered.subject,
      html: rendered.html,
      text: rendered.text || '',
    });

    const res = await fetch(String(config.syncUrl || config.url), {
      method: String(config.syncMethod || config.method || 'POST'),
      headers: { 'Content-Type': 'application/json', ...headers },
      body: payload,
    });
    const responseText = await res.text();
    return NextResponse.json({ ok: res.ok, status: res.status, responsePreview: responseText.slice(0, 2000) }, { status: res.ok ? 200 : 502 });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Sync failed' }, { status: 500 });
  }
}
