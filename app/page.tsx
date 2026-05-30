'use client';

import { useEffect, useMemo, useState } from 'react';
import type { EmailBlock, EmailTemplate, Integration, VariableMode } from '@/lib/types';
import { SYNTAX_PRESETS, blocksToHtml, extractVariables } from '@/lib/template-engine';
import { uid, safeJsonParse, slugify } from '@/lib/utils';

type ViewTab = 'editor' | 'canvas' | 'variables' | 'integrations' | 'test' | 'ai';
type Device = 'mobile' | 'tablet' | 'desktop';
type Theme = 'light' | 'dark';

const emptyTemplate: Partial<EmailTemplate> = {
  name: 'Untitled Template',
  slug: 'untitled-template',
  category: 'transactional',
  subject: 'Xin chào {{name}}',
  preheader: '',
  html: '',
  text: '',
  syntax: SYNTAX_PRESETS.mustache,
  sampleVariables: { name: 'Demo User' },
  blocks: [],
};

const blockDefaults: Record<EmailBlock['type'], Record<string, string>> = {
  banner: { imageUrl: 'https://dummyimage.com/1280x420/e0f2fe/0f172a&text=Email+Banner', alt: 'Banner' },
  heading: { text: 'Xin chào {{name}}', subtext: 'Nội dung phụ ngắn gọn.' },
  text: { html: '<p>Thêm nội dung email tại đây...</p>' },
  button: { label: 'Xem chi tiết', url: '{{action_url}}' },
  info: { title: 'Thông tin', html: 'Mã tham chiếu: {{reference_code}}<br>Ngày: {{date}}' },
  qr: { imageUrl: 'https://api.qrserver.com/v1/create-qr-code/?size=220x220&data={{qr_payload}}', caption: 'Quét mã để tiếp tục' },
  divider: {},
  footer: { text: 'Bạn nhận được email này vì đã sử dụng dịch vụ của chúng tôi.' },
};

function esc(input: string) {
  return input.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function valueByPath(obj: Record<string, unknown>, path: string) {
  return path.split('.').reduce<any>((acc, key) => (acc && typeof acc === 'object' ? acc[key] : undefined), obj);
}

function renderLocal(source: string, variables: Record<string, unknown>, template: EmailTemplate) {
  const syntax = template.syntax || SYNTAX_PRESETS.mustache;
  const regex = new RegExp(`${esc(syntax.openToken || '{{')}\\s*${esc(syntax.namePrefix || '')}([a-zA-Z0-9_.-]+)\\s*${esc(syntax.closeToken || '}}')}`, 'g');
  return source.replace(regex, (_m, key) => {
    const value = valueByPath(variables, key);
    return value === undefined || value === null ? '' : String(value);
  });
}

function toBase64Utf8(value: string) {
  return btoa(unescape(encodeURIComponent(value)));
}

async function api<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(url, { ...options, headers: { 'Content-Type': 'application/json', ...(options?.headers || {}) } });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error || `Request failed: ${res.status}`);
  return json as T;
}

export default function HomePage() {
  const [templates, setTemplates] = useState<EmailTemplate[]>([]);
  const [selectedId, setSelectedId] = useState('');
  const [draft, setDraft] = useState<EmailTemplate | null>(null);
  const [tab, setTab] = useState<ViewTab>('editor');
  const [device, setDevice] = useState<Device>('desktop');
  const [theme, setTheme] = useState<Theme>('light');
  const [query, setQuery] = useState('');
  const [variableJson, setVariableJson] = useState('{}');
  const [integrations, setIntegrations] = useState<Integration[]>([]);
  const [integrationDraft, setIntegrationDraft] = useState<Partial<Integration>>({ name: 'Generic API', type: 'generic_api', enabled: true, config: {} });
  const [integrationConfigJson, setIntegrationConfigJson] = useState('{\n  "url": "https://api.example.com/templates",\n  "method": "POST",\n  "headers": {\n    "Authorization": "Bearer YOUR_TOKEN"\n  },\n  "syncBodyTemplate": "{\\\"name\\\":\\\"{{name}}\\\",\\\"subject\\\":\\\"{{subject}}\\\",\\\"html\\\":\\\"{{html}}\\\"}",\n  "sendUrl": "https://api.example.com/send",\n  "sendMethod": "POST"\n}');
  const [selectedIntegrationId, setSelectedIntegrationId] = useState('');
  const [testTo, setTestTo] = useState('');
  const [testFrom, setTestFrom] = useState('');
  const [status, setStatus] = useState<{ type: 'ok' | 'error' | 'info'; message: string }>({ type: 'info', message: 'Ready' });
  const [aiPrompt, setAiPrompt] = useState('Tạo email xác nhận đặt phòng khách sạn song ngữ Việt/Anh, dùng biến {{name}}, {{booking_code}}, {{checkin}}, {{checkout}}, {{room_name}}, {{action_url}}. Giọng văn thân thiện, chuyên nghiệp, minimal.');

  async function loadAll() {
    const t = await api<{ templates: EmailTemplate[] }>('/api/templates');
    setTemplates(t.templates);
    const first = t.templates[0];
    if (first) {
      setSelectedId(first.id);
      setDraft(first);
      setVariableJson(JSON.stringify(first.sampleVariables || {}, null, 2));
    }
    const i = await api<{ integrations: Integration[] }>('/api/integrations');
    setIntegrations(i.integrations);
    setSelectedIntegrationId(i.integrations[0]?.id || '');
  }

  useEffect(() => {
    loadAll().catch((err) => setStatus({ type: 'error', message: err.message }));
  }, []);

  useEffect(() => {
    if (!selectedId) return;
    const item = templates.find((t) => t.id === selectedId);
    if (item) {
      setDraft(JSON.parse(JSON.stringify(item)));
      setVariableJson(JSON.stringify(item.sampleVariables || {}, null, 2));
    }
  }, [selectedId, templates]);

  const filteredTemplates = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return templates;
    return templates.filter((t) => `${t.name} ${t.slug} ${t.category} ${t.description}`.toLowerCase().includes(q));
  }, [templates, query]);

  const variables = useMemo(() => safeJsonParse<Record<string, unknown>>(variableJson, {}), [variableJson]);

  const renderedHtml = useMemo(() => {
    if (!draft) return '';
    const html = draft.html?.trim() ? draft.html : blocksToHtml(draft.blocks || [], draft.preheader || '');
    return renderLocal(html, variables, draft);
  }, [draft, variables]);

  const variablesFound = useMemo(() => {
    if (!draft) return [];
    try {
      return extractVariables(`${draft.subject}\n${draft.html}\n${draft.text || ''}`, draft.syntax || SYNTAX_PRESETS.mustache);
    } catch {
      return [];
    }
  }, [draft]);

  function updateDraft(patch: Partial<EmailTemplate>) {
    if (!draft) return;
    setDraft({ ...draft, ...patch });
  }

  async function saveDraft() {
    if (!draft) return;
    const payload = { ...draft, sampleVariables: variables, slug: draft.slug || slugify(draft.name) };
    const res = await api<{ template: EmailTemplate }>(`/api/templates/${draft.id}`, { method: 'PUT', body: JSON.stringify(payload) });
    setTemplates((prev) => prev.map((t) => (t.id === res.template.id ? res.template : t)));
    setDraft(res.template);
    setStatus({ type: 'ok', message: 'Đã lưu template.' });
  }

  async function createTemplate() {
    const res = await api<{ template: EmailTemplate }>('/api/templates', { method: 'POST', body: JSON.stringify(emptyTemplate) });
    setTemplates((prev) => [res.template, ...prev]);
    setSelectedId(res.template.id);
    setStatus({ type: 'ok', message: 'Đã tạo template mới.' });
  }

  async function duplicateTemplate() {
    if (!draft) return;
    const clone = { ...draft, id: undefined, name: `${draft.name} Copy`, slug: `${draft.slug}-copy` } as any;
    const res = await api<{ template: EmailTemplate }>('/api/templates', { method: 'POST', body: JSON.stringify(clone) });
    setTemplates((prev) => [res.template, ...prev]);
    setSelectedId(res.template.id);
    setStatus({ type: 'ok', message: 'Đã duplicate template.' });
  }

  async function removeTemplate() {
    if (!draft || !confirm(`Xoá template "${draft.name}"?`)) return;
    await api(`/api/templates/${draft.id}`, { method: 'DELETE' });
    const next = templates.filter((t) => t.id !== draft.id);
    setTemplates(next);
    setSelectedId(next[0]?.id || '');
    setDraft(next[0] || null);
    setStatus({ type: 'ok', message: 'Đã xoá template.' });
  }

  function exportHtml() {
    if (!draft) return;
    const encoded = toBase64Utf8(JSON.stringify(variables));
    window.open(`/api/export/${draft.id}?variables=${encodeURIComponent(encoded)}`, '_blank');
  }

  function syncHtmlFromBlocks() {
    if (!draft) return;
    updateDraft({ html: blocksToHtml(draft.blocks || [], draft.preheader || '') });
    setStatus({ type: 'ok', message: 'Đã regenerate HTML từ canvas blocks.' });
  }

  function addBlock(type: EmailBlock['type']) {
    if (!draft) return;
    updateDraft({ blocks: [...(draft.blocks || []), { id: uid('block'), type, props: blockDefaults[type] }] });
  }

  function updateBlock(id: string, props: Record<string, string>) {
    if (!draft) return;
    updateDraft({ blocks: (draft.blocks || []).map((b) => (b.id === id ? { ...b, props: { ...b.props, ...props } } : b)) });
  }

  function moveBlock(id: string, dir: -1 | 1) {
    if (!draft) return;
    const arr = [...(draft.blocks || [])];
    const idx = arr.findIndex((b) => b.id === id);
    const next = idx + dir;
    if (idx < 0 || next < 0 || next >= arr.length) return;
    [arr[idx], arr[next]] = [arr[next], arr[idx]];
    updateDraft({ blocks: arr });
  }

  function removeBlock(id: string) {
    if (!draft) return;
    updateDraft({ blocks: (draft.blocks || []).filter((b) => b.id !== id) });
  }

  async function saveIntegration() {
    const config = safeJsonParse<Record<string, unknown>>(integrationConfigJson, {});
    const payload = { ...integrationDraft, config };
    const method = integrationDraft.id ? 'PUT' : 'POST';
    const url = integrationDraft.id ? `/api/integrations/${integrationDraft.id}` : '/api/integrations';
    const res = await api<{ integration: Integration }>(url, { method, body: JSON.stringify(payload) });
    setIntegrations((prev) => (integrationDraft.id ? prev.map((i) => (i.id === res.integration.id ? res.integration : i)) : [res.integration, ...prev]));
    setIntegrationDraft(res.integration);
    setSelectedIntegrationId(res.integration.id);
    setStatus({ type: 'ok', message: 'Đã lưu integration.' });
  }

  function editIntegration(item: Integration) {
    setIntegrationDraft(item);
    setIntegrationConfigJson(JSON.stringify(item.config || {}, null, 2));
  }

  async function deleteIntegration(item: Integration) {
    if (!confirm(`Xoá integration "${item.name}"?`)) return;
    await api(`/api/integrations/${item.id}`, { method: 'DELETE' });
    setIntegrations((prev) => prev.filter((i) => i.id !== item.id));
    setStatus({ type: 'ok', message: 'Đã xoá integration.' });
  }

  async function syncTemplate() {
    if (!draft || !selectedIntegrationId) return setStatus({ type: 'error', message: 'Chọn integration trước.' });
    const res = await api<any>('/api/sync', { method: 'POST', body: JSON.stringify({ templateId: draft.id, integrationId: selectedIntegrationId, variables }) });
    setStatus({ type: res.ok ? 'ok' : 'error', message: `Sync response ${res.status}: ${res.responsePreview || 'OK'}` });
  }

  async function sendTest() {
    if (!draft) return;
    if (!testTo) return setStatus({ type: 'error', message: 'Nhập email nhận test.' });
    const res = await api<any>('/api/send-test', { method: 'POST', body: JSON.stringify({ templateId: draft.id, integrationId: selectedIntegrationId || undefined, to: testTo, from: testFrom || undefined, variables }) });
    setStatus({ type: res.ok ? 'ok' : 'error', message: `Send test: ${res.messageId || res.responsePreview || 'Done'}` });
  }

  async function generateAiDraft() {
    try {
      const res = await api<any>('/api/ai/draft', { method: 'POST', body: JSON.stringify({ prompt: aiPrompt }) });
      if (!draft) return;
      updateDraft({
        subject: res.subject || draft.subject,
        preheader: res.preheader || draft.preheader,
        html: res.html || draft.html,
        text: res.text || draft.text,
        sampleVariables: res.sampleVariables || draft.sampleVariables,
      });
      if (res.sampleVariables) setVariableJson(JSON.stringify(res.sampleVariables, null, 2));
      setStatus({ type: 'ok', message: 'AI draft đã được áp vào template hiện tại.' });
    } catch (err) {
      setStatus({ type: 'error', message: err instanceof Error ? err.message : 'AI draft failed' });
    }
  }

  if (!draft) {
    return <div className="main"><button className="btn primary" onClick={createTemplate}>Tạo template đầu tiên</button></div>;
  }

  return (
    <div className="app">
      <aside className="sidebar">
        <div className="brand"><div className="logo" /><div><h1>AI Email Template Studio</h1><p>Local-first template editor</p></div></div>
        <input className="search" placeholder="Tìm template..." value={query} onChange={(e) => setQuery(e.target.value)} />
        <div style={{ display: 'flex', gap: 8, marginTop: 12 }}><button className="btn small primary" onClick={createTemplate}>+ New</button><button className="btn small" onClick={loadAll}>Reload</button></div>
        <div className="template-list">
          {filteredTemplates.map((t) => (
            <button key={t.id} className={`template-card ${t.id === selectedId ? 'active' : ''}`} onClick={() => setSelectedId(t.id)}>
              <strong>{t.name}</strong><small>{t.category} · {t.slug}</small>
            </button>
          ))}
        </div>
      </aside>

      <main className="main">
        <section className="topbar">
          <div><strong>{draft.name}</strong><div className="help">Updated {new Date(draft.updatedAt).toLocaleString()} · Variables: {variablesFound.join(', ') || 'none'}</div></div>
          <div className="actions"><button className="btn" onClick={saveDraft}>Save</button><button className="btn" onClick={duplicateTemplate}>Duplicate</button><button className="btn blue" onClick={exportHtml}>Export HTML</button><button className="btn" onClick={syncTemplate}>Sync API</button><button className="btn danger" onClick={removeTemplate}>Delete</button></div>
        </section>

        <div className="tabs">
          {(['editor','canvas','variables','integrations','test','ai'] as ViewTab[]).map((x) => <button key={x} className={`tab ${tab === x ? 'active' : ''}`} onClick={() => setTab(x)}>{x}</button>)}
        </div>

        <div className="grid">
          <section className="panel">
            {tab === 'editor' && <EditorTab draft={draft} updateDraft={updateDraft} />}
            {tab === 'canvas' && <CanvasTab draft={draft} addBlock={addBlock} updateBlock={updateBlock} moveBlock={moveBlock} removeBlock={removeBlock} syncHtmlFromBlocks={syncHtmlFromBlocks} />}
            {tab === 'variables' && <VariablesTab variableJson={variableJson} setVariableJson={setVariableJson} variablesFound={variablesFound} />}
            {tab === 'integrations' && <IntegrationsTab integrations={integrations} integrationDraft={integrationDraft} setIntegrationDraft={setIntegrationDraft} integrationConfigJson={integrationConfigJson} setIntegrationConfigJson={setIntegrationConfigJson} saveIntegration={saveIntegration} editIntegration={editIntegration} deleteIntegration={deleteIntegration} />}
            {tab === 'test' && <TestTab integrations={integrations} selectedIntegrationId={selectedIntegrationId} setSelectedIntegrationId={setSelectedIntegrationId} testTo={testTo} setTestTo={setTestTo} testFrom={testFrom} setTestFrom={setTestFrom} sendTest={sendTest} syncTemplate={syncTemplate} />}
            {tab === 'ai' && <AiTab aiPrompt={aiPrompt} setAiPrompt={setAiPrompt} generateAiDraft={generateAiDraft} />}
          </section>

          <section className="panel">
            <div className="preview-toolbar">
              <div><h2 style={{ margin: 0 }}>Live preview</h2><div className="help">Subject: {renderLocal(draft.subject, variables, draft)}</div></div>
              <div className="actions">
                {(['mobile','tablet','desktop'] as Device[]).map((x) => <button key={x} className={`btn small ${device === x ? 'primary' : ''}`} onClick={() => setDevice(x)}>{x}</button>)}
                {(['light','dark'] as Theme[]).map((x) => <button key={x} className={`btn small ${theme === x ? 'primary' : ''}`} onClick={() => setTheme(x)}>{x}</button>)}
              </div>
            </div>
            <div className={`preview-wrap ${theme}`}><div className={`device ${device}`}><iframe title="email-preview" srcDoc={renderedHtml} /></div></div>
          </section>
        </div>

        <div className={`status ${status.type === 'ok' ? 'ok' : status.type === 'error' ? 'error' : ''}`}>{status.message}</div>
        <div className="footer-note">Data được lưu local trong thư mục <span className="kbd">data/*.json</span>. Không đưa secret lên production nếu chưa thêm encryption/permission.</div>
      </main>
    </div>
  );
}

function EditorTab({ draft, updateDraft }: { draft: EmailTemplate; updateDraft: (patch: Partial<EmailTemplate>) => void }) {
  return <div>
    <h2>Template editor</h2>
    <div className="row"><div className="field"><label>Name</label><input className="input" value={draft.name} onChange={(e) => updateDraft({ name: e.target.value, slug: slugify(e.target.value) })} /></div><div className="field"><label>Slug</label><input className="input" value={draft.slug} onChange={(e) => updateDraft({ slug: e.target.value })} /></div></div>
    <div className="row"><div className="field"><label>Category</label><input className="input" value={draft.category} onChange={(e) => updateDraft({ category: e.target.value })} /></div><div className="field"><label>Variable syntax</label><select className="select" value={draft.syntax.mode} onChange={(e) => updateDraft({ syntax: { ...(e.target.value === 'custom' ? draft.syntax : (SYNTAX_PRESETS as Record<string, any>)[e.target.value]), mode: e.target.value as VariableMode } })}><option value="mustache">Double braces</option><option value="dollarMustache">Dollar braces</option><option value="brace">Single braces</option><option value="custom">Custom</option></select></div></div>
    <div className="row"><div className="field"><label>Open token</label><input className="input" value={draft.syntax.openToken} onChange={(e) => updateDraft({ syntax: { ...draft.syntax, openToken: e.target.value } })} /></div><div className="field"><label>Close token</label><input className="input" value={draft.syntax.closeToken} onChange={(e) => updateDraft({ syntax: { ...draft.syntax, closeToken: e.target.value } })} /></div></div>
    <div className="field"><label>Name prefix</label><input className="input" value={draft.syntax.namePrefix || ''} placeholder="Ví dụ $ nếu dùng dollar braces" onChange={(e) => updateDraft({ syntax: { ...draft.syntax, namePrefix: e.target.value } })} /></div>
    <div className="field"><label>Subject</label><input className="input" value={draft.subject} onChange={(e) => updateDraft({ subject: e.target.value })} /></div>
    <div className="field"><label>Preheader</label><input className="input" value={draft.preheader || ''} onChange={(e) => updateDraft({ preheader: e.target.value })} /></div>
    <div className="field"><label>HTML</label><textarea className="textarea html-editor" value={draft.html} onChange={(e) => updateDraft({ html: e.target.value })} /></div>
    <div className="field"><label>Text fallback</label><textarea className="textarea" value={draft.text || ''} onChange={(e) => updateDraft({ text: e.target.value })} /></div>
  </div>;
}

function CanvasTab(props: { draft: EmailTemplate; addBlock: (type: EmailBlock['type']) => void; updateBlock: (id: string, props: Record<string, string>) => void; moveBlock: (id: string, dir: -1 | 1) => void; removeBlock: (id: string) => void; syncHtmlFromBlocks: () => void }) {
  const { draft, addBlock, updateBlock, moveBlock, removeBlock, syncHtmlFromBlocks } = props;
  const blockTypes = Object.keys(blockDefaults) as EmailBlock['type'][];
  return <div><h2>Canvas block editor</h2><div className="notice">Bản MVP dùng block list + nút lên/xuống thay cho kéo thả thật. Sau này có thể thay bằng editor dạng GrapesJS/Unlayer.</div><div className="actions" style={{ margin: '12px 0' }}>{blockTypes.map((type) => <button key={type} className="btn small" onClick={() => addBlock(type)}>+ {type}</button>)}<button className="btn small primary" onClick={syncHtmlFromBlocks}>Regenerate HTML</button></div><div className="block-list">{(draft.blocks || []).map((b, idx) => <div className="block" key={b.id}><div className="block-head"><strong>{idx + 1}. {b.type}</strong><div className="actions"><button className="btn small" onClick={() => moveBlock(b.id, -1)}>↑</button><button className="btn small" onClick={() => moveBlock(b.id, 1)}>↓</button><button className="btn small danger" onClick={() => removeBlock(b.id)}>X</button></div></div>{Object.keys(blockDefaults[b.type]).map((key) => <div className="field" key={key}><label>{key}</label><textarea className="textarea" value={b.props[key] || ''} onChange={(e) => updateBlock(b.id, { [key]: e.target.value })} /></div>)}</div>)}</div></div>;
}

function VariablesTab({ variableJson, setVariableJson, variablesFound }: { variableJson: string; setVariableJson: (v: string) => void; variablesFound: string[] }) {
  return <div><h2>Sample variables</h2><div className="notice">Điền JSON mẫu để preview. Các biến tìm thấy: {variablesFound.join(', ') || 'none'}.</div><div className="field" style={{ marginTop: 12 }}><label>Sample JSON</label><textarea className="textarea html-editor" value={variableJson} onChange={(e) => setVariableJson(e.target.value)} /></div></div>;
}

function IntegrationsTab(props: { integrations: Integration[]; integrationDraft: Partial<Integration>; setIntegrationDraft: (i: Partial<Integration>) => void; integrationConfigJson: string; setIntegrationConfigJson: (v: string) => void; saveIntegration: () => void; editIntegration: (i: Integration) => void; deleteIntegration: (i: Integration) => void }) {
  const { integrations, integrationDraft, setIntegrationDraft, integrationConfigJson, setIntegrationConfigJson, saveIntegration, editIntegration, deleteIntegration } = props;
  return <div><h2>Integrations</h2><div className="notice">Generic API cho phép sync tới Postmark/SendGrid/Mailchimp hoặc nền tảng bất kỳ nếu bạn cấu hình URL, method, headers và body template. SMTP chỉ dùng cho gửi test.</div><div className="row" style={{ marginTop: 12 }}><div className="field"><label>Name</label><input className="input" value={integrationDraft.name || ''} onChange={(e) => setIntegrationDraft({ ...integrationDraft, name: e.target.value })} /></div><div className="field"><label>Type</label><select className="select" value={integrationDraft.type || 'generic_api'} onChange={(e) => setIntegrationDraft({ ...integrationDraft, type: e.target.value as Integration['type'] })}><option value="generic_api">Generic API</option><option value="postmark">Postmark preset</option><option value="sendgrid">SendGrid preset</option><option value="mailchimp">Mailchimp preset</option><option value="smtp">SMTP</option></select></div></div><div className="field"><label>Config JSON</label><textarea className="textarea html-editor" value={integrationConfigJson} onChange={(e) => setIntegrationConfigJson(e.target.value)} /></div><button className="btn primary" onClick={saveIntegration}>Save integration</button><h2 style={{ marginTop: 18 }}>Saved</h2>{integrations.map((i) => <div className="integration-card" key={i.id}><header><div><strong>{i.name}</strong><div className="help">{i.type} · {i.enabled ? 'enabled' : 'disabled'}</div></div><div className="actions"><button className="btn small" onClick={() => editIntegration(i)}>Edit</button><button className="btn small danger" onClick={() => deleteIntegration(i)}>Delete</button></div></header></div>)}</div>;
}

function TestTab(props: { integrations: Integration[]; selectedIntegrationId: string; setSelectedIntegrationId: (v: string) => void; testTo: string; setTestTo: (v: string) => void; testFrom: string; setTestFrom: (v: string) => void; sendTest: () => void; syncTemplate: () => void }) {
  const { integrations, selectedIntegrationId, setSelectedIntegrationId, testTo, setTestTo, testFrom, setTestFrom, sendTest, syncTemplate } = props;
  return <div><h2>Send test / Sync</h2><div className="field"><label>Integration</label><select className="select" value={selectedIntegrationId} onChange={(e) => setSelectedIntegrationId(e.target.value)}><option value="">Chọn integration</option>{integrations.map((i) => <option key={i.id} value={i.id}>{i.name} ({i.type})</option>)}</select></div><div className="field"><label>To email</label><input className="input" value={testTo} onChange={(e) => setTestTo(e.target.value)} placeholder="you@example.com" /></div><div className="field"><label>From email optional</label><input className="input" value={testFrom} onChange={(e) => setTestFrom(e.target.value)} placeholder="no-reply@domain.com" /></div><div className="actions"><button className="btn primary" onClick={sendTest}>Send test</button><button className="btn" onClick={syncTemplate}>Sync template API</button></div></div>;
}

function AiTab({ aiPrompt, setAiPrompt, generateAiDraft }: { aiPrompt: string; setAiPrompt: (v: string) => void; generateAiDraft: () => void }) {
  return <div><h2>AI draft helper</h2><div className="notice">Tính năng này optional. Copy <span className="kbd">.env.example</span> thành <span className="kbd">.env.local</span> và thêm OPENAI_API_KEY nếu muốn AI tự sinh subject/html/text/sample variables.</div><div className="field" style={{ marginTop: 12 }}><label>Prompt</label><textarea className="textarea html-editor" value={aiPrompt} onChange={(e) => setAiPrompt(e.target.value)} /></div><button className="btn primary" onClick={generateAiDraft}>Generate with AI</button></div>;
}
