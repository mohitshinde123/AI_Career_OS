import { useState } from 'react';
import { apiRequest } from '../../../lib/api.js';

const SCORE_LABELS = [
  ['keywords', 'Keywords'], ['impact', 'Impact'], ['formatting', 'Formatting'], ['roleFit', 'Role fit'],
];

function ScoreBar({ label, score }) {
  return <div className="tb-resume-score-row"><div><span>{label}</span><strong>{score}/100</strong></div><div className="tb-resume-score-track"><i style={{ width: `${score}%` }} /></div></div>;
}

function evidenceLabel(value) {
  if (value === 'verified') return 'Already verified on your roadmap';
  if (value === 'not_verified') return 'Present on roadmap, not verified';
  return 'No matching roadmap evidence found';
}

export default function ResumeJdMatcherPanel({ resumeId, getToken, beforeAiAction, onAcceptSuggestion, disabled = false }) {
  const [jobDescription, setJobDescription] = useState('');
  const [targetRoleTitle, setTargetRoleTitle] = useState('');
  const [consent, setConsent] = useState(false);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);
  const [accepted, setAccepted] = useState([]);

  async function analyze(event) {
    event.preventDefault();
    setError('');
    setResult(null);
    if (!consent) { setError('Consent is required before sending resume and job-description content to Gemini.'); return; }
    if (jobDescription.trim().length < 50) { setError('Paste a job description containing at least 50 characters.'); return; }
    setWorking(true);
    try {
      const expectedRecordVersion = await beforeAiAction();
      const token = await getToken();
      if (!resumeId || resumeId === 'new') { throw new Error('Save your resume draft before running JD match analysis.'); }
      const data = await apiRequest(`/resumes/${encodeURIComponent(resumeId)}/analyze-jd`, {
        token,
        method: 'POST',
        body: { expectedRecordVersion, jobDescription, targetRoleTitle, aiProcessingConsent: true },
      });
      setResult(data);
      setAccepted([]);
    } catch (requestError) {
      setError(requestError.message || 'Job description analysis failed.');
    } finally {
      setWorking(false);
    }
  }

  async function acceptSuggestion(suggestion, index) {
    const key = `${suggestion.resumeSection}:${suggestion.keyword}:${(suggestion.sourceNodeIds || []).join(',')}:${index}`;
    setWorking(true);
    setError('');
    try {
      await onAcceptSuggestion(suggestion);
      setAccepted((current) => [...current, key]);
    } catch (requestError) {
      setError(requestError.message || 'The suggestion could not be added.');
    } finally {
      setWorking(false);
    }
  }

  return (
    <section className="tb-resume-ai-card tb-resume-jd-panel">
      <div className="tb-resume-ai-heading"><div><span className="eyebrow">AI JOB MATCH</span><h2>JD Matcher & ATS Score</h2><p>Compare your current saved draft with a job description. The result is an estimate, not an employer ATS result.</p></div><span className="tb-resume-ai-pill">Gemini + rules</span></div>
      <form className="tb-resume-ai-form" onSubmit={analyze}>
        <label className="tb-resume-field"><span>Target role title (optional)</span><input value={targetRoleTitle} onChange={(event) => setTargetRoleTitle(event.target.value)} maxLength={160} placeholder="Use this resume's target role by default" disabled={disabled || working} /></label>
        <label className="tb-resume-field"><span>Job description</span><textarea value={jobDescription} onChange={(event) => setJobDescription(event.target.value)} rows={7} maxLength={30000} placeholder="Paste the target job description here…" disabled={disabled || working} /></label>
        <label className="tb-resume-consent"><input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} disabled={disabled || working} /><span>I consent to processing my resume content and this job description with Google Gemini for this analysis.</span></label>
        <button className="tb-resume-primary-button" type="submit" disabled={disabled || working || !consent || jobDescription.trim().length < 50}>{working ? 'Analyzing…' : 'Analyze match'}</button>
      </form>
      {error ? <p className="tb-resume-ai-inline-error" role="alert">{error}</p> : null}

      {result ? <div className="tb-resume-jd-results" aria-live="polite">
        <div className="tb-resume-ats-score"><span>Overall match score</span><strong>{result.atsScore}<small>/100</small></strong><p>Keywords 35% · Impact 20% · Formatting 20% · Role fit 25%</p></div>
        <div className="tb-resume-score-breakdown">{SCORE_LABELS.map(([key, label]) => <ScoreBar key={key} label={label} score={result.categoryScores?.[key] ?? 0} />)}</div>
        {result.scoreExplanation?.length ? <ul className="tb-resume-score-explanations">{result.scoreExplanation.map((item) => <li key={item}>{item}</li>)}</ul> : null}

        <div className="tb-resume-ai-result-section"><h3>Matched keywords <span>{result.matchedKeywords?.length || 0}</span></h3>
          {result.matchedKeywords?.length ? <div className="tb-resume-keyword-chips">{result.matchedKeywords.map((item) => <span className="matched" key={`${item.keyword}-${item.category}`}>{item.keyword}</span>)}</div> : <p className="tb-resume-ai-empty">No direct keyword matches were found.</p>}
        </div>
        <div className="tb-resume-ai-result-section"><h3>Missing keywords <span>{result.missingKeywords?.length || 0}</span></h3>
          {result.missingKeywords?.length ? <div className="tb-resume-missing-keyword-list">{result.missingKeywords.map((item) => <article key={`${item.keyword}-${item.category}`}><div><strong>{item.keyword}</strong><small>{item.category === 'hard' ? 'Hard skill / requirement' : 'Soft skill / requirement'}</small><p>{item.context}</p><span className={`tb-resume-evidence-state ${item.roadmapEvidence || 'not_found'}`}>{evidenceLabel(item.roadmapEvidence)}</span></div></article>)}</div> : <p className="tb-resume-ai-empty">No missing keywords were identified.</p>}
        </div>
        <div className="tb-resume-ai-result-section"><h3>Formatting red flags <span>{result.formattingRedFlags?.length || 0}</span></h3>
          {result.formattingRedFlags?.length ? <div className="tb-resume-red-flag-list">{result.formattingRedFlags.map((flag, index) => <article key={`${flag.code}-${index}`} className={`severity-${flag.severity}`}><strong>{flag.message}</strong><small>{flag.severity.toUpperCase()} · {flag.section || flag.code}</small></article>)}</div> : <p className="tb-resume-ai-empty">No formatting flags were returned by the deterministic checks.</p>}
        </div>
        <div className="tb-resume-ai-result-section"><h3>One-click resume suggestions <span>{result.skillInsertionSuggestions?.length || 0}</span></h3>
          {result.skillInsertionSuggestions?.length ? <div className="tb-resume-suggestion-list">{result.skillInsertionSuggestions.map((suggestion, index) => {
            const key = `${suggestion.resumeSection}:${suggestion.keyword}:${(suggestion.sourceNodeIds || []).join(',')}:${index}`;
            const canImport = suggestion.source === 'verified_roadmap' && suggestion.sourceNodeIds?.length && ['skills', 'projects'].includes(suggestion.resumeSection);
            return <article key={key}><div><strong>{suggestion.keyword}</strong><small>{suggestion.resumeSection} · {suggestion.source === 'verified_roadmap' ? 'Verified roadmap evidence' : 'Existing resume facts'}</small><p>{suggestion.suggestedText}</p></div><button type="button" className="tb-resume-secondary-button" disabled={working || accepted.includes(key) || !canImport} onClick={() => acceptSuggestion(suggestion, index)}>{accepted.includes(key) ? 'Added' : canImport ? 'Add to resume' : 'Manual review required'}</button></article>;
          })}</div> : <p className="tb-resume-ai-empty">No importable verified roadmap suggestions were returned.</p>}
        </div>
      </div> : null}
    </section>
  );
}
