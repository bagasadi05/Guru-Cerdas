import React from 'react';
import type { StudentWithClass } from '../types';

interface StudentPortalPrintSlipProps {
    student: StudentWithClass;
}

export const StudentPortalPrintSlip: React.FC<StudentPortalPrintSlipProps> = ({ student }) => {
    const accessCode = student.access_code?.trim();

    return (
        <div className="hidden print:block">
            <style>{`
                @media print {
                    #printable-slip > .portal-slip-card {
                        width: 12cm;
                        max-width: 100%;
                        margin: 0 auto;
                    }
                }
            `}</style>
            <div id="printable-slip">
                <div className="portal-slip-card w-full max-w-[12cm] mx-auto p-4 sm:p-8 text-black font-sans">
                    <h3 className="text-lg font-bold">Informasi Akses Portal Siswa</h3>
                    <p className="text-sm mb-4">Harap simpan informasi ini dengan baik.</p>
                    <div className="border-t border-b border-gray-300 py-4 my-4">
                        <p className="text-xs">Nama Siswa:</p>
                        <p className="text-base font-semibold">{student.name}</p>
                        <p className="text-xs mt-2">Kelas:</p>
                        <p className="text-base font-semibold">{student.classes?.name || 'N/A'}</p>
                    </div>
                    <p className="text-center text-sm">Gunakan kode berikut untuk masuk:</p>
                    <div className="text-center my-2 p-3 bg-gray-100 rounded-md">
                        {accessCode ? (
                            <p className="text-3xl font-mono font-bold tracking-widest break-all">{accessCode}</p>
                        ) : (
                            <p className="text-sm font-medium text-gray-600">Kode akses belum dibuat</p>
                        )}
                    </div>
                    <p className="text-center text-xs mt-4 break-all">
                        Masuk melalui: <span className="font-mono">{window.location.origin}</span>
                    </p>
                </div>
            </div>
        </div>
    );
};
