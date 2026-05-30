import { NextRequest, NextResponse } from 'next/server';
import { extractVariables, renderTemplate } from '@/lib/template-engine';
import { EmailTemplate } from '@/lib/types';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  const body = await req.json();
  const template = body.template as EmailTemplate;
  const variables = body.variables || template.sampleVariables || {};
  if (!template) return NextResponse.json({ error: 'Template is required' }, { status: 400 });
  const rendered = renderTemplate(template, variables);
  const variablesFound = extractVariables(`${template.subject}\n${template.html}\n${template.text || ''}`, template.syntax);
  return NextResponse.json({ ...rendered, variablesFound });
}
