import { useEffect, useRef, useState } from 'react';

export default function ResumeCoverLetterDialog({ open, targetRoleTitle = '', onClose, onGenerate, onExport, working = false }) {
  const [companyName, setCompanyName] = useState('');
  const [roleTitle, setRoleTitle] = useState(targetRoleTitle);
  const [hiringManagerName, setHiringManagerName] = useState('');
  const [jobDescription, setJobDescription] = useState('');
  const [tone, setTone] = useState('professional');
  const [consent, setConsent] = useState(false);
  const [generated, setGenerated] = useState(null);
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [error, setError] = useState('');
  const [busyAction, setBusyAction] = useState('');
  const [copied, setCopied] = useState(false);
  const wasOpenRef = useRef(false);

  useEffect(() => {
    if (open && !wasOpenRef.current) {
      setRoleTitle(targetRoleTitle || '');
      setGenerated(null);
      setSubject('');
      setBody('');
      setError('');
      setConsent(false);
      setCopied(false);
    }
    wasOpenRef.current = open;
  }, [open, targetRoleTitle]);

  if (!open) return null;

  async function generate(event) {
    event.preventDefault();
    setError('');
    if (!consent) { setError('Consent is required before sending your saved resume and job description to Gemini.'); return; }
    setBusyAction('generate');
    try {
      const result = await onGenerate({ companyName, roleTitle, hiringManagerName, jobDescription, tone, aiProcessingConsent: true });
      setGenerated(result);
      setSubject(result.subject || '');
      setBody(result.body || '');
      setCopied(false);
    } catch (requestError) { setError(requestError.message || 'The cover letter could not be generated.'); }
    finally { setBusyAction(''); }
  }

  async function copyLetter() {
    setError('');
    try {
      await navigator.clipboard.writeText(`${subject}\n\n${body}`);
      setCopied(true);
    } catch {
      setError('Clipboard access was blocked by the browser. Select the letter text and copy it manually.');
    }
  }

  async function exportLetter() {
    setError('');
    setBusyAction('export');
    try {
      await onExport({ companyName, roleTitle, subject, body });
    } catch (requestError) { setError(requestError.message || 'The cover letter PDF could not be generated.'); }
    finally { setBusyAction(''); }
  }

  return (
    <div className="tb-resume-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !working && !busyAction) onClose(); }}>
      <section className="tb-resume-modal tb-resume-cover-letter-modal" role="dialog" aria-modal="true" aria-labelledby="resume-cover-title">
        <header><h2 id="resume-cover-title">AI cover letter</h2><button type="button" onClick={onClose} disabled={working || Boolean(busyAction)} aria-label="Close dialog">×</button></header>
        {!generated ? <form onSubmit={generate}>
          <p className="tb-resume-modal-intro">The letter uses your current saved ResumeVersion and verified Phase 3 project proofs. Save your latest draft as a version before generation; Gemini will not invent qualifications or outcomes.</p>
          <div className="tb-resume-ai-form-grid">
            <label className="tb-resume-field"><span>Company name</span><input value={companyName} onChange={(event) => setCompanyName(event.target.value)} required minLength={2} maxLength={160} /></label>
            <label className="tb-resume-field"><span>Role title</span><input value={roleTitle} onChange={(event) => setRoleTitle(event.target.value)} required minLength={2} maxLength={160} /></label>
            <label className="tb-resume-field"><span>Hiring manager (optional)</span><input value={hiringManagerName} onChange={(event) => setHiringManagerName(event.target.value)} maxLength={120} placeholder="Hiring Manager" /></label>
            <label className="tb-resume-field"><span>Tone</span><select value={tone} onChange={(event) => setTone(event.target.value)}><option value="professional">Professional</option><option value="concise">Concise</option></select></label>
          </div>
          <label className="tb-resume-field"><span>Target job description</span><textarea rows={7} value={jobDescription} onChange={(event) => setJobDescription(event.target.value)} minLength={100} maxLength={30000} required placeholder="Paste the target job description…" /></label>
          <label className="tb-resume-consent"><input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} /><span>I consent to processing my saved resume, verified project evidence and job description with Google Gemini.</span></label>
          {error ? <p className="tb-resume-ai-inline-error" role="alert">{error}</p> : null}
          <div className="tb-resume-modal-actions"><button type="button" className="tb-resume-secondary-button" onClick={onClose} disabled={working}>Cancel</button><button type="submit" className="tb-resume-primary-button" disabled={working || !consent || jobDescription.trim().length < 100}>{busyAction === 'generate' || working ? 'Generating…' : 'Generate cover letter'}</button></div>
        </form> : <div className="tb-resume-cover-letter-editor">
          <div className="tb-resume-cover-letter-meta"><span>Based on saved version v{generated.sourceVersionNumber}</span><span>{generated.verifiedProjectsUsed?.length || 0} verified roadmap projects referenced</span></div>
          <label className="tb-resume-field"><span>Subject</span><input value={subject} onChange={(event) => setSubject(event.target.value)} maxLength={180} /></label>
          <label className="tb-resume-field"><span>Cover letter</span><textarea rows={17} value={body} onChange={(event) => setBody(event.target.value)} maxLength={8000} /></label>
          <p className="tb-resume-modal-intro">Review and edit the generated letter before copying or exporting. Your edits are not saved to the resume.</p>
          {error ? <p className="tb-resume-ai-inline-error" role="alert">{error}</p> : null}
          <div className="tb-resume-modal-actions"><button type="button" className="tb-resume-secondary-button" onClick={copyLetter} disabled={Boolean(busyAction)}> {copied ? 'Copied' : 'Copy to clipboard'}</button><button type="button" className="tb-resume-secondary-button" onClick={() => { setGenerated(null); setError(''); }} disabled={Boolean(busyAction)}>Regenerate</button><button type="button" className="tb-resume-primary-button" onClick={exportLetter} disabled={Boolean(busyAction) || body.trim().length < 100}>{busyAction === 'export' ? 'Preparing PDF…' : 'Download PDF'}</button></div>
        </div>}
      </section>
    </div>
  );
}
