import { AlertTriangle, CheckCircle2, FileSpreadsheet, Upload } from 'lucide-react';
import { useState, type ChangeEvent } from 'react';
import { ApiError, api, type ValidatedSpreadsheetRow } from '../api/client';
import { MAX_SPREADSHEET_BYTES, type ValidationRowError } from '../shared/types';

interface SpreadsheetUploaderProps {
  confirmLabel: string;
  submitting: boolean;
  onConfirmImport: (payload: {
    csvText?: string;
    fileBase64?: string;
    filename?: string;
    rows: ValidatedSpreadsheetRow[];
  }) => Promise<void>;
}

export function SpreadsheetUploader({
  confirmLabel,
  submitting,
  onConfirmImport,
}: SpreadsheetUploaderProps) {
  const [csvText, setCsvText] = useState('');
  const [fileBase64, setFileBase64] = useState<string | undefined>(undefined);
  const [filename, setFilename] = useState<string | undefined>(undefined);
  const [validating, setValidating] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [validationErrors, setValidationErrors] = useState<ValidationRowError[]>([]);
  const [previewRows, setPreviewRows] = useState<ValidatedSpreadsheetRow[] | null>(null);

  const resetValidation = () => {
    setErrorMsg(null);
    setValidationErrors([]);
    setPreviewRows(null);
  };

  const handleLoadSample = async (kind: 'bad-rows' | 'valid-8' | 'valid-60') => {
    resetValidation();
    setFileBase64(undefined);
    setFilename(undefined);
    try {
      const text = await api.getSampleCsv(kind);
      setCsvText(text);
    } catch {
      setErrorMsg('Could not load sample spreadsheet.');
    }
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    resetValidation();

    const lower = file.name.toLowerCase();
    if (!lower.endsWith('.csv') && !lower.endsWith('.xlsx')) {
      setErrorMsg('Only .xlsx and .csv files are accepted.');
      return;
    }
    if (file.size > MAX_SPREADSHEET_BYTES) {
      setErrorMsg('File too large. Maximum size is 5 MB.');
      return;
    }

    setFilename(file.name);
    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result;
      if (typeof result === 'string') {
        const base64 = result.split(',')[1] || '';
        setFileBase64(base64);
        if (lower.endsWith('.csv')) {
          try {
            setCsvText(atob(base64));
          } catch {
            setCsvText('');
          }
        } else {
          setCsvText(`[Binary Excel file loaded: ${file.name}]`);
        }
      }
    };
    reader.readAsDataURL(file);
  };

  const handleValidate = async () => {
    resetValidation();
    setValidating(true);
    try {
      const res = await api.validateSpreadsheet({
        csvText: fileBase64 ? undefined : csvText,
        fileBase64,
        filename,
      });
      setPreviewRows(res.rows);
    } catch (err) {
      if (err instanceof ApiError) {
        setErrorMsg(err.message);
        setValidationErrors(err.validationErrors || []);
      } else {
        setErrorMsg('Upload failed. Try again.');
      }
    } finally {
      setValidating(false);
    }
  };

  const handleConfirm = async () => {
    if (!previewRows) return;
    setErrorMsg(null);
    await onConfirmImport({
      csvText: fileBase64 ? undefined : csvText,
      fileBase64,
      filename,
      rows: previewRows,
    });
  };

  return (
    <div className="space-y-5">
      {/* Sample Presets for quick testing */}
      <div className="border border-slate-200 bg-white rounded-lg p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <p className="text-xs font-semibold text-slate-900">Sample Spreadsheets</p>
          <p className="text-xs text-slate-500">
            Required columns: Name, Phone Number, Date of Birth, Course Name, Course Code (50+ candidates require Quality review).
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void handleLoadSample('bad-rows')}
            className="px-3 py-1.5 text-xs font-medium text-amber-900 bg-amber-100 hover:bg-amber-200 rounded-md whitespace-nowrap cursor-pointer"
          >
            Bad Rows Sample
          </button>
          <button
            type="button"
            onClick={() => void handleLoadSample('valid-8')}
            className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md whitespace-nowrap cursor-pointer"
          >
            Valid 8-Row CSV
          </button>
          <button
            type="button"
            onClick={() => void handleLoadSample('valid-60')}
            className="px-3 py-1.5 text-xs font-medium text-teal-900 bg-teal-50 hover:bg-teal-100 border border-teal-200 rounded-md whitespace-nowrap cursor-pointer"
          >
            Valid 60-Row CSV
          </button>
        </div>
      </div>

      {/* File & CSV Input */}
      <div className="border border-slate-200 bg-white rounded-lg p-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <label htmlFor="spreadsheet-input" className="block text-xs font-semibold text-slate-700">
            Candidate Spreadsheet (.csv or .xlsx, max 5 MB / 500 rows)
          </label>
          <label className="inline-flex items-center gap-1.5 text-xs font-medium text-teal-700 hover:text-teal-900 cursor-pointer">
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>{filename ? `Selected: ${filename}` : 'Choose .csv or .xlsx file'}</span>
            <input
              type="file"
              accept=".csv,.xlsx"
              onChange={handleFileChange}
              className="sr-only"
            />
          </label>
        </div>

        <textarea
          id="spreadsheet-input"
          rows={7}
          value={csvText}
          onChange={(e) => {
            setFileBase64(undefined);
            setFilename(undefined);
            resetValidation();
            setCsvText(e.target.value);
          }}
          placeholder="Name,Phone Number,Date of Birth,Course Name,Course Code&#10;Aarav Shinde,+919823010101,15/06/2001,Solar PV System Installer,SOL101"
          className="w-full p-3 font-mono text-xs rounded-md border border-slate-300 text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-none"
        />

        <div className="flex items-center justify-end gap-3">
          <button
            type="button"
            disabled={validating || submitting || (!csvText.trim() && !fileBase64)}
            onClick={() => void handleValidate()}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-50 rounded-md cursor-pointer"
          >
            <Upload className="w-4 h-4" />
            {validating ? 'Validating...' : 'Upload & Validate'}
          </button>
        </div>
      </div>

      {/* Atomic Validation Errors Table */}
      {errorMsg && (
        <div className="border border-red-200 bg-red-50 rounded-lg p-4 space-y-3">
          <div className="flex items-start gap-2 text-sm font-semibold text-red-900">
            <AlertTriangle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
          {validationErrors.length > 0 && (
            <div className="overflow-x-auto border border-red-200 rounded bg-white">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-red-100 bg-red-50/50 text-red-900 font-semibold">
                    <th className="py-2 px-3">Row #</th>
                    <th className="py-2 px-3">Column</th>
                    <th className="py-2 px-3">Provided Value</th>
                    <th className="py-2 px-3">Error Description</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-red-100">
                  {validationErrors.map((err, idx) => (
                    <tr key={idx}>
                      <td className="py-2 px-3 font-mono tabular-nums font-semibold text-red-800">
                        {err.rowNumber}
                      </td>
                      <td className="py-2 px-3 font-mono text-slate-800">{err.field}</td>
                      <td className="py-2 px-3 font-mono text-slate-600">{err.value || '(empty)'}</td>
                      <td className="py-2 px-3 text-red-800">{err.message}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Validated Preview + Confirm Import */}
      {previewRows && (
        <div className="border border-emerald-300 bg-white rounded-lg p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-emerald-900">
              <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0" />
              <span>{previewRows.length} candidates ready to import</span>
            </div>
            <button
              type="button"
              disabled={submitting}
              onClick={() => void handleConfirm()}
              className="px-4 py-2 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-50 rounded-md cursor-pointer"
            >
              {submitting ? 'Saving...' : confirmLabel}
            </button>
          </div>

          <div className="overflow-x-auto border border-slate-200 rounded-md max-h-72 overflow-y-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600 font-semibold sticky top-0">
                  <th className="py-2 px-3">Row</th>
                  <th className="py-2 px-3">Name</th>
                  <th className="py-2 px-3">Course</th>
                  <th className="py-2 px-3">Course Code</th>
                  <th className="py-2 px-3">Date of Birth</th>
                  <th className="py-2 px-3">Phone</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {previewRows.map((row) => (
                  <tr key={row.rowNumber}>
                    <td className="py-2 px-3 font-mono text-slate-500 tabular-nums">{row.rowNumber}</td>
                    <td className="py-2 px-3 font-medium text-slate-900">{row.fullName}</td>
                    <td className="py-2 px-3 text-slate-700">{row.courseName}</td>
                    <td className="py-2 px-3 font-mono text-slate-700">{row.courseCode}</td>
                    <td className="py-2 px-3 font-mono text-slate-600">{row.dob}</td>
                    <td className="py-2 px-3 font-mono text-slate-700">{row.phone}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
