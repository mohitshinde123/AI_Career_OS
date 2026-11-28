import { useEffect, useMemo, useState } from 'react';
import { apiRequest } from '../../../lib/api.js';

export default function ResumeContentOptimizer({ resumeId, draft, getToken, beforeAiAction, onAcceptBullet, onAcceptSummary, disabled = false }) {
  const [mode, setMode] = useState('rewrite_bullet');
  const [section, setSection] = useState('experience');
  const [entryId, setEntryId] = useState('');
  const [bulletIndex, setBulletIndex] = useState(0);
  const [consent, setConsent] = useState(false);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);
  const [selectedSummary, setSelectedSummary] = useState(0);

  const entries = useMemo(() => draft?.[section] || [], [draft, section]);
  const selectedEntry = entries.find((item) => item.entryId === entryId) || entries[0] || null;
  const bullets = selectedEntry?.bullets || [];

  useEffect(() => {
    if (!selectedEntry) {
      setEntryId('');
      setBulletIndex(0);
      return;
    }
    if (selectedEntry.entryId !== entryId) {
      setEntryId(selectedEntry.entryId);
      setBulletIndex(0);
    } else if (bulletIndex >= bullets.length) {
      setBulletIndex(Math.max(0, bullets.length - 1));
    }
  }, [selectedEntry, entryId, bulletIndex, bullets.length]);

  async function generate(event) {
    event.preventDefault();
    setError('');
    setResult(null);
    if (!consent) { setError('Consent is required before sending resume content to Gemini.'); return; }
    if (mode === 'rewrite_bullet' && (!selectedEntry || !bullets[bulletIndex])) {
      setError('Select an existing experience or project bullet before rewriting it.');
      return;
    }
    setWorking(true);
    try {
      const expectedRecordVersion = await beforeAiAction();
      const token = await getToken();
      const targetResumeId = !resumeId || resumeId === 'new' ? 'new' : resumeId;
      const safeExpectedVersion = Number.isFinite(Number(expectedRecordVersion))
        ? Number(expectedRecordVersion)
        : 0;
      const payloadBase = {
        expectedRecordVersion: safeExpectedVersion,
        aiProcessingConsent: true,
        ...(targetResumeId === 'new' && draft ? { draftContent: draft } : {}),
      };
      const body = mode === 'rewrite_bullet'
        ? { operation: 'rewrite_bullet', section, entryId: selectedEntry.entryId, bulletIndex, ...payloadBase }
        : { operation: 'generate_summary', ...payloadBase };
      const data = await apiRequest(`/resumes/${encodeURIComponent(targetResumeId)}/optimize`, { token, method: 'POST', body });
      setResult(data);
      setSelectedSummary(0);
    } catch (requestError) {
      setError(requestError.message || 'The optimizer could not complete this request.');
    } finally {
      setWorking(false);
    }
  }

  async function acceptBullet() {
    if (!result || result.operation !== 'rewrite_bullet') return;
    setWorking(true);
    try {
      await onAcceptBullet({ section: result.section, entryId: result.entryId, bulletIndex: result.bulletIndex, text: result.proposedText });
      setResult(null);
    } catch (requestError) { setError(requestError.message || 'The rewritten bullet could not be applied.'); }
    finally { setWorking(false); }
  }

  async function acceptSummary() {
    const option = result?.options?.[selectedSummary];
    if (!option) return;
    setWorking(true);
    try {
      await onAcceptSummary(option.text);
      setResult(null);
    } catch (requestError) { setError(requestError.message || 'The summary could not be applied.'); }
    finally { setWorking(false); }
  }

  return (
    <section className="tb-resume-ai-card tb-resume-optimizer">
      <div className="tb-resume-ai-heading"><div><span className="eyebrow">AI CONTENT OPTIMIZER</span><h2>Improve wording without changing your facts.</h2><p>Gemini proposes edits from your saved resume facts and verified roadmap evidence. Nothing is applied until you accept it.</p></div><span className="tb-resume-ai-pill">Evidence bounded</span></div>
      <div className="tb-resume-ai-subtabs"><button type="button" className={mode === 'rewrite_bullet' ? 'active' : ''} onClick={() => { setMode('rewrite_bullet'); setResult(null); }}>Rewrite a bullet</button><button type="button" className={mode === 'generate_summary' ? 'active' : ''} onClick={() => { setMode('generate_summary'); setResult(null); }}>Generate summary</button></div>
      <form className="tb-resume-ai-form" onSubmit={generate}>
        {mode === 'rewrite_bullet' ? <>
          <div className="tb-resume-ai-form-grid">
            <label className="tb-resume-field"><span>Section</span><select value={section} onChange={(event) => { setSection(event.target.value); setEntryId(''); setBulletIndex(0); setResult(null); }} disabled={working || disabled}><option value="experience">Experience</option><option value="projects">Projects</option></select></label>
            <label className="tb-resume-field"><span>Entry</span><select value={selectedEntry?.entryId || ''} onChange={(event) => { setEntryId(event.target.value); setBulletIndex(0); setResult(null); }} disabled={working || disabled || !entries.length}><option value="">Select an entry</option>{entries.map((entry, index) => <option value={entry.entryId} key={entry.entryId}>{section === 'experience' ? (entry.jobTitle || entry.company || `Experience ${index + 1}`) : (entry.name || `Project ${index + 1}`)}</option>)}</select></label>
          </div>
          <label className="tb-resume-field"><span>Existing bullet</span><select value={bulletIndex} onChange={(event) => { setBulletIndex(Number(event.target.value)); setResult(null); }} disabled={working || disabled || !bullets.length}>{bullets.map((bullet, index) => <option value={index} key={`${index}-${bullet.slice(0, 24)}`}>{`Bullet ${index + 1}: ${bullet.slice(0, 95)}`}</option>)}</select></label>
          {bullets[bulletIndex] ? <blockquote className="tb-resume-original-bullet">{bullets[bulletIndex]}</blockquote> : <p className="tb-resume-ai-empty">Add a factual bullet to an experience or project entry first.</p>}
        </> : <div className="tb-resume-ai-summary-note">Generate two concise 2–4 sentence summary options from the current resume, selected target role and verified roadmap facts. You choose which option to apply.</div>}
        <label className="tb-resume-consent"><input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} disabled={working || disabled} /><span>I consent to sending the selected resume facts to Google Gemini for this suggestion.</span></label>
        <button type="submit" className="tb-resume-primary-button" disabled={working || disabled || !consent}>{working ? 'Generating…' : mode === 'rewrite_bullet' ? 'Rewrite selected bullet' : 'Generate 2 summary options'}</button>
      </form>
      {error ? <p className="tb-resume-ai-inline-error" role="alert">{error}</p> : null}
      {result?.operation === 'rewrite_bullet' ? <div className="tb-resume-optimizer-result"><div><span>Original</span><p>{result.originalText}</p></div><div className="proposed"><span>Proposed rewrite</span><p>{result.proposedText}</p></div><details><summary>Source facts used</summary><ul>{result.sourceFacts.map((fact) => <li key={fact}>{fact}</li>)}</ul></details><div className="tb-resume-modal-actions"><button type="button" className="tb-resume-secondary-button" onClick={() => setResult(null)}>Discard</button><button type="button" className="tb-resume-primary-button" onClick={acceptBullet} disabled={working}>Accept rewrite</button></div></div> : null}
      {result?.operation === 'generate_summary' ? <div className="tb-resume-summary-options">{result.options.map((option, index) => <label key={index} className={`tb-resume-summary-option ${selectedSummary === index ? 'selected' : ''}`}><input type="radio" name="resume-summary-option" checked={selectedSummary === index} onChange={() => setSelectedSummary(index)} /><span><strong>Option {index + 1}</strong><p>{option.text}</p><small>{option.sourceFacts.length} source facts used</small></span></label>)}<div className="tb-resume-modal-actions"><button type="button" className="tb-resume-secondary-button" onClick={() => setResult(null)}>Discard</button><button type="button" className="tb-resume-primary-button" onClick={acceptSummary} disabled={working}>Use selected summary</button></div></div> : null}
    </section>
  );
}
