import { NextRequest, NextResponse } from 'next/server';
import { getTemplate } from '@/lib/store';
import { renderTemplate } from '@/lib/template-engine';

export const runtime = 'nodejs';

export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  const template = await getTemplate(params.id);
  if (!template) return NextResponse.json({ error: 'Template not found' }, { status: 404 });
  const url = new URL(req.url);
  let variables = template.sampleVariables;
  const encoded = url.searchParams.get('variables');
  if (encoded) {
    try { variables = JSON.parse(Buffer.from(encoded, 'base64').toString('utf-8')); } catch {}
  }
  const rendered = renderTemplate(template, variables || {});
  return new NextResponse(rendered.html, {
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Content-Disposition': `attachment; filename="${template.slug || template.id}.html"`,
    },
  });
}
