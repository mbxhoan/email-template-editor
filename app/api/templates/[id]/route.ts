import { NextRequest, NextResponse } from 'next/server';
import { deleteTemplate, getTemplate, saveTemplate } from '@/lib/store';

export const runtime = 'nodejs';

export async function GET(_: NextRequest, { params }: { params: { id: string } }) {
  const template = await getTemplate(params.id);
  if (!template) return NextResponse.json({ error: 'Template not found' }, { status: 404 });
  return NextResponse.json({ template });
}

export async function PUT(req: NextRequest, { params }: { params: { id: string } }) {
  const body = await req.json();
  const template = await saveTemplate({ ...body, id: params.id });
  return NextResponse.json({ template });
}

export async function DELETE(_: NextRequest, { params }: { params: { id: string } }) {
  await deleteTemplate(params.id);
  return NextResponse.json({ ok: true });
}
