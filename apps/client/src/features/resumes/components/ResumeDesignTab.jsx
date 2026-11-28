import { useMemo } from 'react';

const TEMPLATES = [
  {
    id: 'classic-ats',
    name: 'Classic ATS',
    tagline: 'Traditional monochrome hierarchy with crisp section rules.',
    preview: 'classic',
  },
  {
    id: 'modern-engineering',
    name: 'Modern Engineering',
    tagline: 'Technical profile, grouped skills and a restrained accent.',
    preview: 'modern',
  },
  {
    id: 'executive-minimal',
    name: 'Executive Minimal',
    tagline: 'Confident typography, generous whitespace and fine dividers.',
    preview: 'executive',
  },
  {
    id: 'compact-tech',
    name: 'Compact Tech',
    tagline: 'Dense but readable layout for project-heavy technical resumes.',
    preview: 'compact',
  },
  {
    id: 'graduate-fresher',
    name: 'Graduate / Fresher',
    tagline: 'Education, projects and skills appear before experience.',
    preview: 'graduate',
  },
  {
    id: 'accent-sidebar-top',
    name: 'Accent Top Banner',
    tagline: 'Bold top banner with a single-column ATS-readable body.',
    preview: 'banner',
  },
];

const SECTIONS = [
  ['summary', 'Summary'],
  ['experience', 'Experience'],
  ['education', 'Education'],
  ['skills', 'Skills'],
  ['projects', 'Projects'],
  ['certifications', 'Certifications'],
  ['achievements', 'Achievements'],
  ['customSections', 'Custom Sections'],
];

const VISIBILITY_SECTIONS = [
  ['personalInfo', 'Personal information'],
  ...SECTIONS,
];

const ACCENTS = [
  ['navy', '#24364b', 'Navy'],
  ['purple', '#6548c7', 'Purple'],
  ['charcoal', '#394150', 'Charcoal'],
  ['teal', '#147d83', 'Teal'],
  ['burgundy', '#873d58', 'Burgundy'],
  ['forest', '#35684e', 'Forest'],
  ['slate', '#64748b', 'Slate'],
  ['black', '#171717', 'Black'],
];

function TemplateThumbnail({ preview }) {
  return (
    <span
      className={`tb-resume-template-preview mini-paper preview-${preview}`}
      aria-hidden="true"
    >
      <span className="mini-paper-header">
        <span className="mini-paper-name" />
        <span className="mini-paper-role" />
        <span className="mini-paper-contact" />
      </span>

      <span className="mini-paper-section mini-paper-summary">
        <span className="mini-paper-section-title" />
        <span className="mini-paper-line long" />
        <span className="mini-paper-line medium" />
        <span className="mini-paper-line short" />
      </span>

      <span className="mini-paper-section mini-paper-experience">
        <span className="mini-paper-section-title" />
        <span className="mini-paper-entry-title" />
        <span className="mini-paper-line long" />
        <span className="mini-paper-line medium" />
      </span>

      <span className="mini-paper-section mini-paper-education">
        <span className="mini-paper-section-title" />
        <span className="mini-paper-entry-title" />
        <span className="mini-paper-line medium" />
      </span>

      <span className="mini-paper-section mini-paper-skills">
        <span className="mini-paper-section-title" />
        <span className="mini-paper-line long" />
        <span className="mini-paper-line short" />
      </span>
    </span>
  );
}

export default function ResumeDesignTab({
  templateId,
  layout = {},
  onTemplateChange,
  onLayoutChange,
  disabled = false,
}) {
  const currentOrder = useMemo(() => {
    const validIds = SECTIONS.map(([id]) => id);
    const supplied = Array.isArray(layout.sectionOrder)
      ? layout.sectionOrder.filter((id) => validIds.includes(id))
      : [];

    const uniqueSupplied = [...new Set(supplied)];
    const missing = validIds.filter((id) => !uniqueSupplied.includes(id));

    return [...uniqueSupplied, ...missing];
  }, [layout.sectionOrder]);

  const visibility = layout.visibleSections || {};

  function moveSection(index, direction) {
    const nextIndex = index + direction;

    if (nextIndex < 0 || nextIndex >= currentOrder.length) {
      return;
    }

    const next = [...currentOrder];

    [next[index], next[nextIndex]] = [
      next[nextIndex],
      next[index],
    ];

    onLayoutChange('sectionOrder', next);
  }

  return (
    <div className="tb-resume-design-tab">
      <div className="eyebrow">DESIGN &amp; LAYOUT</div>

      <h2>Make the document feel like yours.</h2>

      <p>
        Choose from six single-column, ATS-friendly layouts. Your design
        preferences are saved with the resume draft and used in the document
        preview and export.
      </p>

      <section className="tb-resume-design-group tb-resume-template-group">
        <div>
          <h3>Choose a template</h3>
          <p>
            Each template has its own typography, hierarchy, spacing and
            accent treatment.
          </p>
        </div>

        <div className="tb-resume-template-grid tb-resume-template-grid-six">
          {TEMPLATES.map((template) => {
            const selected = templateId === template.id;

            return (
              <button
                key={template.id}
                type="button"
                className={[
                  'tb-resume-template-option',
                  selected ? 'selected' : '',
                ].filter(Boolean).join(' ')}
                onClick={() => onTemplateChange(template.id)}
                disabled={disabled}
                aria-pressed={selected}
                aria-label={`Select ${template.name} template`}
              >
                <TemplateThumbnail preview={template.preview} />

                <span className="tb-resume-template-copy">
                  <strong>{template.name}</strong>
                  <small>{template.tagline}</small>
                </span>

                {selected ? (
                  <span className="tb-resume-template-selected">
                    Selected
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
      </section>

      <section className="tb-resume-design-group">
        <div>
          <h3>Typography &amp; spacing</h3>
          <p>
            Choose a reading style and control how much information fits on
            each page.
          </p>
        </div>

        <div className="tb-resume-design-controls tb-resume-design-controls-wide">
          <label>
            Font family
            <select
              disabled={disabled}
              value={layout.fontFamily || 'sans'}
              onChange={(event) =>
                onLayoutChange('fontFamily', event.target.value)
              }
            >
              <option value="sans">Clean sans-serif</option>
              <option value="serif">Classic serif</option>
              <option value="mono-accent">Mono accent</option>
            </select>
          </label>

          <label>
            Density
            <select
              disabled={disabled}
              value={layout.density || 'standard'}
              onChange={(event) =>
                onLayoutChange('density', event.target.value)
              }
            >
              <option value="compact">Compact</option>
              <option value="standard">Standard</option>
              <option value="comfortable">Comfortable</option>
            </select>
          </label>

          <label>
            Line spacing
            <select
              disabled={disabled}
              value={layout.lineSpacing || 'normal'}
              onChange={(event) =>
                onLayoutChange('lineSpacing', event.target.value)
              }
            >
              <option value="tight">Tight</option>
              <option value="normal">Normal</option>
              <option value="relaxed">Relaxed</option>
            </select>
          </label>

          <label>
            Page margins
            <select
              disabled={disabled}
              value={layout.pageMargins || 'standard'}
              onChange={(event) =>
                onLayoutChange('pageMargins', event.target.value)
              }
            >
              <option value="narrow">Narrow</option>
              <option value="standard">Standard</option>
              <option value="wide">Wide</option>
            </select>
          </label>

          <label>
            Paper size
            <select value="A4" disabled>
              <option value="A4">A4</option>
            </select>
          </label>
        </div>
      </section>

      <section className="tb-resume-design-group">
        <div>
          <h3>Accent palette</h3>
          <p>
            Accent color changes visual emphasis only. Resume content remains
            selectable text.
          </p>
        </div>

        <div className="tb-resume-accent-grid">
          {ACCENTS.map(([id, color, label]) => {
            const selected = (layout.accent || 'navy') === id;

            return (
              <button
                key={id}
                type="button"
                className={[
                  'tb-resume-accent-option',
                  selected ? 'selected' : '',
                ].filter(Boolean).join(' ')}
                onClick={() => onLayoutChange('accent', id)}
                disabled={disabled}
                aria-pressed={selected}
                aria-label={`Use ${label} accent`}
              >
                <span style={{ backgroundColor: color }} />
                <strong>{label}</strong>
              </button>
            );
          })}
        </div>
      </section>

      <section className="tb-resume-design-group">
        <div>
          <h3>Section order</h3>
          <p>
            Personal information stays at the top. Move the remaining
            sections to match your story.
          </p>
        </div>

        <div className="tb-resume-section-order-list">
          {currentOrder.map((sectionId, index) => {
            const label =
              SECTIONS.find(([id]) => id === sectionId)?.[1] || sectionId;

            return (
              <div
                className="tb-resume-section-order-row"
                key={sectionId}
              >
                <span className="tb-resume-section-order-number">
                  {index + 1}
                </span>

                <strong>{label}</strong>

                <div>
                  <button
                    type="button"
                    onClick={() => moveSection(index, -1)}
                    disabled={disabled || index === 0}
                    aria-label={`Move ${label} up`}
                  >
                    ↑
                  </button>

                  <button
                    type="button"
                    onClick={() => moveSection(index, 1)}
                    disabled={disabled || index === currentOrder.length - 1}
                    aria-label={`Move ${label} down`}
                  >
                    ↓
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      <section className="tb-resume-design-group">
        <div>
          <h3>Section visibility</h3>
          <p>
            Hide sections from the preview and exported document without
            deleting their content.
          </p>
        </div>

        <div className="tb-resume-visibility-grid">
          {VISIBILITY_SECTIONS.map(([id, label]) => (
            <label
              className="tb-resume-visibility-option"
              key={id}
            >
              <input
                type="checkbox"
                checked={visibility[id] !== false}
                disabled={disabled}
                onChange={(event) =>
                  onLayoutChange('visibleSections', {
                    ...visibility,
                    [id]: event.target.checked,
                  })
                }
              />
              <span>{label}</span>
            </label>
          ))}
        </div>
      </section>
    </div>
  );
}