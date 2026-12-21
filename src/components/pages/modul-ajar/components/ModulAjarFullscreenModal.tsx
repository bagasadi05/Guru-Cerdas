import React from 'react';
import { MotionDiv, AnimatePresence } from '../../../ui/MotionComponents';
import {
  BookOpen,
  Copy,
  Printer,
  FileText,
  FileDown,
  Minimize2,
} from 'lucide-react';
import { DownloadMenu } from './DownloadMenu';
import { ExportFailureBanner, type ExportFailure } from './ExportFailureBanner';
import { ModulAjarPreview } from './ModulAjarPreview';
import { extractStudentHtml } from '../utils/template';
import { useToast } from '../../../../hooks/useToast';
import type { FormState } from '../types';

interface ModulAjarFullscreenModalProps {
  isOpen: boolean;
  onClose: () => void;
  formState: FormState;
  previewMode: 'guru' | 'siswa';
  onPreviewModeChange: (mode: 'guru' | 'siswa') => void;
  generatedDocument: string;
  documentForm: FormState | null;
  logoBase64: string;
  fullscreenPreviewRef: React.RefObject<HTMLDivElement | null>;
  previewBusyFormat: 'pdf' | 'docx' | null;
  exportFailure: ExportFailure | null;
  onDismissExportFailure: () => void;
  onExportPdf: () => void;
  onExportWord: () => void;
  onPrint: () => void;
  onCopy: () => void;
  onPersistEdits: (html: string) => void;
  onMarkEdited: () => void;
  editStatus: 'unsaved' | 'saving' | 'saved' | 'error' | null;
  isSavingDraft?: boolean;
  labels: {
    performaGuru: string;
    lembarSiswa: string;
    pdf: string;
    word: string;
    print: string;
    copy: string;
  };
}

export const ModulAjarFullscreenModal: React.FC<ModulAjarFullscreenModalProps> = ({
  isOpen,
  onClose,
  formState,
  previewMode,
  onPreviewModeChange,
  generatedDocument,
  documentForm,
  logoBase64,
  fullscreenPreviewRef,
  previewBusyFormat,
  exportFailure,
  onDismissExportFailure,
  onExportPdf,
  onExportWord,
  onPrint,
  onCopy,
  onPersistEdits,
  onMarkEdited,
  editStatus,
  isSavingDraft = false,
  labels,
}) => {
  const toast = useToast();

  React.useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSavingDraft) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isSavingDraft, onClose]);

  const handleClose = () => {
    if (isSavingDraft) return;
    onClose();
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <MotionDiv
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          role="dialog"
          aria-modal="true"
          aria-label={`Pratinjau layar penuh ${formState.documentType} ${formState.mataPelajaran || ''}`}
          className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-md flex flex-col"
        >
          {/* Fullscreen Toolbar */}
          <div className="min-h-16 py-2 bg-slate-900 border-b border-slate-800 px-3 sm:px-6 flex flex-wrap items-center justify-between gap-2 sm:gap-4 text-white">
            <div className="flex items-center gap-3 min-w-0">
              <div className="p-2 bg-brand-600 rounded-xl shrink-0">
                <BookOpen className="w-5 h-5 text-white" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <h3 className="font-bold text-sm text-white truncate">
                  {formState.documentType} {formState.mataPelajaran || 'Pratinjau'} - Kelas{' '}
                  {formState.kelas}
                </h3>
                <p className="text-xs text-slate-300 truncate">
                  Mode Fokus Layar Penuh &bull; Klik teks untuk mengedit langsung
                </p>
              </div>
            </div>

            {/* Center Switcher */}
            <div className="flex bg-slate-800 p-1 rounded-xl border border-slate-700">
              <button
                type="button"
                aria-pressed={previewMode === 'guru'}
                onClick={() => onPreviewModeChange('guru')}
                className={`min-h-[36px] px-3 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer active:scale-95 duration-150 whitespace-nowrap ${
                  previewMode === 'guru'
                    ? 'bg-brand-600 text-white shadow-sm'
                    : 'text-slate-300 hover:text-white'
                }`}
                title="Dokumen Lengkap Guru (Modul Ajar + Asesmen)"
              >
                {labels.performaGuru}
              </button>
              <button
                type="button"
                aria-pressed={previewMode === 'siswa'}
                onClick={() => {
                  if (
                    !extractStudentHtml(
                      generatedDocument,
                      documentForm ?? formState,
                      logoBase64
                    )
                  ) {
                    toast.error(
                      'LKPD dan lembar evaluasi tidak dapat dikenali. Susun ulang dokumen terlebih dahulu.'
                    );
                    return;
                  }
                  onPreviewModeChange('siswa');
                }}
                className={`min-h-[36px] px-3 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer active:scale-95 duration-150 whitespace-nowrap ${
                  previewMode === 'siswa'
                    ? 'bg-brand-600 text-white shadow-sm'
                    : 'text-slate-300 hover:text-white'
                }`}
                title="Lembar Kerja Peserta Didik (LKPD) Khusus Siswa"
              >
                {labels.lembarSiswa}
              </button>
            </div>

            {/* Right Action Icons */}
            <div className="flex items-center gap-2 ml-auto sm:ml-0">
              <DownloadMenu
                tone="dark"
                busy={previewBusyFormat !== null}
                items={[
                  {
                    id: 'pdf',
                    label: labels.pdf,
                    description: 'Siap cetak, tata letak A4/F4 tetap',
                    icon: FileDown,
                    onSelect: onExportPdf,
                  },
                  {
                    id: 'word',
                    label: labels.word,
                    description: 'Berkas .docx, bisa diedit di Word',
                    icon: FileText,
                    onSelect: onExportWord,
                  },
                  {
                    id: 'print',
                    label: labels.print,
                    description: 'Buka dialog printer',
                    icon: Printer,
                    onSelect: onPrint,
                  },
                  {
                    id: 'copy',
                    label: labels.copy,
                    icon: Copy,
                    onSelect: onCopy,
                    separatorBefore: true,
                  },
                ]}
              />
              <button
                type="button"
                onClick={handleClose}
                disabled={isSavingDraft}
                aria-label="Keluar Layar Penuh"
                className="p-2 min-h-[40px] min-w-[40px] flex items-center justify-center hover:bg-slate-800 rounded-xl text-slate-300 hover:text-white ml-1 transition-all cursor-pointer active:scale-95 duration-150 disabled:opacity-50 disabled:cursor-not-allowed"
                title={isSavingDraft ? 'Menyimpan perubahan...' : 'Keluar Layar Penuh'}
              >
                <Minimize2 className="w-5 h-5" />
              </button>
            </div>
          </div>

          {exportFailure && (
            <ExportFailureBanner
              failure={exportFailure}
              onDismiss={onDismissExportFailure}
              tone="dark"
            />
          )}

          {/* Fullscreen Document Content */}
          <div className="flex-1 overflow-y-auto p-6 md:p-12 flex justify-center bg-slate-950/60">
            <div className="w-full max-w-4xl">
              <ModulAjarPreview
                generatedDocument={
                  previewMode === 'siswa'
                    ? extractStudentHtml(
                        generatedDocument,
                        documentForm ?? formState,
                        logoBase64
                      )
                    : generatedDocument
                }
                previewRef={fullscreenPreviewRef as React.RefObject<HTMLDivElement>}
                documentType={formState.documentType}
                zoomLevel={100}
                paperSize={formState.paperSize}
                onDocumentChange={previewMode === 'guru' ? onPersistEdits : undefined}
                onEdit={onMarkEdited}
                editStatus={previewMode === 'guru' ? editStatus : null}
              />
            </div>
          </div>
        </MotionDiv>
      )}
    </AnimatePresence>
  );
};
