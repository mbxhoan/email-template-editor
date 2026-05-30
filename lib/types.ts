export type VariableMode = 'mustache' | 'dollarMustache' | 'brace' | 'custom';

export type VariableSyntax = {
  mode: VariableMode;
  openToken: string;
  closeToken: string;
  namePrefix?: string;
  variableRegex?: string;
};

export type EmailBlock = {
  id: string;
  type: 'banner' | 'heading' | 'text' | 'button' | 'info' | 'qr' | 'divider' | 'footer';
  props: Record<string, string>;
};

export type EmailTemplate = {
  id: string;
  name: string;
  slug: string;
  category: string;
  description?: string;
  subject: string;
  preheader?: string;
  html: string;
  text?: string;
  syntax: VariableSyntax;
  sampleVariables: Record<string, unknown>;
  blocks: EmailBlock[];
  updatedAt: string;
  createdAt: string;
};

export type Integration = {
  id: string;
  name: string;
  type: 'generic_api' | 'postmark' | 'sendgrid' | 'mailchimp' | 'smtp';
  enabled: boolean;
  config: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
};

export type SyncResult = {
  ok: boolean;
  status?: number;
  message: string;
  responsePreview?: string;
};
