export default function ResumeSourceBadge({ type }) {
  if (type !== 'skill' && type !== 'project') return null;
  return (
    <span className="tb-resume-source-badge" title="Imported from your completed or verified roadmap activity">
      Roadmap {type === 'skill' ? 'Skill' : 'Project'}
    </span>
  );
}
