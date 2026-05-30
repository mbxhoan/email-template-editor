import { NextRequest, NextResponse } from 'next/server';
import { deleteIntegration, getIntegration, saveIntegration } from '@/lib/store';

export const runtime = 'nodejs';

export async function GET(_: NextRequest, { params }: { params: { id: string } }) {
  const integration = await getIntegration(params.id);
  if (!integration) return NextResponse.json({ error: 'Integration not found' }, { status: 404 });
  return NextResponse.json({ integration });
}

export async function PUT(req: NextRequest, { params }: { params: { id: string } }) {
  const body = await req.json();
  const integration = await saveIntegration({ ...body, id: params.id });
  return NextResponse.json({ integration });
}

export async function DELETE(_: NextRequest, { params }: { params: { id: string } }) {
  await deleteIntegration(params.id);
  return NextResponse.json({ ok: true });
}
