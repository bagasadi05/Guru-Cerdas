import React from 'react';
import { MotionDiv } from '../../../ui/MotionComponents';
import { BookOpen, Edit3 } from 'lucide-react';
import { useTranslation } from '../../../../utils/i18n';
import { sanitizeContent } from '../../../../services/securityEnhanced';

interface ModulAjarPreviewProps {
  generatedDocument: string;
  previewRef: React.RefObject<HTMLDivElement>;
  documentType: string;
  zoomLevel?: number;
  paperSize?: 'A4' | 'F4';
  onDocumentChange?: (html: string) => void;
  /** Fires on the first keystroke so the page can flag unsaved edits. */
  onEdit?: () => void;
  /** Saving state of live edits; null when nothing was edited. */
  editStatus?: 'unsaved' | 'saving' | 'saved' | 'error' | null;
}

const EDIT_STATUS_LABEL = {
  unsaved: 'Belum disimpan',
  saving: 'Menyimpan…',
  saved: 'Perubahan tersimpan',
  error: 'Gagal menyimpan, klik di luar dokumen untuk mencoba lagi',
} as const;

export const ModulAjarPreview: React.FC<ModulAjarPreviewProps> = ({
  generatedDocument,
  previewRef,
  documentType,
  zoomLevel = 100,
  paperSize = 'A4',
  onDocumentChange,
  onEdit,
  editStatus = null,
}) => {
  const { t } = useTranslation();
  // Only the teacher document is editable; the student sheet is derived from it.
  const isEditable = Boolean(onDocumentChange);

  return (
    <>
      {generatedDocument ? (
        <MotionDiv
          initial={{ opacity: 0, y: 15 }}
          animate={{ opacity: 1, y: 0 }}
          className="w-full max-w-4xl min-h-full flex flex-col items-center"
        >
          {/* Subtle Live Edit Indicator Bar */}
          <div className="w-full max-w-[850px] mb-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-300 bg-white/80 dark:bg-slate-900/80 backdrop-blur-sm px-3.5 py-1.5 rounded-xl border border-slate-200/80 dark:border-slate-800/80 shadow-xs">
            <span className="flex items-center gap-1.5 font-medium text-brand-700 dark:text-brand-300">
              <Edit3 className="w-3.5 h-3.5 text-brand-500 shrink-0" aria-hidden="true" />
              {isEditable
                ? 'Klik teks untuk mengubahnya. Perubahan tersimpan otomatis.'
                : 'Lembar siswa disusun dari dokumen guru. Ubah isinya di tampilan Guru.'}
            </span>
            <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-600 dark:text-slate-300">
              {editStatus && (
                <span
                  role="status"
                  className={`px-2 py-0.5 rounded font-bold ${
                    editStatus === 'error'
                      ? 'bg-red-100 dark:bg-red-950/60 text-red-700 dark:text-red-300'
                      : editStatus === 'saved'
                        ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                        : 'bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300'
                  }`}
                >
                  {EDIT_STATUS_LABEL[editStatus]}
                </span>
              )}
              <span className="bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded font-bold text-slate-700 dark:text-slate-200">
                {paperSize === 'F4' ? 'Kertas: F4 / Folio' : 'Kertas: A4'}
              </span>
              <span>Skala: {zoomLevel}%</span>
            </div>
          </div>

          {/* Scalable A4 Document Paper Container */}
          <div
            className="w-full transition-transform duration-200 ease-out origin-top flex justify-center"
            style={{
              transform: `scale(${zoomLevel / 100})`,
              marginBottom: zoomLevel > 100 ? `${(zoomLevel - 100) * 8}px` : undefined,
            }}
          >
            <div
              ref={previewRef}
              className="bg-white p-6 sm:p-12 md:p-14 lg:p-16 shadow-2xl rounded-xl border border-slate-300/80 dark:border-slate-800 w-full max-w-[850px] text-black focus:outline-none focus:ring-2 focus:ring-brand-400/40 ring-offset-2 transition-all min-h-[900px] [&_td[style*='justify']]:!text-left [&_td_[style*='justify']]:!text-left overflow-x-auto"
              style={{
                fontFamily: "'Times New Roman', Times, serif",
                boxShadow: '0 10px 30px rgba(0, 0, 0, 0.08), 0 1px 8px rgba(0, 0, 0, 0.04)',
              }}
              contentEditable={isEditable}
              suppressContentEditableWarning
              onInput={isEditable ? onEdit : undefined}
              onBlur={(event) => onDocumentChange?.(event.currentTarget.innerHTML)}
              dangerouslySetInnerHTML={{ __html: sanitizeContent(generatedDocument) }}
            />
          </div>
        </MotionDiv>
      ) : (
        <div className="w-full max-w-4xl bg-white dark:bg-slate-900 shadow-sm border border-slate-200 dark:border-slate-800 rounded-2xl min-h-full flex flex-col items-center justify-center text-slate-600 dark:text-slate-300 p-8 text-center space-y-4">
          <div className="w-20 h-20 bg-brand-50 dark:bg-brand-950/40 rounded-full flex items-center justify-center mb-1 animate-pulse">
            <BookOpen className="w-9 h-9 text-brand-500" />
          </div>
          <div className="space-y-1 max-w-md">
            <h3 className="text-base font-bold text-slate-700 dark:text-slate-200">
              {t.lessonPlan.previewEmpty}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              {t.lessonPlan.previewEmptyDesc.replace('{action}', import.meta.env.VITE_ENABLE_AI_MODUL_AJAR === 'true' ? 'Susun dokumen' : t.lessonPlan.create.replace('{type}', documentType))}
            </p>
          </div>
        </div>
      )}
    </>
  );
};
