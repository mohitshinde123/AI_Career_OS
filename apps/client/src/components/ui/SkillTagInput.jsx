import { useId, useMemo, useRef, useState } from 'react';
import { Plus, X } from 'lucide-react';

function normalizeSkillKey(value) {
  return String(value || '')
    .trim()
    .toLowerCase();
}

function normalizeSuggestion(item) {
  if (!item) return null;
  if (typeof item === 'string') {
    const label = item.trim();
    return label ? { id: label, label } : null;
  }
  const label = String(item.label || item.name || item.skillName || item.title || '').trim();
  const id = String(item.id || item.skillId || label).trim();
  if (!label) return null;
  return { id, label };
}

/**
 * Reusable pure-JS multi-select skill tag combobox with active-roadmap quick-add chips.
 * Eliminates fragile comma-separated skill text inputs across Evidence Ledger & Build Studio.
 */
export default function SkillTagInput({
  label = 'Skills Demonstrated',
  value = [],
  onChange,
  suggestions = [],
  roadmapSkills = [],
  placeholder = 'Search or add a skill (press Enter)…',
  maxTags = 12,
  helperText = '',
  id: customId = '',
}) {
  const generatedId = useId();
  const inputId = customId || generatedId;
  const inputRef = useRef(null);

  const [query, setQuery] = useState('');
  const [dropdownOpen, setDropdownOpen] = useState(false);

  const selectedTags = useMemo(() => {
    if (!Array.isArray(value)) return [];
    const seen = new Set();
    const result = [];
    for (const raw of value) {
      const cleaned = String(raw || '').trim();
      const key = normalizeSkillKey(cleaned);
      if (!cleaned || seen.has(key)) continue;
      seen.add(key);
      result.push(cleaned);
    }
    return result;
  }, [value]);

  const selectedKeySet = useMemo(
    () => new Set(selectedTags.map(normalizeSkillKey)),
    [selectedTags],
  );

  const normalizedRoadmapSkills = useMemo(() => {
    const seen = new Set();
    const list = [];
    for (const item of roadmapSkills) {
      const normalized = normalizeSuggestion(item);
      if (!normalized) continue;
      const key = normalizeSkillKey(normalized.label);
      if (seen.has(key)) continue;
      seen.add(key);
      list.push(normalized);
    }
    return list;
  }, [roadmapSkills]);

  const allSuggestions = useMemo(() => {
    const seen = new Set();
    const combined = [];
    for (const raw of [...normalizedRoadmapSkills, ...suggestions]) {
      const normalized = normalizeSuggestion(raw);
      if (!normalized) continue;
      const key = normalizeSkillKey(normalized.label);
      if (seen.has(key)) continue;
      seen.add(key);
      combined.push(normalized);
    }
    return combined;
  }, [normalizedRoadmapSkills, suggestions]);

  const filteredSuggestions = useMemo(() => {
    const trimmed = normalizeSkillKey(query);
    return allSuggestions
      .filter((item) => !selectedKeySet.has(normalizeSkillKey(item.label)))
      .filter((item) => (!trimmed ? true : normalizeSkillKey(item.label).includes(trimmed)))
      .slice(0, 7);
  }, [allSuggestions, query, selectedKeySet]);

  const quickAddRoadmapChips = useMemo(
    () =>
      normalizedRoadmapSkills
        .filter((item) => !selectedKeySet.has(normalizeSkillKey(item.label)))
        .slice(0, 8),
    [normalizedRoadmapSkills, selectedKeySet],
  );

  const canAddMore = selectedTags.length < maxTags;
  const trimmedQuery = query.trim();
  const exactMatchExists =
    selectedKeySet.has(normalizeSkillKey(trimmedQuery)) ||
    filteredSuggestions.some((item) => normalizeSkillKey(item.label) === normalizeSkillKey(trimmedQuery));

  function addTag(rawLabel) {
    const cleaned = String(rawLabel || '').trim();
    if (!cleaned || !canAddMore) return;
    const key = normalizeSkillKey(cleaned);
    if (selectedKeySet.has(key)) {
      setQuery('');
      return;
    }
    onChange?.([...selectedTags, cleaned]);
    setQuery('');
    setDropdownOpen(false);
    inputRef.current?.focus();
  }

  function removeTag(labelToRemove) {
    const removeKey = normalizeSkillKey(labelToRemove);
    onChange?.(selectedTags.filter((tag) => normalizeSkillKey(tag) !== removeKey));
  }

  function handleKeyDown(event) {
    if (event.key === 'Enter') {
      event.preventDefault();
      if (filteredSuggestions.length > 0 && trimmedQuery) {
        const exact = filteredSuggestions.find(
          (item) => normalizeSkillKey(item.label) === normalizeSkillKey(trimmedQuery),
        );
        addTag(exact ? exact.label : trimmedQuery);
      } else if (trimmedQuery) {
        addTag(trimmedQuery);
      }
      return;
    }

    if (event.key === ',' && trimmedQuery) {
      event.preventDefault();
      addTag(trimmedQuery);
      return;
    }

    if (event.key === 'Backspace' && !query && selectedTags.length > 0) {
      removeTag(selectedTags[selectedTags.length - 1]);
      return;
    }

    if (event.key === 'Escape') {
      setDropdownOpen(false);
    }
  }

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <label
          htmlFor={inputId}
          className="block text-xs font-semibold text-[var(--text-primary)]"
        >
          {label}
        </label>
        <span className="font-mono text-[11px] tabular-nums text-[var(--text-secondary)]">
          {selectedTags.length}/{maxTags}
        </span>
      </div>

      {/* Combobox Container */}
      <div className="relative">
        <div
          onClick={() => inputRef.current?.focus()}
          className="flex min-h-[44px] flex-wrap items-center gap-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--input-bg)] px-2.5 py-1.5 transition-colors focus-within:border-[var(--color-primary)] focus-within:ring-2 focus-within:ring-[var(--focus-ring)]"
        >
          {selectedTags.map((tag) => (
            <span
              key={tag}
              className="inline-flex items-center gap-1 rounded-md border border-[var(--color-soft-green)] bg-[var(--bg-active-nav)] px-2 py-0.5 text-xs font-medium text-[var(--color-primary)]"
            >
              <span>{tag}</span>
              <button
                type="button"
                onClick={(event) => {
                  event.stopPropagation();
                  removeTag(tag);
                }}
                aria-label={`Remove ${tag}`}
                className="inline-flex h-4 w-4 items-center justify-center rounded text-[var(--color-primary)]/70 transition-colors hover:bg-[var(--bg-surface)] hover:text-[var(--color-primary-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
              >
                <X className="h-3 w-3" aria-hidden="true" />
              </button>
            </span>
          ))}

          <input
            ref={inputRef}
            id={inputId}
            type="text"
            value={query}
            disabled={!canAddMore}
            onFocus={() => setDropdownOpen(true)}
            onBlur={() => {
              window.setTimeout(() => setDropdownOpen(false), 140);
            }}
            onChange={(event) => {
              setQuery(event.target.value);
              setDropdownOpen(true);
            }}
            onKeyDown={handleKeyDown}
            placeholder={selectedTags.length === 0 ? placeholder : canAddMore ? 'Add another skill…' : 'Limit reached'}
            className="min-w-[140px] flex-1 bg-transparent py-1 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none disabled:cursor-not-allowed"
            role="combobox"
            aria-expanded={dropdownOpen && (filteredSuggestions.length > 0 || Boolean(trimmedQuery))}
            aria-autocomplete="list"
          />
        </div>

        {/* Autocomplete Dropdown */}
        {dropdownOpen && canAddMore && (filteredSuggestions.length > 0 || (trimmedQuery && !exactMatchExists)) ? (
          <ul
            role="listbox"
            className="absolute left-0 right-0 z-30 mt-1 max-h-48 overflow-y-auto rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] py-1 shadow-sm"
          >
            {filteredSuggestions.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  onMouseDown={(event) => {
                    event.preventDefault();
                    addTag(item.label);
                  }}
                  className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-elevated)] focus-visible:bg-[var(--bg-elevated)] focus-visible:outline-none"
                >
                  <span>{item.label}</span>
                  <Plus className="h-3.5 w-3.5 text-[var(--text-muted)]" aria-hidden="true" />
                </button>
              </li>
            ))}

            {trimmedQuery && !exactMatchExists ? (
              <li className={filteredSuggestions.length > 0 ? 'border-t border-[var(--border-color)]' : ''}>
                <button
                  type="button"
                  onMouseDown={(event) => {
                    event.preventDefault();
                    addTag(trimmedQuery);
                  }}
                  className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs font-semibold text-[var(--color-primary)] transition-colors hover:bg-[var(--bg-active-nav)] focus-visible:outline-none"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Add &ldquo;{trimmedQuery}&rdquo;</span>
                </button>
              </li>
            ) : null}
          </ul>
        ) : null}
      </div>

      {/* Quick-add chips from Active Roadmap */}
      {quickAddRoadmapChips.length > 0 && canAddMore ? (
        <div className="space-y-1.5">
          <span className="block text-[11px] font-medium text-[var(--text-secondary)]">
            Quick-add from your active roadmap:
          </span>
          <div className="flex flex-wrap gap-1.5">
            {quickAddRoadmapChips.map((chip) => (
              <button
                key={chip.id}
                type="button"
                onClick={() => addTag(chip.label)}
                className="inline-flex items-center gap-1 rounded-md border border-[var(--border-color)] bg-[var(--bg-elevated)] px-2 py-1 text-[11px] font-medium text-[var(--text-secondary)] transition-colors hover:border-[var(--color-soft-green)] hover:bg-[var(--bg-active-nav)] hover:text-[var(--color-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
              >
                <Plus className="h-3 w-3 shrink-0" aria-hidden="true" />
                <span>{chip.label}</span>
              </button>
            ))}
          </div>
        </div>
      ) : null}

      {helperText ? (
        <p className="mb-0 text-[11px] text-[var(--text-secondary)]">{helperText}</p>
      ) : null}
    </div>
  );
}
