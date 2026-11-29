import { supabase, isSupabaseConfigured } from '../supabase';
import type { Exam } from '../types';
import { objectToSnake, rowsToCamel } from './_helpers';
import { getSessionUserId } from '../db';

const TABLE = 'exams';

export async function listExams(limit = 200): Promise<Exam[]> {
  if (!isSupabaseConfigured) return [];
  try {
    const { data, error } = await supabase.from(TABLE).select('*').order('created_at', { ascending: false }).limit(limit);
    if (error || !data) return [];
    return rowsToCamel<Exam>(data as unknown as Record<string, unknown>[]);
  } catch {
    return [];
  }
}

export async function getExamById(id: string): Promise<Exam | null> {
  if (!isSupabaseConfigured) return null;
  try {
    const { data, error } = await supabase.from(TABLE).select('*').eq('id', id).single();
    if (error || !data) return null;
    const camel = data as unknown as Record<string, unknown>;
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(camel)) out[k.replace(/_([a-z])/g, (_, c: string) => c.toUpperCase())] = v;
    return out as unknown as Exam;
  } catch {
    return null;
  }
}

export async function createExam(payload: Record<string, unknown>): Promise<string | null> {
  if (!isSupabaseConfigured) return null;
  try {
    const { data, error } = await supabase.from(TABLE).insert(objectToSnake(payload)).select('id').single();
    if (error) return null;
    return (data as { id: string }).id;
  } catch {
    return null;
  }
}

export async function updateExam(id: string, patch: Record<string, unknown>): Promise<boolean> {
  if (!isSupabaseConfigured) return false;
  try {
    const { error } = await supabase.from(TABLE).update(objectToSnake(patch)).eq('id', id);
    return !error;
  } catch {
    return false;
  }
}

export async function deleteExam(id: string): Promise<boolean> {
  if (!isSupabaseConfigured) return false;
  try {
    const { error } = await supabase.from(TABLE).delete().eq('id', id);
    return !error;
  } catch {
    return false;
  }
}

// Upload PDF via Backend (évite la policy RLS Supabase "authenticated")
export interface UploadResult {
  fileUrl: string;
  filePath: string;
  fileName: string;
  fileSize: string;
}

export async function uploadExamPdf(file: File): Promise<UploadResult> {
  // Validation PDF
  const isExtensionValid = /\.pdf$/i.test(file.name);
  const isMimeValid = !file.type || file.type === 'application/pdf';
  if (!isExtensionValid || !isMimeValid) throw new Error('Fichier PDF uniquement.');

  const MAX_SIZE = 20 * 1024 * 1024; // 20 MB
  if (file.size > MAX_SIZE) throw new Error('Le fichier ne doit pas dépasser 20 MB.');

  // Conversion du fichier en Base64
  const reader = new FileReader();
  reader.readAsDataURL(file);
  const base64Promise = new Promise<string>((resolve) => {
    reader.onload = () => {
      const result = reader.result as string;
      const base64 = result?.split(',')[1] || '';
      resolve(base64);
    };
  });
  const base64Data = await base64Promise;

  // ID utilisateur pour l'authentification backend
  const userId = getSessionUserId() || 'anonymous';

  // Upload vers le backend (/api/documents/upload)
  const formData = new FormData();
  formData.append('fileName', file.name);
  formData.append('fileData', `data:application/pdf;base64,${base64Data}`);
  formData.append('contentType', file.type || 'application/pdf');
  formData.append('userId', userId);

  const uploadRes = await fetch('/api/documents/upload', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      fileName: file.name,
      fileData: `data:application/pdf;base64,${base64Data}`,
      contentType: file.type || 'application/pdf',
      userId,
    }),
  });

  const uploadData = await uploadRes.json();
  if (!uploadRes.ok || !uploadData.success) {
    throw new Error(uploadData.error || 'Erreur inconnue lors de l\'envoi du PDF.');
  }

  return {
    fileUrl: uploadData.fileUrl,
    filePath: uploadData.filePath,
    fileName: uploadData.fileName,
    fileSize: formatBytes(file.size),
  };
}

export function formatBytes(bytes: number): string {
  if (bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i];
}

// Delete PDF from Storage
export async function deleteExamPdf(filePath: string): Promise<boolean> {
  if (!isSupabaseConfigured) return false;
  try {
    const { error } = await supabase.storage.from('documents').remove([filePath]);
    return !error;
  } catch {
    return false;
  }
}