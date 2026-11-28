import { useState } from 'react';

export default function ResumeImportDialog({ open, onClose, onImport, working = false }) {
  const [file, setFile] = useState(null);
  const [importMode, setImportMode] = useState('merge');
  const [consent, setConsent] = useState(false);
  const [localError, setLocalError] = useState('');

  if (!open) return null;

  async function submit(event) {
    event.preventDefault();
    setLocalError('');
    if (!file) {
      setLocalError('Choose a PDF or DOCX resume file.');
      return;
    }
    if (!consent) {
      setLocalError('Please confirm that you consent to AI processing of this document.');
      return;
    }
    try {
      await onImport({ file, importMode });
      setFile(null);
      setImportMode('merge');
      setConsent(false);
    } catch (error) {
      setLocalError(error.message || 'The resume could not be imported.');
    }
  }

  return (
    <div className="tb-resume-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !working) onClose(); }}>
      <section className="tb-resume-modal tb-resume-ai-modal" role="dialog" aria-modal="true" aria-labelledby="resume-import-title">
        <header><h2 id="resume-import-title">Import an existing resume</h2><button type="button" onClick={onClose} disabled={working} aria-label="Close dialog">×</button></header>
        <form onSubmit={submit}>
          <p className="tb-resume-modal-intro">Upload a PDF or DOCX file up to 5 MB. Gemini extracts only information present in the document. Missing dates, companies, metrics and qualifications remain blank.</p>
          <label className="tb-resume-field"><span>Resume file</span><input type="file" accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document" onChange={(event) => setFile(event.target.files?.[0] || null)} disabled={working} /></label>
          {file ? <p className="tb-resume-file-selected">Selected: {file.name} · {(file.size / (1024 * 1024)).toFixed(2)} MB</p> : null}
          <label className="tb-resume-field"><span>How should imported content be applied?</span><select value={importMode} onChange={(event) => setImportMode(event.target.value)} disabled={working}><option value="merge">Merge with the current draft</option><option value="replace">Replace current editable draft</option></select></label>
          <p className="tb-resume-modal-intro">Merge preserves existing entries and appends non-duplicates. Replace changes the editable draft only; saved ResumeVersion history is preserved.</p>
          <label className="tb-resume-consent"><input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} disabled={working} /><span>I consent to sending this resume document to Google Gemini for parsing.</span></label>
          {localError ? <p className="tb-resume-ai-inline-error" role="alert">{localError}</p> : null}
          <div className="tb-resume-modal-actions"><button type="button" className="tb-resume-secondary-button" onClick={onClose} disabled={working}>Cancel</button><button type="submit" className="tb-resume-primary-button" disabled={working || !file || !consent}>{working ? 'Importing…' : 'Parse and import'}</button></div>
        </form>
      </section>
    </div>
  );
}
