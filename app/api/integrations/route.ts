import { NextRequest, NextResponse } from 'next/server';
import { listIntegrations, saveIntegration } from '@/lib/store';

export const runtime = 'nodejs';

export async function GET() {
  const integrations = await listIntegrations();
  return NextResponse.json({ integrations });
}

export async function POST(req: NextRequest) {
  const body = await req.json();
  const integration = await saveIntegration(body);
  return NextResponse.json({ integration });
}
