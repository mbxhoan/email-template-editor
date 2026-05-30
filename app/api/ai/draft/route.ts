import { NextRequest, NextResponse } from 'next/server';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    return NextResponse.json({ error: 'OPENAI_API_KEY is not configured. Copy .env.example to .env.local and add your key, or use the manual editor.' }, { status: 400 });
  }
  const body = await req.json();
  const prompt = String(body.prompt || '').trim();
  if (!prompt) return NextResponse.json({ error: 'Prompt is required' }, { status: 400 });

  const baseUrl = process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1';
  const model = process.env.OPENAI_MODEL || 'gpt-4o-mini';
  const res = await fetch(`${baseUrl}/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({
      model,
      messages: [
        { role: 'system', content: 'You write production-ready responsive HTML email templates. Return compact JSON with keys subject, preheader, html, text, sampleVariables. Do not include markdown fences.' },
        { role: 'user', content: prompt }
      ],
      response_format: { type: 'json_object' }
    })
  });
  const text = await res.text();
  if (!res.ok) return NextResponse.json({ error: text }, { status: 502 });
  const data = JSON.parse(text);
  const content = data.choices?.[0]?.message?.content || '{}';
  return NextResponse.json(JSON.parse(content));
}
