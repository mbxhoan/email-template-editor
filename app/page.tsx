'use client';

import { useEffect, useMemo, useState } from 'react';
import type { EmailBlock, EmailTemplate, Integration, VariableMode } from '@/lib/types';
import { SYNTAX_PRESETS, blocksToHtml, extractVariables } from '@/lib/template-engine';
import { uid, safeJsonParse, slugify } from '@/lib/utils';

type ViewTab = 'properties' | 'variables' | 'integrations' | 'test' | 'ai';
type Device = 'mobile' | 'tablet' | 'desktop';
type Theme = 'light' | 'dark';

const emptyTemplate: Partial<EmailTemplate> = {
  name: 'Untitled Template',
  slug: 'untitled-template',
  category: 'transactional',
  subject: 'Xin chào {{name}} / Hello {{name}}',
  preheader: 'Xem thông tin quan trọng tại đây / Read important info here',
  html: '',
  text: '',
  syntax: SYNTAX_PRESETS.mustache,
  sampleVariables: { name: 'Khách hàng / Customer' },
  blocks: [],
};

const blockDefaults: Record<EmailBlock['type'], Record<string, string>> = {
  banner: { imageUrl: 'https://dummyimage.com/1280x420/e0f2fe/0f172a&text=Banner+Email', alt: 'Banner' },
  heading: { text: 'Xin chào {{name}} / Hello {{name}}', subtext: 'Nội dung phụ ngắn gọn / Short subtitle text.' },
  text: { html: '<p>Thêm nội dung email của bạn tại đây... / Add your email body text here...</p>' },
  button: { label: 'Xem chi tiết / View Details', url: '{{action_url}}' },
  info: { title: 'Thông tin / Details', html: 'Mã tham chiếu: {{reference_code}}<br>Ngày: {{date}}' },
  qr: { imageUrl: 'https://api.qrserver.com/v1/create-qr-code/?size=220x220&data={{qr_payload}}', caption: 'Quét mã để tiếp tục / Scan to continue' },
  divider: {},
  footer: { text: 'Bạn nhận được email này vì đã sử dụng dịch vụ của chúng tôi. / You received this email because you are using our services.' },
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
  
  // Sidebar state
  const [sidebarOpen, setSidebarOpen] = useState(true);
  
  // Right inspector tab and active block
  const [tab, setTab] = useState<ViewTab>('properties');
  const [activeBlockId, setActiveBlockId] = useState<string | null>(null);
  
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
  const [status, setStatus] = useState<{ type: 'ok' | 'error' | 'info'; message: string }>({ type: 'info', message: 'Sẵn sàng / Ready' });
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
      setActiveBlockId(null);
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
    setStatus({ type: 'ok', message: 'Đã lưu template thành công / Template saved successfully.' });
  }

  async function createTemplate() {
    const res = await api<{ template: EmailTemplate }>('/api/templates', { method: 'POST', body: JSON.stringify(emptyTemplate) });
    setTemplates((prev) => [res.template, ...prev]);
    setSelectedId(res.template.id);
    setStatus({ type: 'ok', message: 'Đã tạo template mới / Created a new template.' });
  }

  async function duplicateTemplate() {
    if (!draft) return;
    const clone = { ...draft, id: undefined, name: `${draft.name} Sao chép / Copy`, slug: `${draft.slug}-copy` } as any;
    const res = await api<{ template: EmailTemplate }>('/api/templates', { method: 'POST', body: JSON.stringify(clone) });
    setTemplates((prev) => [res.template, ...prev]);
    setSelectedId(res.template.id);
    setStatus({ type: 'ok', message: 'Đã sao chép template / Duplicated template.' });
  }

  async function removeTemplate() {
    if (!draft || !confirm(`Xoá template "${draft.name}"? / Delete template "${draft.name}"?`)) return;
    await api(`/api/templates/${draft.id}`, { method: 'DELETE' });
    const next = templates.filter((t) => t.id !== draft.id);
    setTemplates(next);
    setSelectedId(next[0]?.id || '');
    setDraft(next[0] || null);
    setStatus({ type: 'ok', message: 'Đã xoá template / Deleted template.' });
  }

  function exportHtml() {
    if (!draft) return;
    const encoded = toBase64Utf8(JSON.stringify(variables));
    window.open(`/api/export/${draft.id}?variables=${encodeURIComponent(encoded)}`, '_blank');
  }

  function syncHtmlFromBlocks() {
    if (!draft) return;
    updateDraft({ html: blocksToHtml(draft.blocks || [], draft.preheader || '') });
    setStatus({ type: 'ok', message: 'Đã đồng bộ HTML từ các khối / Regenerated HTML from canvas blocks.' });
  }

  function addBlock(type: EmailBlock['type']) {
    if (!draft) return;
    const newId = uid('block');
    const newBlock: EmailBlock = { id: newId, type, props: { ...blockDefaults[type] } };
    updateDraft({ blocks: [...(draft.blocks || []), newBlock] });
    setActiveBlockId(newId);
    setTab('properties');
  }

  function updateBlock(id: string, props: Record<string, string>) {
    if (!draft) return;
    updateDraft({ blocks: (draft.blocks || []).map((b) => (b.id === id ? { ...b, props: { ...b.props, ...props } } : b)) });
  }

  function moveBlock(id: string, dir: -1 | 1, e: React.MouseEvent) {
    e.stopPropagation();
    if (!draft) return;
    const arr = [...(draft.blocks || [])];
    const idx = arr.findIndex((b) => b.id === id);
    const next = idx + dir;
    if (idx < 0 || next < 0 || next >= arr.length) return;
    [arr[idx], arr[next]] = [arr[next], arr[idx]];
    updateDraft({ blocks: arr });
  }

  function removeBlock(id: string, e: React.MouseEvent) {
    e.stopPropagation();
    if (!draft) return;
    updateDraft({ blocks: (draft.blocks || []).filter((b) => b.id !== id) });
    if (activeBlockId === id) {
      setActiveBlockId(null);
    }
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
    setStatus({ type: 'ok', message: 'Đã lưu tích hợp / Saved integration.' });
  }

  function editIntegration(item: Integration) {
    setIntegrationDraft(item);
    setIntegrationConfigJson(JSON.stringify(item.config || {}, null, 2));
  }

  async function deleteIntegration(item: Integration) {
    if (!confirm(`Xoá tích hợp "${item.name}"? / Delete integration "${item.name}"?`)) return;
    await api(`/api/integrations/${item.id}`, { method: 'DELETE' });
    setIntegrations((prev) => prev.filter((i) => i.id !== item.id));
    setStatus({ type: 'ok', message: 'Đã xoá tích hợp / Deleted integration.' });
  }

  async function syncTemplate() {
    if (!draft || !selectedIntegrationId) return setStatus({ type: 'error', message: 'Chọn tích hợp trước / Select an integration first.' });
    const res = await api<any>('/api/sync', { method: 'POST', body: JSON.stringify({ templateId: draft.id, integrationId: selectedIntegrationId, variables }) });
    setStatus({ type: res.ok ? 'ok' : 'error', message: `Phản hồi đồng bộ / Sync status: ${res.status} · ${res.responsePreview || 'OK'}` });
  }

  async function sendTest() {
    if (!draft) return;
    if (!testTo) return setStatus({ type: 'error', message: 'Nhập email nhận / Enter a recipient email.' });
    const res = await api<any>('/api/send-test', { method: 'POST', body: JSON.stringify({ templateId: draft.id, integrationId: selectedIntegrationId || undefined, to: testTo, from: testFrom || undefined, variables }) });
    setStatus({ type: res.ok ? 'ok' : 'error', message: `Gửi thử / Send test: ${res.messageId || res.responsePreview || 'Done'}` });
  }

  async function generateAiDraft() {
    try {
      setStatus({ type: 'info', message: 'Đang sinh nội dung bằng AI... / Generating with AI...' });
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
      setStatus({ type: 'ok', message: 'AI draft đã được áp dụng vào template / AI draft applied to current template.' });
    } catch (err) {
      setStatus({ type: 'error', message: err instanceof Error ? err.message : 'AI draft failed' });
    }
  }

  if (!draft) {
    return (
      <div className="main" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100vh' }}>
        <button className="btn primary" onClick={createTemplate}>
          Tạo template đầu tiên / Create First Template
        </button>
      </div>
    );
  }

  // Get active block properties if set
  const activeBlock = draft.blocks?.find((b) => b.id === activeBlockId);

  return (
    <div className={`app ${sidebarOpen ? 'sidebar-open' : 'sidebar-closed'}`}>
      
      {/* 1. COLLAPSIBLE TEMPLATES LIST SIDEBAR */}
      <aside className="sidebar">
        <div className="brand">
          <div className="logo" />
          <div>
            <h1>Template Studio</h1>
            <p>Trình soạn thảo email local / Local-first editor</p>
          </div>
        </div>
        
        <input 
          className="search" 
          placeholder="Tìm template... / Search templates..." 
          value={query} 
          onChange={(e) => setQuery(e.target.value)} 
        />
        
        <div style={{ display: 'flex', gap: 6, marginBottom: 12 }}>
          <button className="btn small primary" style={{ flex: 1 }} onClick={createTemplate}>
            + Mới / New
          </button>
          <button className="btn small" onClick={loadAll}>
            Tải lại / Reload
          </button>
        </div>
        
        <div className="template-list">
          {filteredTemplates.map((t) => (
            <button 
              key={t.id} 
              className={`template-card ${t.id === selectedId ? 'active' : ''}`} 
              onClick={() => setSelectedId(t.id)}
            >
              <strong>{t.name}</strong>
              <small>{t.category} · {t.slug}</small>
            </button>
          ))}
        </div>
      </aside>

      {/* MAIN WORKSPACE WRAPPER */}
      <div className="main-workspace">
        
        {/* TOPBAR PANEL */}
        <header className="topbar">
          <div className="topbar-info">
            <button 
              className="btn small" 
              onClick={() => setSidebarOpen(!sidebarOpen)}
              title="Danh sách template / Toggle Template List"
              style={{ padding: '6px 8px' }}
            >
              {sidebarOpen ? '◀ Danh sách / Hide List' : '▶ Danh sách / Show List'}
            </button>
            <div>
              <span className="topbar-title">{draft.name}</span>
              <span className="topbar-meta">
                {' '}· Đã cập nhật / Updated: {new Date(draft.updatedAt).toLocaleTimeString()} · Biến / Vars: {variablesFound.join(', ') || 'none'}
              </span>
            </div>
          </div>
          
          <div className="topbar-actions">
            <button className="btn small primary" onClick={saveDraft}>Lưu / Save</button>
            <button className="btn small" onClick={duplicateTemplate}>Nhân bản / Duplicate</button>
            <button className="btn small blue" onClick={exportHtml}>Xuất HTML / Export</button>
            <button className="btn small danger" onClick={removeTemplate}>Xóa / Delete</button>
          </div>
        </header>

        {/* 3-COLUMN WORKSPACE GRID */}
        <div className="workspace-grid">
          
          {/* COLUMN 1: LAYOUT OUTLINE & BASIC GENERAL SETTINGS */}
          <section className="column-layout">
            <div className="section-title">
              <span>CÀI ĐẶT / GENERAL</span>
            </div>
            
            <div className="field">
              <label>Tên Template / Template Name</label>
              <input 
                className="input" 
                value={draft.name} 
                onChange={(e) => updateDraft({ name: e.target.value, slug: slugify(e.target.value) })} 
              />
            </div>
            <div className="field">
              <label>Tiêu đề thư / Subject Line</label>
              <input 
                className="input" 
                value={draft.subject} 
                onChange={(e) => updateDraft({ subject: e.target.value })} 
              />
            </div>
            <div className="field">
              <label>Đoạn xem trước / Email Preheader</label>
              <input 
                className="input" 
                value={draft.preheader || ''} 
                onChange={(e) => updateDraft({ preheader: e.target.value })} 
              />
            </div>
            
            <div className="section-divider" />
            
            <div className="section-title">
              <span>THÊM KHỐI / ADD BLOCKS</span>
            </div>
            
            <div className="block-presets">
              <button className="btn small" onClick={() => addBlock('banner')}>+ Banner</button>
              <button className="btn small" onClick={() => addBlock('heading')}>+ Tiêu đề / Head</button>
              <button className="btn small" onClick={() => addBlock('text')}>+ Văn bản / Text</button>
              <button className="btn small" onClick={() => addBlock('button')}>+ Nút / Button</button>
              <button className="btn small" onClick={() => addBlock('info')}>+ Bảng tin / Info</button>
              <button className="btn small" onClick={() => addBlock('qr')}>+ Mã QR / QR</button>
              <button className="btn small" onClick={() => addBlock('divider')}>+ Ngăn cách / Line</button>
              <button className="btn small" onClick={() => addBlock('footer')}>+ Chân trang / Foot</button>
            </div>
            
            <div className="section-divider" />
            
            <div className="section-title">
              <span>BỐ CỤC KHỐI / BLOCK LAYOUT</span>
            </div>
            
            <div className="notice">
              Bấm vào khối bên dưới để sửa thuộc tính ở panel bên phải.<br />
              Click block to edit properties in right panel.
            </div>
            
            <div className="block-list">
              {(draft.blocks || []).map((b, idx) => {
                let previewText = '';
                if (b.type === 'heading') previewText = b.props.text;
                else if (b.type === 'text') previewText = b.props.html?.replace(/<[^>]*>/g, '');
                else if (b.type === 'button') previewText = b.props.label;
                else if (b.type === 'banner') previewText = b.props.imageUrl;
                else if (b.type === 'info') previewText = b.props.title;
                else if (b.type === 'qr') previewText = b.props.caption;
                else if (b.type === 'footer') previewText = b.props.text;
                
                return (
                  <div 
                    key={b.id} 
                    className={`block-item ${b.id === activeBlockId ? 'active' : ''}`}
                    onClick={() => {
                      setActiveBlockId(b.id);
                      setTab('properties');
                    }}
                  >
                    <div className="block-item-header">
                      <span className="block-item-title">
                        <strong>{idx + 1}.</strong> {b.type}
                      </span>
                      <div className="block-item-actions">
                        <button className="btn small icon-only" title="Lên / Move Up" onClick={(e) => moveBlock(b.id, -1, e)}>↑</button>
                        <button className="btn small icon-only" title="Xuống / Move Down" onClick={(e) => moveBlock(b.id, 1, e)}>↓</button>
                        <button className="btn small icon-only danger" title="Xóa / Delete" onClick={(e) => removeBlock(b.id, e)}>✕</button>
                      </div>
                    </div>
                    {previewText && (
                      <div className="block-item-preview">
                        {previewText.length > 35 ? previewText.substring(0, 35) + '...' : previewText}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
            
            <div style={{ height: '30px' }} />
          </section>

          {/* COLUMN 2: VISUAL EMAIL PREVIEW CANVAS */}
          <section className="column-preview">
            <div className="preview-toolbar">
              <div>
                <span className="preview-toolbar-title">XEM TRƯỚC / LIVE PREVIEW</span>
                <span className="preview-toolbar-meta" title={renderLocal(draft.subject, variables, draft)}>
                  Subject: {renderLocal(draft.subject, variables, draft) || '(Trống / Empty)'}
                </span>
              </div>
              <div className="actions" style={{ gap: 4 }}>
                {(['mobile', 'tablet', 'desktop'] as Device[]).map((x) => (
                  <button 
                    key={x} 
                    className={`btn small ${device === x ? 'primary' : ''}`} 
                    onClick={() => setDevice(x)}
                    style={{ textTransform: 'capitalize', fontSize: '10px', padding: '3px 6px' }}
                  >
                    {x === 'mobile' ? 'M-phone' : x === 'tablet' ? 'Tablet' : 'Desktop'}
                  </button>
                ))}
                <span style={{ borderLeft: '1px solid var(--border)', margin: '0 4px', height: '14px' }} />
                {(['light', 'dark'] as Theme[]).map((x) => (
                  <button 
                    key={x} 
                    className={`btn small ${theme === x ? 'primary' : ''}`} 
                    onClick={() => setTheme(x)}
                    style={{ textTransform: 'capitalize', fontSize: '10px', padding: '3px 6px' }}
                  >
                    {x === 'light' ? 'Light' : 'Dark'}
                  </button>
                ))}
              </div>
            </div>
            
            <div className={`preview-wrap ${theme}`}>
              <div className={`device ${device}`}>
                <iframe title="email-preview" srcDoc={renderedHtml} />
              </div>
            </div>
          </section>

          {/* COLUMN 3: CONTEXTUAL INSPECTOR PANEL */}
          <section className="column-inspector">
            
            {/* INSPECTOR TABBAR */}
            <div className="inspector-tabs">
              <button 
                className={`inspector-tab ${tab === 'properties' ? 'active' : ''}`} 
                onClick={() => setTab('properties')}
              >
                Thuộc tính / Params
              </button>
              <button 
                className={`inspector-tab ${tab === 'variables' ? 'active' : ''}`} 
                onClick={() => setTab('variables')}
              >
                Biến / Vars
              </button>
              <button 
                className={`inspector-tab ${tab === 'integrations' ? 'active' : ''}`} 
                onClick={() => setTab('integrations')}
              >
                Tích hợp / APIS
              </button>
              <button 
                className={`inspector-tab ${tab === 'test' ? 'active' : ''}`} 
                onClick={() => setTab('test')}
              >
                Gửi thử / Send
              </button>
              <button 
                className={`inspector-tab ${tab === 'ai' ? 'active' : ''}`} 
                onClick={() => setTab('ai')}
              >
                Trợ lý AI / AI
              </button>
            </div>

            {/* INSPECTOR VIEWPORTS */}
            <div className="inspector-content">
              
              {/* TAB 1: PROPERTIES (BLOCK PROPERTIES OR GENERAL SETTINGS) */}
              {tab === 'properties' && (
                <div>
                  {activeBlock ? (
                    <div>
                      <div className="section-title">
                        <span>THUỘC TÍNH BLOCK / PROPERTIES</span>
                        <button className="btn small" onClick={() => setActiveBlockId(null)}>✕ Đóng / Close</button>
                      </div>
                      <div className="notice" style={{ textTransform: 'uppercase', fontWeight: 600 }}>
                        Loại / Type: {activeBlock.type}
                      </div>
                      
                      {activeBlock.type === 'banner' && (
                        <div>
                          <div className="field">
                            <label>Đường dẫn ảnh / Image URL</label>
                            <input 
                              className="input" 
                              value={activeBlock.props.imageUrl || ''} 
                              onChange={(e) => updateBlock(activeBlock.id, { imageUrl: e.target.value })} 
                            />
                          </div>
                          <div className="field">
                            <label>Văn bản thay thế / Alt Text</label>
                            <input 
                              className="input" 
                              value={activeBlock.props.alt || ''} 
                              onChange={(e) => updateBlock(activeBlock.id, { alt: e.target.value })} 
                            />
                          </div>
                        </div>
                      )}

                      {activeBlock.type === 'heading' && (
                        <div>
                          <div className="field">
                            <label>Tiêu đề chính / Heading Text</label>
                            <input 
                              className="input" 
                              value={activeBlock.props.text || ''} 
                              onChange={(e) => updateBlock(activeBlock.id, { text: e.target.value })} 
                            />
                          </div>
                          <div className="field">
                            <label>Tiêu đề phụ / Subtitle text</label>
                            <input 
                              className="input" 
                              value={activeBlock.props.subtext || ''} 
                              onChange={(e) => updateBlock(activeBlock.id, { subtext: e.target.value })} 
                            />
                          </div>
                        </div>
                      )}

                      {activeBlock.type === 'text' && (
                        <div>
                          <div className="field">
                            <label>Nội dung HTML / Rich HTML Text</label>
                            <textarea 
                              className="textarea" 
                              style={{ minHeight: '200px' }}
                              value={activeBlock.props.html || ''} 
                              onChange={(e) => updateBlock(activeBlock.id, { html: e.target.value })} 
                            />
                          </div>
                        </div>
                      )}

                      {activeBlock.type === 'button' && (
                        <div>
                          <div className="field">
                            <label>Nhãn nút / Button Label</label>
                            <input 
                              className="input" 
                              value={activeBlock.props.label || ''} 
                              onChange={(e) => updateBlock(activeBlock.id, { label: e.target.value })} 
                            />
                          </div>
                          <div className="field">
                            <label>Đường dẫn / Button URL</label>
                            <input 
                              className="input" 
                              value={activeBlock.props.url || ''} 
                              onChange={(e) => updateBlock(activeBlock.id, { url: e.target.value })} 
                            />
                          </div>
                        </div>
                      )}

                      {activeBlock.type === 'info' && (
                        <div>
                          <div className="field">
                            <label>Tiêu đề bảng / Title</label>
                            <input 
                              className="input" 
                              value={activeBlock.props.title || ''} 
                              onChange={(e) => updateBlock(activeBlock.id, { title: e.target.value })} 
                            />
                          </div>
                          <div className="field">
                            <label>Nội dung chi tiết (HTML) / Info HTML content</label>
                            <textarea 
                              className="textarea" 
                              value={activeBlock.props.html || ''} 
                              onChange={(e) => updateBlock(activeBlock.id, { html: e.target.value })} 
                            />
                          </div>
                        </div>
                      )}

                      {activeBlock.type === 'qr' && (
                        <div>
                          <div className="field">
                            <label>Đường dẫn ảnh QR / QR image source template</label>
                            <input 
                              className="input" 
                              value={activeBlock.props.imageUrl || ''} 
                              onChange={(e) => updateBlock(activeBlock.id, { imageUrl: e.target.value })} 
                            />
                          </div>
                          <div className="field">
                            <label>Chú thích QR / Caption text</label>
                            <input 
                              className="input" 
                              value={activeBlock.props.caption || ''} 
                              onChange={(e) => updateBlock(activeBlock.id, { caption: e.target.value })} 
                            />
                          </div>
                        </div>
                      )}

                      {activeBlock.type === 'divider' && (
                        <div className="notice" style={{ background: '#fffbeb', border: '1px solid #fef3c7', color: '#92400e' }}>
                          Khối đường kẻ ngang phân cách không có thuộc tính tùy chỉnh nào.<br />
                          This divider block has no adjustable properties.
                        </div>
                      )}

                      {activeBlock.type === 'footer' && (
                        <div>
                          <div className="field">
                            <label>Nội dung chân trang / Footer Content Text</label>
                            <textarea 
                              className="textarea" 
                              value={activeBlock.props.text || ''} 
                              onChange={(e) => updateBlock(activeBlock.id, { text: e.target.value })} 
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  ) : (
                    <div>
                      <div className="section-title">
                        <span>CẤU HÌNH THƯ / TEMPLATE CONFIG</span>
                      </div>
                      
                      <div className="row">
                        <div className="field">
                          <label>Phân loại / Category</label>
                          <input 
                            className="input" 
                            value={draft.category} 
                            onChange={(e) => updateDraft({ category: e.target.value })} 
                          />
                        </div>
                        <div className="field">
                          <label>Slug đường dẫn</label>
                          <input 
                            className="input" 
                            value={draft.slug} 
                            onChange={(e) => updateDraft({ slug: e.target.value })} 
                          />
                        </div>
                      </div>

                      <div className="field">
                        <label>Cú pháp biến / Syntax Presets</label>
                        <select 
                          className="select" 
                          value={draft.syntax.mode} 
                          onChange={(e) => updateDraft({ 
                            syntax: { 
                              ...(e.target.value === 'custom' ? draft.syntax : (SYNTAX_PRESETS as Record<string, any>)[e.target.value]), 
                              mode: e.target.value as VariableMode 
                            } 
                          })}
                        >
                          <option value="mustache">Ngoặc kép / Double braces {"{{}}"}</option>
                          <option value="dollarMustache">Đô la Ngoặc kép / Dollar braces {"{{$}}"}</option>
                          <option value="brace">Ngoặc đơn / Single braces {"{}"}</option>
                          <option value="custom">Tùy biến / Custom regex</option>
                        </select>
                      </div>

                      {draft.syntax.mode === 'custom' && (
                        <div>
                          <div className="row">
                            <div className="field">
                              <label>Token Mở / Open Token</label>
                              <input 
                                className="input" 
                                value={draft.syntax.openToken} 
                                onChange={(e) => updateDraft({ syntax: { ...draft.syntax, openToken: e.target.value } })} 
                              />
                            </div>
                            <div className="field">
                              <label>Token Đóng / Close Token</label>
                              <input 
                                className="input" 
                                value={draft.syntax.closeToken} 
                                onChange={(e) => updateDraft({ syntax: { ...draft.syntax, closeToken: e.target.value } })} 
                              />
                            </div>
                          </div>
                          <div className="field">
                            <label>Tiền tố biến / Variable prefix</label>
                            <input 
                              className="input" 
                              value={draft.syntax.namePrefix || ''} 
                              placeholder="Ví dụ: $" 
                              onChange={(e) => updateDraft({ syntax: { ...draft.syntax, namePrefix: e.target.value } })} 
                            />
                          </div>
                        </div>
                      )}
                      
                      <div className="section-divider" />

                      <div className="section-title">
                        <span>HTML RAW CODE EDITOR</span>
                      </div>
                      
                      <div className="notice" style={{ background: '#fef2f2', border: '1px solid #fee2e2', color: '#991b1b' }}>
                        Chỉnh sửa mã HTML raw trực tiếp tại đây sẽ ghi đè thiết kế Canvas khối.<br />
                        Editing raw HTML directly will decouple the template from the visual canvas blocks.
                        <button className="btn small primary" style={{ marginTop: 8, display: 'block', width: '100%' }} onClick={syncHtmlFromBlocks}>
                          Đồng bộ từ khối Canvas / Sync from Canvas
                        </button>
                      </div>
                      
                      <div className="field">
                        <label>Mã nguồn HTML / HTML Source</label>
                        <textarea 
                          className="textarea html-editor" 
                          value={draft.html} 
                          onChange={(e) => updateDraft({ html: e.target.value })} 
                        />
                      </div>
                      
                      <div className="field">
                        <label>Bản chữ thay thế / Plain Text Fallback</label>
                        <textarea 
                          className="textarea" 
                          value={draft.text || ''} 
                          onChange={(e) => updateDraft({ text: e.target.value })} 
                        />
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* TAB 2: VARIABLES */}
              {tab === 'variables' && (
                <div>
                  <div className="section-title">
                    <span>BIẾN MẪU PREVIEW / SAMPLE VARIABLES</span>
                  </div>
                  <div className="notice">
                    Nhập dữ liệu JSON mẫu để giả lập preview email.<br />
                    Input mock JSON payload to simulate dynamic mail.
                  </div>
                  
                  <div style={{ marginBottom: 12, fontSize: '11px' }}>
                    <strong>Biến tìm thấy / Found variables in template: </strong>
                    <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginTop: 4 }}>
                      {variablesFound.map(v => (
                        <span key={v} className="kbd" style={{ background: '#e0f2fe', borderColor: '#bae6fd', color: '#0369a1' }}>{v}</span>
                      ))}
                      {variablesFound.length === 0 && <span style={{ color: 'var(--muted)' }}>Không có / None</span>}
                    </div>
                  </div>

                  <div className="field">
                    <label>JSON mẫu / Sample JSON</label>
                    <textarea 
                      className="textarea html-editor" 
                      style={{ minHeight: '320px' }}
                      value={variableJson} 
                      onChange={(e) => setVariableJson(e.target.value)} 
                    />
                  </div>
                </div>
              )}

              {/* TAB 3: INTEGRATIONS */}
              {tab === 'integrations' && (
                <div>
                  <div className="section-title">
                    <span>CẤU HÌNH TÍCH HỢP / INTEGRATIONS</span>
                  </div>
                  <div className="notice">
                    Tích hợp Postmark/SendGrid/Mailchimp hoặc SMTP server để đồng bộ và gửi thử.<br />
                    Configure integration credentials (Postmark, SendGrid, SMTP etc.) for live testing.
                  </div>

                  <div className="field">
                    <label>Tên / Name</label>
                    <input 
                      className="input" 
                      value={integrationDraft.name || ''} 
                      onChange={(e) => setIntegrationDraft({ ...integrationDraft, name: e.target.value })} 
                    />
                  </div>

                  <div className="field">
                    <label>Loại / Integration Type</label>
                    <select 
                      className="select" 
                      value={integrationDraft.type || 'generic_api'} 
                      onChange={(e) => setIntegrationDraft({ ...integrationDraft, type: e.target.value as Integration['type'] })}
                    >
                      <option value="generic_api">Generic API / API tùy chọn</option>
                      <option value="postmark">Postmark preset</option>
                      <option value="sendgrid">SendGrid preset</option>
                      <option value="mailchimp">Mailchimp preset</option>
                      <option value="smtp">SMTP server</option>
                    </select>
                  </div>

                  <div className="field">
                    <label>Config JSON / Cấu hình chi tiết JSON</label>
                    <textarea 
                      className="textarea" 
                      style={{ minHeight: '140px', fontFamily: 'monospace', fontSize: '11px' }}
                      value={integrationConfigJson} 
                      onChange={(e) => setIntegrationConfigJson(e.target.value)} 
                    />
                  </div>

                  <button className="btn primary small" style={{ width: '100%', marginBottom: 16 }} onClick={saveIntegration}>
                    Lưu tích hợp / Save Integration
                  </button>

                  <div className="section-title" style={{ fontSize: '12px' }}>
                    <span>CÁC KẾT NỐI ĐÃ LƯU / SAVED APIS</span>
                  </div>

                  {integrations.map((i) => (
                    <div className="integration-card" key={i.id}>
                      <header>
                        <div>
                          <strong style={{ fontSize: '12px' }}>{i.name}</strong>
                          <div className="topbar-meta">{i.type} · {i.enabled ? 'Đang bật / Active' : 'Tắt / Disabled'}</div>
                        </div>
                        <div className="actions" style={{ gap: 4 }}>
                          <button className="btn small" style={{ padding: '2px 6px', fontSize: '10px' }} onClick={() => editIntegration(i)}>Sửa / Edit</button>
                          <button className="btn small danger" style={{ padding: '2px 6px', fontSize: '10px' }} onClick={() => deleteIntegration(i)}>Xóa / Del</button>
                        </div>
                      </header>
                    </div>
                  ))}
                </div>
              )}

              {/* TAB 4: TEST & SYNC */}
              {tab === 'test' && (
                <div>
                  <div className="section-title">
                    <span>GỬI THỬ & ĐỒNG BỘ / LIVE TESTING</span>
                  </div>
                  <div className="notice">
                    Chọn kết nối API hoặc SMTP đã cấu hình ở tab Tích hợp để gửi thử nghiệm.<br />
                    Select a credential set to test send standard templates.
                  </div>

                  <div className="field">
                    <label>Kết nối sử dụng / Active Integration</label>
                    <select 
                      className="select" 
                      value={selectedIntegrationId} 
                      onChange={(e) => setSelectedIntegrationId(e.target.value)}
                    >
                      <option value="">-- Chọn một cấu hình / Select Integration --</option>
                      {integrations.map((i) => (
                        <option key={i.id} value={i.id}>{i.name} ({i.type})</option>
                      ))}
                    </select>
                  </div>

                  <div className="field">
                    <label>Người nhận / Recipient Email (To)</label>
                    <input 
                      className="input" 
                      value={testTo} 
                      onChange={(e) => setTestTo(e.target.value)} 
                      placeholder="vd: you@domain.com" 
                    />
                  </div>

                  <div className="field">
                    <label>Người gửi (Tùy chọn) / Sender Email (From)</label>
                    <input 
                      className="input" 
                      value={testFrom} 
                      onChange={(e) => setTestFrom(e.target.value)} 
                      placeholder="vd: marketing@company.com" 
                    />
                  </div>

                  <div className="actions" style={{ marginTop: 16, display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <button className="btn primary" style={{ width: '100%' }} onClick={sendTest}>
                      ✉ Gửi Email Thử Nghiệm / Send Test Email
                    </button>
                    <button className="btn" style={{ width: '100%' }} onClick={syncTemplate}>
                      ☁ Đồng Bộ Lên API / Sync Template to Server
                    </button>
                  </div>
                </div>
              )}

              {/* TAB 5: AI HELPERS */}
              {tab === 'ai' && (
                <div>
                  <div className="section-title">
                    <span>TRỢ LÝ AI SOẠN EMAIL / AI DRAFT HELPER</span>
                  </div>
                  <div className="notice">
                    Trợ lý AI sẽ tự động sinh Subject, Preheader, HTML content và Biến phù hợp từ yêu cầu của bạn.<br />
                    AI assistant will generate Subject, Preheader, HTML blocks layout, and vars based on your prompt.
                  </div>

                  <div className="field">
                    <label>Yêu cầu soạn thảo / Prompt request</label>
                    <textarea 
                      className="textarea" 
                      style={{ minHeight: '140px' }}
                      value={aiPrompt} 
                      onChange={(e) => setAiPrompt(e.target.value)} 
                    />
                  </div>

                  <button className="btn primary" style={{ width: '100%', marginTop: 8 }} onClick={generateAiDraft}>
                    ⚡ Sinh mẫu bằng AI / Generate with AI
                  </button>
                </div>
              )}

            </div>
            
            {/* Sidebar Inspector Footer Note */}
            <div className="footer-note">
              Data được lưu local trong <span className="kbd">data/*.json</span>.<br />
              Local file database storage format.
            </div>
          </section>

        </div>

        {/* Global Toast Status Bar */}
        <div className={`status ${status.type === 'ok' ? 'ok' : status.type === 'error' ? 'error' : ''}`}>
          {status.message}
        </div>
      </div>

    </div>
  );
}
