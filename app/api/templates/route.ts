import { NextRequest, NextResponse } from 'next/server';
import { listTemplates, saveTemplate } from '@/lib/store';

export const runtime = 'nodejs';

export async function GET() {
  const templates = await listTemplates();
  return NextResponse.json({ templates });
}

export async function POST(req: NextRequest) {
  const body = await req.json();
  const template = await saveTemplate(body);
  return NextResponse.json({ template });
}
