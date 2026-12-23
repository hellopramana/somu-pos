import type { SupabaseClient } from '@supabase/supabase-js';
import { validateWaTemplate, type WaTemplate } from './domain/wa-template';

interface WaTemplateRow {
  id: string;
  name: string;
  content: string;
  created_at?: string;
  updated_at?: string;
}

function fromRow(row: WaTemplateRow): WaTemplate {
  return {
    id: row.id,
    name: row.name,
    content: row.content,
  };
}

function toPayload(template: WaTemplate) {
  return {
    name: template.name.trim(),
    content: template.content.trim(),
    updated_at: new Date().toISOString(),
  };
}

function assertValid(template: WaTemplate) {
  const validation = validateWaTemplate(template);

  if (!validation.valid) {
    throw new Error(
      Object.values(validation.errors)[0] ?? 'Template pesan WA tidak valid.',
    );
  }
}

export async function fetchWaTemplates(
  client: SupabaseClient,
): Promise<WaTemplate[]> {
  const { data, error } = await client
    .from('wa_templates')
    .select('*')
    .order('created_at', { ascending: true });

  if (error) {
    throw new Error(error.message);
  }

  return ((data ?? []) as WaTemplateRow[]).map(fromRow);
}

export async function createWaTemplate(
  client: SupabaseClient,
  template: WaTemplate,
): Promise<WaTemplate> {
  assertValid(template);

  const { data, error } = await client
    .from('wa_templates')
    .insert(toPayload(template))
    .select('*')
    .single();

  if (error) {
    throw new Error(error.message);
  }

  return fromRow(data as WaTemplateRow);
}

export async function updateWaTemplate(
  client: SupabaseClient,
  id: string,
  template: WaTemplate,
): Promise<WaTemplate> {
  assertValid(template);

  const { data, error } = await client
    .from('wa_templates')
    .update(toPayload(template))
    .eq('id', id)
    .select('*')
    .single();

  if (error) {
    throw new Error(error.message);
  }

  return fromRow(data as WaTemplateRow);
}

export async function deleteWaTemplate(
  client: SupabaseClient,
  id: string,
): Promise<void> {
  const { error } = await client.from('wa_templates').delete().eq('id', id);

  if (error) {
    throw new Error(error.message);
  }
}
