import { useEffect, useRef, useState } from 'react';
import {
  A4_PAPER_MIN_HEIGHT_PX,
  A4_PAPER_WIDTH_PX,
  computeScaledFrameDimensions,
} from '../previewScale.js';

function contactLine(personalInfo = {}) {
  return [
    personalInfo.email,
    personalInfo.phone,
    personalInfo.location,
    personalInfo.linkedinUrl,
    personalInfo.githubUrl,
    personalInfo.website,
    personalInfo.portfolioUrl,
  ]
    .map((value) => String(value || '').trim())
    .filter(Boolean)
    .join(' · ');
}

function formatDateToken(value) {
  const token = String(value || '').trim();

  if (!token) {
    return '';
  }

  if (/^(?:19|20)\d{2}$/.test(token)) {
    return token;
  }

  const match = token.match(
    /^((?:19|20)\d{2})-(0[1-9]|1[0-2])$/,
  );

  if (!match) {
    return token;
  }

  const date = new Date(
    Number(match[1]),
    Number(match[2]) - 1,
    1,
  );

  if (Number.isNaN(date.getTime())) {
    return token;
  }

  return new Intl.DateTimeFormat('en', {
    month: 'short',
    year: 'numeric',
  }).format(date);
}

function formatResumeDate(dateStr) {
  const value = String(dateStr || '').trim();

  if (!value) {
    return '';
  }

  const rangeMatch = value.match(
    /^(.+?)\s+(?:-|–|—|to)\s+(.+)$/i,
  );

  if (rangeMatch) {
    const start = formatDateToken(rangeMatch[1]);
    const end = formatDateToken(rangeMatch[2]);

    return [start, end].filter(Boolean).join(' – ');
  }

  return formatDateToken(value);
}

function dateRange(startDate, endDate, isCurrent = false) {
  const start = formatResumeDate(startDate);
  const end = isCurrent
    ? 'Present'
    : formatResumeDate(endDate);

  return [start, end].filter(Boolean).join(' – ');
}

function displaySkillCategory(value) {
  const category = String(value || '').trim();
  const key = category.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

  const exactCategories = new Set([
    'Languages',
    'Frontend',
    'Backend & Databases',
    'AI & Tools',
    'Core CS',
  ]);

  if (exactCategories.has(category)) {
    return category;
  }

  if (
    /core cs|computer science|data structure|algorithm|object oriented|operating system|computer network|system design|software engineering/.test(key)
  ) {
    return 'Core CS';
  }

  if (
    /frontend|front end|web design|user interface|ui development/.test(key)
  ) {
    return 'Frontend';
  }

  if (
    /backend|back end|database|dbms|sql|server side|api development/.test(key)
  ) {
    return 'Backend & Databases';
  }

  if (
    /programming|language|coding/.test(key)
  ) {
    return 'Languages';
  }

  return 'AI & Tools';
}

function PaperSection({ title, children, empty = false }) {
  if (
    empty
    || children === null
    || children === undefined
    || children === false
  ) {
    return null;
  }

  return (
    <section className="tb-resume-paper-section">
      <h3>{title}</h3>
      {children}
    </section>
  );
}

function renderExperience(content) {
  const entries = (content.experience || []).filter(
    (entry) =>
      entry.jobTitle
      || entry.company
      || entry.location
      || (entry.bullets || []).length,
  );

  if (!entries.length) {
    return null;
  }

  return entries.map((entry, index) => {
    const metadata = [
      entry.company,
      entry.location,
      entry.employmentType,
    ]
      .map((value) => String(value || '').trim())
      .filter(Boolean)
      .join(' · ');

    const bullets = (entry.bullets || [])
      .map((bullet) => String(bullet || '').trim())
      .filter(Boolean);

    return (
      <div
        className="tb-resume-paper-entry"
        key={entry.entryId || `experience-${index}`}
      >
        <div className="paper-entry-heading">
          <strong>{entry.jobTitle || entry.company || 'Experience'}</strong>

          {dateRange(
            entry.startDate,
            entry.endDate,
            entry.isCurrent,
          ) ? (
            <span>
              {dateRange(
                entry.startDate,
                entry.endDate,
                entry.isCurrent,
              )}
            </span>
          ) : null}
        </div>

        {metadata ? <p>{metadata}</p> : null}

        {bullets.length ? (
          <ul>
            {bullets.map((bullet, bulletIndex) => (
              <li
                key={`${entry.entryId || index}-${bulletIndex}`}
              >
                {bullet}
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    );
  });
}

function renderEducation(content) {
  const entries = (content.education || []).filter(
    (entry) =>
      entry.qualification
      || entry.institution
      || entry.fieldOfStudy
      || entry.details,
  );

  if (!entries.length) {
    return null;
  }

  return entries.map((entry, index) => {
    const metadata = [
      entry.institution,
      entry.fieldOfStudy,
      entry.location,
      entry.grade,
    ]
      .map((value) => String(value || '').trim())
      .filter(Boolean)
      .join(' · ');

    const formattedDates = dateRange(
      entry.startDate,
      entry.endDate,
    );

    return (
      <div
        className="tb-resume-paper-entry"
        key={entry.entryId || `education-${index}`}
      >
        <div className="paper-entry-heading">
          <strong>
            {entry.qualification || entry.institution || 'Education'}
          </strong>

          {formattedDates ? <span>{formattedDates}</span> : null}
        </div>

        {metadata ? <p>{metadata}</p> : null}

        {entry.details ? <p>{entry.details}</p> : null}
      </div>
    );
  });
}

function renderSkills(content) {
  const groups = new Map();
  const seenSkills = new Set();

  for (const skill of content.skills || []) {
    const name = String(skill?.name || '').trim();
    const key = name.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

    if (!name || !key || seenSkills.has(key)) {
      continue;
    }

    seenSkills.add(key);

    const category = displaySkillCategory(skill.category);

    if (!groups.has(category)) {
      groups.set(category, []);
    }

    groups.get(category).push(name);
  }

  if (!groups.size) {
    return null;
  }

  const categoryOrder = [
    'Languages',
    'Frontend',
    'Backend & Databases',
    'AI & Tools',
    'Core CS',
  ];

  return (
    <div className="tb-resume-paper-skill-groups">
      {categoryOrder
        .filter((category) => groups.has(category))
        .map((category) => (
          <p key={category}>
            <strong>{category}:</strong>{' '}
            {groups.get(category).join(', ')}
          </p>
        ))}
    </div>
  );
}

function renderProjects(content) {
  const projects = (content.projects || []).filter(
    (project) =>
      project.name
      || project.description
      || project.role
      || (project.technologies || []).length
      || (project.bullets || []).length
      || project.projectUrl,
  );

  if (!projects.length) {
    return null;
  }

  return projects.map((project, index) => {
    const metadata = [
      project.role,
      (project.technologies || []).filter(Boolean).join(', '),
      project.projectUrl,
    ]
      .map((value) => String(value || '').trim())
      .filter(Boolean)
      .join(' · ');

    const bullets = (project.bullets || [])
      .map((bullet) => String(bullet || '').trim())
      .filter(Boolean);

    const formattedDates = dateRange(
      project.startDate,
      project.endDate,
    );

    return (
      <div
        className="tb-resume-paper-entry"
        key={project.entryId || `project-${index}`}
      >
        <div className="paper-entry-heading">
          <strong>{project.name || 'Project'}</strong>
          {formattedDates ? <span>{formattedDates}</span> : null}
        </div>

        {project.description ? <p>{project.description}</p> : null}

        {metadata ? <p>{metadata}</p> : null}

        {bullets.length ? (
          <ul>
            {bullets.map((bullet, bulletIndex) => (
              <li
                key={`${project.entryId || index}-${bulletIndex}`}
              >
                {bullet}
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    );
  });
}

function renderCertifications(content) {
  const certifications = (content.certifications || []).filter(
    (certification) =>
      certification.name
      || certification.title
      || certification.issuer
      || certification.organization
      || certification.description
      || certification.credentialId
      || certification.credentialUrl
      || certification.url,
  );

  if (!certifications.length) {
    return null;
  }

  return certifications.map((certification, index) => {
    const name = String(
      certification.name || certification.title || '',
    ).trim();

    const issuer = String(
      certification.issuer || certification.organization || '',
    ).trim();

    const date = formatResumeDate(
      certification.issueDate || certification.date,
    );

    const credentialId = String(
      certification.credentialId || '',
    ).trim();

    const credentialUrl = String(
      certification.credentialUrl || certification.url || '',
    ).trim();

    const metadata = [
      issuer,
      credentialId ? `Credential ID: ${credentialId}` : '',
      credentialUrl,
    ]
      .filter(Boolean)
      .join(' · ');

    return (
      <div
        className="tb-resume-paper-entry"
        key={
          certification.entryId
          || `certification-${name || index}-${index}`
        }
      >
        <div className="paper-entry-heading">
          <strong>{name || 'Certification'}</strong>
          {date ? <span>{date}</span> : null}
        </div>

        {metadata ? <p>{metadata}</p> : null}

        {certification.description ? (
          <p>{certification.description}</p>
        ) : null}
      </div>
    );
  });
}

function renderAchievements(content) {
  const achievements = (content.achievements || []).filter(
    (achievement) =>
      achievement.title
      || achievement.issuer
      || achievement.date
      || achievement.description
      || achievement.url,
  );

  if (!achievements.length) {
    return null;
  }

  return achievements.map((achievement, index) => {
    const title = String(achievement.title || '').trim();
    const issuer = String(achievement.issuer || '').trim();
    const date = formatResumeDate(achievement.date);
    const url = String(achievement.url || '').trim();

    const metadata = [
      issuer,
      url,
    ]
      .filter(Boolean)
      .join(' · ');

    return (
      <div
        className="tb-resume-paper-entry"
        key={
          achievement.entryId
          || `achievement-${title || index}-${index}`
        }
      >
        <div className="paper-entry-heading">
          <strong>{title || 'Achievement'}</strong>
          {date ? <span>{date}</span> : null}
        </div>

        {metadata ? <p>{metadata}</p> : null}

        {achievement.description ? (
          <p>{achievement.description}</p>
        ) : null}
      </div>
    );
  });
}

function renderCustomSections(content) {
  const sections = (content.customSections || []).filter(
    (section) =>
      section.title
      || (section.entries || []).some(
        (entry) =>
          entry.title
          || entry.subtitle
          || entry.description
          || entry.url
          || (entry.bullets || []).length,
      ),
  );

  if (!sections.length) {
    return null;
  }

  return sections.map((section, sectionIndex) => {
    const entries = (section.entries || []).filter(
      (entry) =>
        entry.title
        || entry.subtitle
        || entry.description
        || entry.date
        || entry.url
        || (entry.bullets || []).length,
    );

    if (!entries.length) {
      return null;
    }

    return (
      <PaperSection
        key={section.sectionId || `custom-section-${sectionIndex}`}
        title={section.title || 'Additional Information'}
        empty={!entries.length}
      >
        {entries.map((entry, entryIndex) => {
          const bullets = (entry.bullets || [])
            .map((bullet) => String(bullet || '').trim())
            .filter(Boolean);

          const formattedDate = formatResumeDate(entry.date);

          return (
            <div
              className="tb-resume-paper-entry"
              key={entry.entryId || `custom-entry-${entryIndex}`}
            >
              <div className="paper-entry-heading">
                <strong>{entry.title}</strong>
                {formattedDate ? <span>{formattedDate}</span> : null}
              </div>

              {entry.subtitle ? <p>{entry.subtitle}</p> : null}

              {entry.description ? <p>{entry.description}</p> : null}

              {entry.url ? <p>{entry.url}</p> : null}

              {bullets.length ? (
                <ul>
                  {bullets.map((bullet, bulletIndex) => (
                    <li key={`${entry.entryId || entryIndex}-${bulletIndex}`}>
                      {bullet}
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          );
        })}
      </PaperSection>
    );
  });
}

export default function ResumePaper({
  content = {},
  targetRole,
  templateId = 'classic-ats',
  layout = {},
  zoom = 82,
  scale,
  stageRef,
}) {
  const info = content.personalInfo || {};
  const paperRef = useRef(null);
  const [paperHeight, setPaperHeight] = useState(A4_PAPER_MIN_HEIGHT_PX);

  const activeScale = Math.max(
    0.35,
    Math.min(
      1.2,
      Number.isFinite(Number(scale)) && Number(scale) > 0
        ? Number(scale)
        : Number(zoom) / 100 || 0.62,
    ),
  );

  useEffect(() => {
    const paperEl = paperRef.current;

    if (!paperEl) {
      return undefined;
    }

    const measureHeight = () => {
      const nextHeight = Math.max(
        A4_PAPER_MIN_HEIGHT_PX,
        Math.ceil(paperEl.scrollHeight || paperEl.offsetHeight || A4_PAPER_MIN_HEIGHT_PX),
      );

      setPaperHeight((previous) =>
        Math.abs(previous - nextHeight) > 2 ? nextHeight : previous,
      );
    };

    measureHeight();

    if (typeof ResizeObserver === 'undefined') {
      return undefined;
    }

    const observer = new ResizeObserver(measureHeight);
    observer.observe(paperEl);

    return () => observer.disconnect();
  }, [content, layout, targetRole, templateId]);

  const scaledDimensions = computeScaledFrameDimensions(activeScale, paperHeight);

  const frameStyle = {
    width: `${scaledDimensions.width}px`,
    height: `${scaledDimensions.height}px`,
  };

  const paperStyle = {
    width: `${A4_PAPER_WIDTH_PX}px`,
    minHeight: `${A4_PAPER_MIN_HEIGHT_PX}px`,
    transform: `scale(${activeScale})`,
    transformOrigin: 'top left',
  };

  const visible = layout.visibleSections || {};

  const defaultOrder = templateId === 'graduate-fresher'
    ? [
      'education',
      'projects',
      'skills',
      'summary',
      'experience',
      'certifications',
      'achievements',
      'customSections',
    ]
    : templateId === 'compact-tech'
      ? [
        'projects',
        'skills',
        'experience',
        'summary',
        'education',
        'certifications',
        'achievements',
        'customSections',
      ]
      : [
        'summary',
        'experience',
        'education',
        'skills',
        'projects',
        'certifications',
        'achievements',
        'customSections',
      ];

  const requestedOrder = Array.isArray(layout.sectionOrder)
    ? layout.sectionOrder
    : [];

  const validRequestedOrder = requestedOrder.filter(
    (sectionId) => defaultOrder.includes(sectionId),
  );

  const uniqueRequestedOrder = [...new Set(validRequestedOrder)];

  const configuredOrder = [
    ...uniqueRequestedOrder,
    ...defaultOrder.filter(
      (sectionId) => !uniqueRequestedOrder.includes(sectionId),
    ),
  ];

  const experienceContent = renderExperience(content);
  const educationContent = renderEducation(content);
  const skillsContent = renderSkills(content);
  const projectsContent = renderProjects(content);
  const certificationsContent = renderCertifications(content);
  const achievementsContent = renderAchievements(content);
  const customSectionsContent = renderCustomSections(content);

  const summary = String(content.summary || '').trim();

  const sectionMap = {
    summary: summary ? (
      <PaperSection title="Professional Summary">
        <p>{summary}</p>
      </PaperSection>
    ) : null,

    experience: experienceContent ? (
      <PaperSection title="Experience">
        {experienceContent}
      </PaperSection>
    ) : null,

    education: educationContent ? (
      <PaperSection title="Education">
        {educationContent}
      </PaperSection>
    ) : null,

    skills: skillsContent ? (
      <PaperSection title="Skills">
        {skillsContent}
      </PaperSection>
    ) : null,

    projects: projectsContent ? (
      <PaperSection title="Projects">
        {projectsContent}
      </PaperSection>
    ) : null,

    certifications: certificationsContent ? (
      <PaperSection title="Certifications">
        {certificationsContent}
      </PaperSection>
    ) : null,

    achievements: achievementsContent ? (
      <PaperSection title="Achievements">
        {achievementsContent}
      </PaperSection>
    ) : null,

    customSections: customSectionsContent,
  };

  const normalizedTemplateIds = new Set([
    'classic-ats',
    'modern-engineering',
    'executive-minimal',
    'compact-tech',
    'graduate-fresher',
    'accent-sidebar-top',
  ]);

  const activeTemplateId = normalizedTemplateIds.has(templateId)
    ? templateId
    : 'classic-ats';

  const fontFamily = [
    'sans',
    'serif',
    'mono-accent',
  ].includes(layout.fontFamily)
    ? layout.fontFamily
    : 'sans';

  const density = [
    'compact',
    'standard',
    'comfortable',
  ].includes(layout.density)
    ? layout.density
    : 'standard';

  const lineSpacing = [
    'tight',
    'normal',
    'relaxed',
  ].includes(layout.lineSpacing)
    ? layout.lineSpacing
    : 'normal';

  const pageMargins = [
    'narrow',
    'standard',
    'wide',
  ].includes(layout.pageMargins)
    ? layout.pageMargins
    : 'standard';

  const accent = [
    'navy',
    'purple',
    'charcoal',
    'teal',
    'burgundy',
    'forest',
    'slate',
    'black',
  ].includes(layout.accent)
    ? layout.accent
    : 'navy';

  return (
    <div
      ref={stageRef}
      className="tb-resume-paper-viewport"
      aria-label="Resume preview viewport"
    >
      <div
        className="tb-resume-paper-scale-frame"
        style={frameStyle}
      >
        <article
          ref={paperRef}
          id="resume-print-root"
          className={[
            'tb-resume-paper',
            `template-${activeTemplateId}`,
            `font-${fontFamily}`,
            `density-${density}`,
            `line-${lineSpacing}`,
            `margins-${pageMargins}`,
            `accent-${accent}`,
          ].join(' ')}
          style={paperStyle}
          aria-label="Live A4 resume preview"
          data-template={activeTemplateId}
          data-density={density}
        >
          {visible.personalInfo !== false ? (
            <header className="tb-resume-paper-header">
              <h1 className={!info.fullName ? 'paper-placeholder' : ''}>
                {info.fullName || 'Your name'}
              </h1>

              <p
                className={[
                  'tb-resume-paper-role',
                  !targetRole?.roleTitle ? 'paper-placeholder' : '',
                ].filter(Boolean).join(' ')}
              >
                {targetRole?.roleTitle || 'Target role'}
              </p>

              <p
                className={[
                  'tb-resume-paper-contact',
                  !contactLine(info) ? 'paper-placeholder' : '',
                ].filter(Boolean).join(' ')}
              >
                {contactLine(info) || 'Add your contact information'}
              </p>
            </header>
          ) : null}

          <div className="tb-resume-paper-body">
            {configuredOrder.map((sectionId) => {
              if (visible[sectionId] === false) {
                return null;
              }

              const section = sectionMap[sectionId];

              if (!section) {
                return null;
              }

              return (
                <div
                  className="tb-resume-paper-section-slot"
                  key={sectionId}
                >
                  {section}
                </div>
              );
            })}
          </div>

          <footer className="tb-resume-paper-footer">
            {activeTemplateId === 'modern-engineering'
              ? 'Professional Resume'
              : activeTemplateId === 'graduate-fresher'
                ? 'Candidate Profile'
                : 'Resume'}
          </footer>
        </article>
      </div>
    </div>
  );
}