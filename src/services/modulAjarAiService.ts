import { supabase } from './supabase';
import type { Json } from './database.types';

export interface EnqueueAiJobParams {
  requestFingerprint: string;
  inputJson: Record<string, unknown>;
}

export interface AiJobStatus {
  id: string;
  status: 'pending' | 'processing' | 'retry_wait' | 'completed' | 'failed' | 'cancelled';
  error_code?: string | null;
  error_detail?: string | null;
  result_json?: Json | null;
}

export const modulAjarAiService = {
  /**
   * Cek apakah fingerprint sudah ada di cache (ref_boilerplate_topik)
   */
  async checkCacheHit(fingerprint: string): Promise<boolean> {
    const { data, error } = await supabase
      .from('ref_boilerplate_topik')
      .select('id')
      .eq('request_fingerprint', fingerprint)
      .eq('content_status', 'verified')
      .maybeSingle();

    if (error) {
      console.error('Error checking cache:', error);
      return false;
    }
    return !!data;
  },

  /**
   * Mengantrekan job baru via RPC, dan me-return job object-nya
   */
  async enqueueJob({ requestFingerprint, inputJson }: EnqueueAiJobParams): Promise<AiJobStatus | null> {
    const { data, error } = await supabase.rpc('enqueue_modul_ajar_ai_job', {
      p_input_json: inputJson as Json,
      p_request_fingerprint: requestFingerprint,
    });

    if (error) {
      console.error('Error enqueuing AI job:', error);
      throw error;
    }

    return data as unknown as AiJobStatus;
  },

  /**
   * Panggil Edge Function untuk memicu background processing segera (opsional jika cron tidak cukup cepat)
   */
  async triggerWorkerAsync(): Promise<void> {
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) return;

      const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
      if (!supabaseUrl) {
        console.warn('[AI Worker] VITE_SUPABASE_URL tidak dikonfigurasi; lewati trigger worker.');
        return;
      }
      const url = `${String(supabaseUrl).replace(/\/$/, '')}/functions/v1/modul-ajar-ai-worker`;
      
      // Trigger worker. Error TIDAK ditelan sepenuhnya: kalau gagal (network/
      // CORS/403), log agar bisa didiagnosis. Fallback tetap polling job.
      try {
        const res = await fetch(url, {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${session.access_token}`,
            'Content-Type': 'application/json'
          }
        });
        if (!res.ok) {
          console.warn('[AI Worker] Trigger worker gagal:', res.status, res.statusText);
        }
      } catch (e: unknown) {
        const message = e instanceof Error ? e.message : String(e);
        console.warn('[AI Worker] Trigger worker network error:', message);
      }
    } catch {
      // Ignored
    }
  },

  /**
   * Mengambil status terbaru job dari database
   */
  async getJobStatus(jobId: string): Promise<AiJobStatus | null> {
    const { data, error } = await supabase
      .from('ai_content_jobs')
      .select('id, status, error_code, error_detail, result_json')
      .eq('id', jobId)
      .single();

    if (error) {
      console.error('Error fetching job status:', error);
      return null;
    }
    return data as unknown as AiJobStatus;
  },
  
  /**
   * Mencari job aktif (pending, processing, retry_wait) yang terikat dengan fingerprint ini
   */
  async getActiveJobByFingerprint(fingerprint: string): Promise<AiJobStatus | null> {
    const { data, error } = await supabase
      .from('ai_content_jobs')
      .select('id, status, error_code, error_detail, result_json')
      .eq('request_fingerprint', fingerprint)
      .in('status', ['pending', 'processing', 'retry_wait'])
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();
      
    if (error) return null;
    return data as unknown as AiJobStatus;
  }
};
