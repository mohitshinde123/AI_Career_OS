import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useAuth } from "@clerk/react";
import { InlineError, PageLoader } from "../../components/Feedback.jsx";
import {
  apiDownload,
  apiDownloadPost,
  apiRequest,
  apiUpload,
} from "../../lib/api.js";
import { useCareerState } from "../../lib/career-state.jsx";
import { SPRING_SNAPPY, m } from "../../lib/motion.js";
import ResumePaper from "./components/ResumePaper.jsx";
import ResumeSourceBadge from "./components/ResumeSourceBadge.jsx";
import ResumeDesignTab from "./components/ResumeDesignTab.jsx";
import ResumeImportDialog from "./components/ResumeImportDialog.jsx";
import ResumeJdMatcherPanel from "./components/ResumeJdMatcherPanel.jsx";
import ResumeAnalysisPanel from "./components/ResumeAnalysisPanel.jsx";
import ResumeContentOptimizer from "./components/ResumeContentOptimizer.jsx";
import ResumeCoverLetterDialog from "./components/ResumeCoverLetterDialog.jsx";
import {
  clampManualZoomPercent,
  computeFitScale,
  resolvePreviewScale,
} from "./previewScale.js";
import "./ResumeStudio.css";
import { validateResumeContent } from "@talentbridge/contracts/resume-validation";

const emptyContent = () => ({
  personalInfo: {
    fullName: "",
    email: "",
    phone: "",
    location: "",
    website: "",
    linkedinUrl: "",
    githubUrl: "",
    portfolioUrl: "",
  },
  summary: "",
  experience: [],
  education: [],
  skills: [],
  projects: [],
  certifications: [],
  achievements: [],
  customSections: [],
});

const DEFAULT_LAYOUT = Object.freeze({
  fontFamily: "sans",
  fontScale: "standard",
  density: "standard",
  lineSpacing: "normal",
  pageMargins: "standard",
  accent: "navy",
  pageSize: "A4",
  sectionOrder: [],
  visibleSections: {
    personalInfo: true,
    summary: true,
    experience: true,
    education: true,
    skills: true,
    projects: true,
    certifications: true,
    achievements: true,
    customSections: true,
  },
});

const TEMPLATE_LABELS = {
  "classic-ats": "Classic ATS",
  "modern-engineering": "Modern Engineering",
  "executive-minimal": "Executive Minimal",
  "compact-tech": "Compact Tech",
  "graduate-fresher": "Graduate / Fresher",
  "accent-sidebar-top": "Accent Top Banner",
};

const newId = () =>
  globalThis.crypto?.randomUUID?.() ||
  "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === "x" ? r : (r & 0x3) | 0x8).toString(16);
  });

const clone = (value) => JSON.parse(JSON.stringify(value ?? null));

const SECTION_ITEMS = [
  ["personalInfo", "Personal info"],
  ["summary", "Summary"],
  ["experience", "Experience"],
  ["education", "Education"],
  ["skills", "Skills"],
  ["projects", "Projects"],
  ["certifications", "Certifications"],
  ["achievements", "Achievements"],
  ["customSections", "Custom sections"],
];

const TABS = [
  "Content",
  "Design & layout",
  "Resume Analysis",
  "Tailor to a role",
  "AI Copilot",
  "Version history",
];

const TAB_QUERY_MAP = {
  content: "Content",
  design: "Design & layout",
  analysis: "Resume Analysis",
  tailor: "Tailor to a role",
  copilot: "AI Copilot",
  history: "Version history",
};

function Field({
  label,
  value = "",
  onChange,
  type = "text",
  placeholder = "",
  maxLength,
  help,
}) {
  return (
    <label className="tb-resume-field">
      <span>{label}</span>
      <input
        type={type}
        value={value || ""}
        maxLength={maxLength}
        placeholder={placeholder}
        onChange={(event) => onChange(event.target.value)}
      />
      {help ? <small>{help}</small> : null}
    </label>
  );
}

function TextArea({
  label,
  value = "",
  onChange,
  placeholder = "",
  rows = 4,
  help,
}) {
  return (
    <label className="tb-resume-field">
      <span>{label}</span>
      <textarea
        value={value || ""}
        rows={rows}
        placeholder={placeholder}
        onChange={(event) => onChange(event.target.value)}
      />
      {help ? <small>{help}</small> : null}
    </label>
  );
}

function EditorCard({ title, subtitle, children, actions }) {
  return (
    <section className="tb-resume-editor-card">
      <header>
        <div>
          <h3>{title}</h3>
          {subtitle ? <p>{subtitle}</p> : null}
        </div>
        {actions}
      </header>
      {children}
    </section>
  );
}

function EntryControls({ onUp, onDown, onRemove, first, last }) {
  return (
    <div className="tb-resume-entry-controls">
      <button
        type="button"
        onClick={onUp}
        disabled={first}
        aria-label="Move entry up"
      >
        ↑
      </button>
      <button
        type="button"
        onClick={onDown}
        disabled={last}
        aria-label="Move entry down"
      >
        ↓
      </button>
      <button type="button" className="remove" onClick={onRemove}>
        Remove
      </button>
    </div>
  );
}

function ResumeValidationPanel({ report }) {
  return (
    <aside className="tb-resume-validation-panel" aria-live="polite">
      <div className="validation-panel-heading">
        <strong>Resume checks</strong>
        <span>
          {report.errors.length
            ? `${report.errors.length} issue(s)`
            : "Rules checked"}
        </span>
      </div>

      {report.errors.length ? (
        report.errors.map((item) => (
          <p
            className="validation-issue error"
            key={`${item.code}-${item.path}`}
          >
            <b>!</b> {item.message}
          </p>
        ))
      ) : (
        <p className="validation-ok">
          No blocking date or contact-format errors.
        </p>
      )}

      {report.warnings.slice(0, 6).map((item) => (
        <p
          className="validation-issue warning"
          key={`${item.code}-${item.path}`}
        >
          <b>•</b> {item.message}
        </p>
      ))}

      {report.warnings.length > 6 ? (
        <small>{report.warnings.length - 6} more warning(s).</small>
      ) : null}

      <small>
        Estimated pages: {report.estimatedPages}. These are deterministic
        content checks, not an ATS score.
      </small>
    </aside>
  );
}

function Modal({ title, onClose, children }) {
  return (
    <div
      className="tb-resume-modal-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <section
        className="tb-resume-modal"
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <header>
          <h2>{title}</h2>
          <button type="button" onClick={onClose} aria-label="Close dialog">
            ×
          </button>
        </header>
        {children}
      </section>
    </div>
  );
}

function ImportWarningBanner({
  message,
  warnings = [],
  expanded,
  onToggle,
  onDismiss,
}) {
  return (
    <div
      className="tb-resume-alert success tb-resume-import-banner"
      role="status"
      aria-live="polite"
    >
      <div className="tb-resume-import-banner-heading">
        <span>{message}</span>

        <div className="tb-resume-import-banner-actions">
          <button
            type="button"
            onClick={onToggle}
            aria-expanded={expanded}
          >
            {expanded ? "Hide details" : "View details"}
          </button>

          <button
            type="button"
            onClick={onDismiss}
            aria-label="Dismiss import message"
            title="Dismiss"
          >
            ×
          </button>
        </div>
      </div>

      {expanded ? (
        <div className="tb-resume-import-warning-details">
          <strong>Import details</strong>

          {warnings.length ? (
            <ul>
              {warnings.map((warning, index) => (
                <li key={`${index}-${warning}`}>
                  {warning}
                </li>
              ))}
            </ul>
          ) : (
            <p>No parsing warnings were reported.</p>
          )}
        </div>
      ) : null}
    </div>
  );
}

function makeCertificationEntry() {
  return {
    entryId: newId(),
    name: "",
    title: "",
    issuer: "",
    organization: "",
    issueDate: "",
    date: "",
    credentialId: "",
    credentialUrl: "",
    url: "",
    description: "",
  };
}

function makeAchievementEntry() {
  return {
    entryId: newId(),
    title: "",
    issuer: "",
    date: "",
    description: "",
    url: "",
  };
}

export default function ResumeStudioPage() {
  const { resumeId } = useParams();
  const isNewDraft = !resumeId || resumeId === "new";
  const { getToken } = useAuth();
  const { refreshCareerState } = useCareerState();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const requestedTabParam = (searchParams.get("tab") || "").toLowerCase();
  const resolvedInitialTab = TAB_QUERY_MAP[requestedTabParam] || "Content";

  const [resume, setResume] = useState(null);
  const [draft, setDraft] = useState(emptyContent());
  const [templateId, setTemplateId] = useState("classic-ats");
  const [layout, setLayout] = useState(clone(DEFAULT_LAYOUT));

  const [recordVersion, setRecordVersion] = useState(0);
  const recordVersionRef = useRef(0);

  const latestDraftRef = useRef(emptyContent());
  const latestTemplateRef = useRef("classic-ats");
  const latestLayoutRef = useRef(clone(DEFAULT_LAYOUT));

  const [loading, setLoading] = useState(true);
  const [isDirty, setIsDirty] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [autoSavePaused, setAutoSavePaused] = useState(false);
  const [saveState, setSaveState] = useState("Saved");

  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const [importBanner, setImportBanner] = useState(null);
  const [importWarningsExpanded, setImportWarningsExpanded] = useState(false);

  const [activeTab, setActiveTab] = useState(resolvedInitialTab);
  const [activeSection, setActiveSection] = useState("personalInfo");

  useEffect(() => {
    if (requestedTabParam && TAB_QUERY_MAP[requestedTabParam]) {
      setActiveTab(TAB_QUERY_MAP[requestedTabParam]);
    }
  }, [requestedTabParam]);

  const [versions, setVersions] = useState([]);
  const [selectedVersion, setSelectedVersion] = useState(null);

  const [zoomMode, setZoomMode] = useState("fit");
  const [fitScale, setFitScale] = useState(0.62);
  const [manualZoom, setManualZoom] = useState(80);
  const previewColumnRef = useRef(null);
  const previewStageRef = useRef(null);

  const [titleDraft, setTitleDraft] = useState("");
  const titleDraftRef = useRef("");
  const [savingTitle, setSavingTitle] = useState(false);

  const [showExportWarning, setShowExportWarning] = useState(false);
  const [missingExportFields, setMissingExportFields] = useState([]);

  const [roles, setRoles] = useState([]);
  const [roleSearch, setRoleSearch] = useState("");
  const [selectedRoleId, setSelectedRoleId] = useState("");
  const [selectedRolePath, setSelectedRolePath] = useState(null);
  const [roleLoading, setRoleLoading] = useState(false);

  const [profileOptions, setProfileOptions] = useState(null);
  const [profileSelection, setProfileSelection] = useState([
    "fullName",
    "location",
    "highestEducation",
    "skills",
  ]);
  const [showProfileModal, setShowProfileModal] = useState(false);

  const [importSection, setImportSection] = useState("skills");
  const [importItems, setImportItems] = useState([]);
  const [importLoading, setImportLoading] = useState(false);
  const [showImportModal, setShowImportModal] = useState(false);

  const [showResumeImportDialog, setShowResumeImportDialog] = useState(false);
  const [showCoverLetterDialog, setShowCoverLetterDialog] = useState(false);
  const [confirmDialog, setConfirmDialog] = useState(null);

  const [newCustomSectionTitle, setNewCustomSectionTitle] =
    useState("Certifications");

  const timerRef = useRef(null);
  const dirtyRef = useRef(false);
  const saveInFlightRef = useRef(null);

  const report = useMemo(
    () => validateResumeContent(draft),
    [draft],
  );

  const previewContent = selectedVersion?.content || draft;
  const previewTemplate = selectedVersion?.templateId || templateId;
  const previewLayout = selectedVersion?.layout || layout;
  const previewRole = selectedVersion?.targetRole || resume?.targetRole;

  const isArchived = resume?.status === "archived";

  const applyServerResume = useCallback((data) => {
    const loaded = data.resume;

    setResume(loaded);

    const nextDraft = {
      ...emptyContent(),
      ...(loaded.draftContent || {}),
      certifications: loaded.draftContent?.certifications || [],
      achievements: loaded.draftContent?.achievements || [],
      customSections: loaded.draftContent?.customSections || [],
    };

    latestDraftRef.current = nextDraft;
      if (isNewDraft) {
        dirtyRef.current = true;
        setSaveState("dirty");
      }
    setDraft(nextDraft);

    const nextTemplate = loaded.templateId || "classic-ats";

    latestTemplateRef.current = nextTemplate;
    setTemplateId(nextTemplate);

    const nextLayout = {
      ...clone(DEFAULT_LAYOUT),
      ...(loaded.layout || {}),
      visibleSections: {
        ...DEFAULT_LAYOUT.visibleSections,
        ...(loaded.layout?.visibleSections || {}),
      },
    };

    latestLayoutRef.current = nextLayout;
    setLayout(nextLayout);

    recordVersionRef.current = loaded.recordVersion || 0;
    setRecordVersion(loaded.recordVersion || 0);

    dirtyRef.current = false;
    setIsDirty(false);
    setAutoSavePaused(false);
    setSaveState("Saved");
    setSelectedVersion(null);
  }, []);

  const load = useCallback(
    async (signal) => {
      if (isNewDraft) {
        setResume({
          id: "new",
          title: "Untitled Resume",
          status: "draft",
          currentVersionNumber: 0,
          recordVersion: 0,
          targetRole: null,
        });
        const freshDraft = emptyContent();
        latestDraftRef.current = freshDraft;
        setDraft(freshDraft);
        latestTemplateRef.current = "classic-ats";
        setTemplateId("classic-ats");
        const freshLayout = clone(DEFAULT_LAYOUT);
        latestLayoutRef.current = freshLayout;
        setLayout(freshLayout);
        recordVersionRef.current = 0;
        setRecordVersion(0);
        dirtyRef.current = false;
        setIsDirty(false);
        setSaveState("Draft (unsaved)");
        setVersions([]);
        setLoading(false);
        return;
      }

      setLoading(true);
      setError("");

      try {
        const token = await getToken();

        const [resumeData, versionData] = await Promise.all([
          apiRequest(`/resumes/${resumeId}`, { token, signal }),
          apiRequest(`/resumes/${resumeId}/versions`, { token, signal }),
        ]);

        applyServerResume(resumeData);
        setVersions(versionData.items || []);
      } catch (requestError) {
        if (requestError.name !== "AbortError") {
          setError(requestError.message);

          if (requestError.status === 404) {
            navigate("/resumes", { replace: true });
          }
        }
      } finally {
        setLoading(false);
      }
    },
    [applyServerResume, getToken, isNewDraft, navigate, resumeId],
  );

  useEffect(() => {
    const controller = new AbortController();

    load(controller.signal);

    return () => controller.abort();
  }, [load]);

  useEffect(() => {
    if (resume?.title !== undefined) {
      const nextTitle = resume.title || "";
      setTitleDraft(nextTitle);
      titleDraftRef.current = nextTitle;
    }
  }, [resume?.title]);

  useEffect(() => {
    if (loading) return undefined;

    const previewColumn = previewColumnRef.current;
    const stageEl =
      previewStageRef.current
      || previewColumn?.querySelector(".tb-resume-paper-viewport");

    if (!previewColumn && !stageEl) return undefined;

    const updateFitScale = () => {
      const targetStage =
        previewStageRef.current
        || previewColumn?.querySelector(".tb-resume-paper-viewport");

      if (!targetStage) return;

      const stageWidth = targetStage.clientWidth;

      if (stageWidth > 0) {
        const nextScale = computeFitScale(stageWidth, 32);
        setFitScale((previous) =>
          Math.abs(previous - nextScale) > 0.005 ? nextScale : previous,
        );
      }
    };

    updateFitScale();

    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", updateFitScale);

      return () => window.removeEventListener("resize", updateFitScale);
    }

    const observer = new ResizeObserver(updateFitScale);

    if (previewColumn) {
      observer.observe(previewColumn);
    }

    if (stageEl) {
      observer.observe(stageEl);
    }

    return () => observer.disconnect();
  }, [loading, activeTab]);

  const activePreviewScale = useMemo(
    () =>
      resolvePreviewScale({
        zoomMode,
        fitScale,
        manualZoomPercent: manualZoom,
      }),
    [fitScale, manualZoom, zoomMode],
  );

  const displayZoomPercent = Math.round(activePreviewScale * 100);

  const commitResumeTitle = useCallback(async () => {
    if (!resume || isArchived) return;

    const trimmed = titleDraft.trim();

    if (!trimmed) {
      setTitleDraft(resume.title || "");
      return;
    }

    if (trimmed === (resume.title || "").trim()) {
      setTitleDraft(trimmed);
      return;
    }

    if (isNewDraft) {
      setResume((previous) => (previous ? { ...previous, title: trimmed } : previous));
      setTitleDraft(trimmed);
      return;
    }

    setSavingTitle(true);
    setError("");

    try {
      const token = await getToken();
      const result = await apiRequest(
        `/resumes/${encodeURIComponent(resumeId)}`,
        {
          token,
          method: "PATCH",
          body: { title: trimmed },
        },
      );

      const updated = result?.resume || result?.data?.resume || {};

      if (updated.recordVersion !== undefined) {
        recordVersionRef.current = updated.recordVersion;
        setRecordVersion(updated.recordVersion);
      }

      setResume((previous) =>
        previous
          ? {
              ...previous,
              ...updated,
              title: updated.title || trimmed,
            }
          : previous,
      );
      setTitleDraft(updated.title || trimmed);
    } catch (requestError) {
      setTitleDraft(resume.title || "");
      setError(requestError.message || "Could not rename resume.");
    } finally {
      setSavingTitle(false);
    }
  }, [getToken, isArchived, isNewDraft, resume, resumeId, titleDraft]);

  const saveDraftNow = useCallback(async () => {
    if (saveInFlightRef.current) {
      return saveInFlightRef.current;
    }

    if (!dirtyRef.current) {
      return null;
    }



    const snapshot = {
      content: clone(latestDraftRef.current),
      templateId: latestTemplateRef.current,
      layout: clone(latestLayoutRef.current),
    };

    const pending = (async () => {
      setIsSaving(true);
      setSaveState("Saving…");
      setError("");

      try {
        const token = await getToken();

        const result = isNewDraft
          ? await apiRequest("/resumes", {
              token,
              method: "POST",
              body: {
                ...(titleDraftRef.current.trim()
                  ? { title: titleDraftRef.current.trim() }
                  : {}),
                templateId: snapshot.templateId,
                content: snapshot.content,
                layout: snapshot.layout,
              },
            })
          : await apiRequest(`/resumes/${resumeId}/draft`, {
              token,
              method: "PUT",
              body: {
                expectedRecordVersion: recordVersionRef.current,
                ...snapshot,
              },
            });

        if (isNewDraft && result?.resume?.id) {
          navigate(`/resumes/${result.resume.id}`, { replace: true });
        }

        const updated = result.resume;

        recordVersionRef.current = updated.recordVersion;
        setRecordVersion(updated.recordVersion);

        setResume((previous) => ({
          ...previous,
          ...updated,
        }));

        refreshCareerState().catch(() => {});

        const sameDraft =
          JSON.stringify(latestDraftRef.current) ===
            JSON.stringify(snapshot.content) &&
          latestTemplateRef.current === snapshot.templateId &&
          JSON.stringify(latestLayoutRef.current) ===
            JSON.stringify(snapshot.layout);

        if (sameDraft) {
          const nextDraft = {
            ...emptyContent(),
            ...(updated.draftContent || {}),
            certifications: updated.draftContent?.certifications || [],
            achievements: updated.draftContent?.achievements || [],
            customSections: updated.draftContent?.customSections || [],
          };

          latestDraftRef.current = nextDraft;
      if (isNewDraft) {
        dirtyRef.current = true;
        setSaveState("dirty");
      }
          setDraft(nextDraft);

          dirtyRef.current = false;
          setIsDirty(false);
          setSaveState("Saved");
        } else {
          dirtyRef.current = true;
          setIsDirty(true);
          setSaveState("Unsaved changes");
        }

        setAutoSavePaused(false);

        return updated;
      } catch (requestError) {
        setSaveState(
          requestError.code === "RESUME_VERSION_CONFLICT"
            ? "Conflict"
            : "Save failed",
        );

        setAutoSavePaused(true);
        setError(requestError.message);

        throw requestError;
      } finally {
        setIsSaving(false);
      }
    })();

    saveInFlightRef.current = pending;

    try {
      return await pending;
    } finally {
      if (saveInFlightRef.current === pending) {
        saveInFlightRef.current = null;
      }
    }
  }, [getToken, isNewDraft, navigate, resumeId]);

  useEffect(() => {
    const flushDirtyNewDraft = () => {
      if (isNewDraft && dirtyRef.current && !saveInFlightRef.current) {
        saveDraftNow().catch(() => {});
      }
    };

    const onPageHide = () => {
      flushDirtyNewDraft();
    };

    window.addEventListener("pagehide", onPageHide);

    return () => {
      window.removeEventListener("pagehide", onPageHide);
      flushDirtyNewDraft();
    };
  }, [isNewDraft, saveDraftNow]);
  const flushDraftBeforeMutation = useCallback(async () => {
    if (saveInFlightRef.current) {
      await saveInFlightRef.current;
    }

    return recordVersionRef.current;
  }, []);

  useEffect(() => {
    if (
      !isDirty
      || isSaving
      || autoSavePaused
      || loading
    ) {
      return undefined;
    }

    setSaveState("Unsaved changes");
    return undefined;
  }, [
    autoSavePaused,
    draft,
    isDirty,
    isSaving,
    layout,
    loading,
    saveDraftNow,
    templateId,
  ]);

  useEffect(() => {
    const onBeforeUnload = (event) => {
      if (!isDirty) return;

      event.preventDefault();
      event.returnValue = "";
    };

    window.addEventListener("beforeunload", onBeforeUnload);

    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [isDirty]);

  function changeContent(mutator) {
    // Update the ref synchronously so actions such as Export PDF always see
    // the latest user-entered draft, even before React has re-rendered.
    const next = mutator(latestDraftRef.current);

    latestDraftRef.current = next;

    dirtyRef.current = true;
    setSelectedVersion(null);
    setAutoSavePaused(false);
    setDraft(next);
    setIsDirty(true);
    setSaveState("Unsaved changes");
  }

  function setPersonalField(key, value) {
    changeContent((previous) => ({
      ...previous,
      personalInfo: {
        ...previous.personalInfo,
        [key]: value,
      },
    }));
  }

  function setSummary(value) {
    changeContent((previous) => ({
      ...previous,
      summary: value,
    }));
  }

  function updateEntry(section, entryId, key, value) {
    changeContent((previous) => ({
      ...previous,
      [section]: (previous[section] || []).map((item) =>
        item.entryId === entryId
          ? { ...item, [key]: value }
          : item,
      ),
    }));
  }

  function updateCertificationField(entryId, key, value) {
    changeContent((previous) => ({
      ...previous,
      certifications: (previous.certifications || []).map((item) => {
        if (item.entryId !== entryId) {
          return item;
        }

        if (key === "name" || key === "title") {
          return {
            ...item,
            name: value,
            title: value,
          };
        }

        if (key === "issueDate" || key === "date") {
          return {
            ...item,
            issueDate: value,
            date: value,
          };
        }

        if (key === "issuer" || key === "organization") {
          return {
            ...item,
            issuer: value,
            organization: value,
          };
        }

        if (key === "credentialUrl" || key === "url") {
          return {
            ...item,
            credentialUrl: value,
            url: value,
          };
        }

        return {
          ...item,
          [key]: value,
        };
      }),
    }));
  }

  function addEntry(section, item) {
    changeContent((previous) => ({
      ...previous,
      [section]: [
        ...(previous[section] || []),
        { entryId: newId(), ...item },
      ],
    }));
  }

  function removeEntry(section, entryId) {
    changeContent((previous) => ({
      ...previous,
      [section]: (previous[section] || []).filter(
        (item) => item.entryId !== entryId,
      ),
    }));
  }

  function moveEntry(section, entryId, direction) {
    changeContent((previous) => {
      const rows = [...(previous[section] || [])];
      const index = rows.findIndex(
        (item) => item.entryId === entryId,
      );
      const nextIndex = index + direction;

      if (
        index < 0
        || nextIndex < 0
        || nextIndex >= rows.length
      ) {
        return previous;
      }

      [rows[index], rows[nextIndex]] = [
        rows[nextIndex],
        rows[index],
      ];

      return {
        ...previous,
        [section]: rows,
      };
    });
  }

  function changeTemplate(value) {
    dirtyRef.current = true;
    setSelectedVersion(null);

    latestTemplateRef.current = value;

    setTemplateId(value);
    setIsDirty(true);
    setAutoSavePaused(false);
  }

  function changeLayout(key, value) {
    dirtyRef.current = true;

    const next = {
      ...latestLayoutRef.current,
      [key]: value,
    };

    latestLayoutRef.current = next;

    setLayout(next);
    setSelectedVersion(null);
    setIsDirty(true);
    setAutoSavePaused(false);
  }

  function addCustomSection() {
    const title = newCustomSectionTitle.trim();

    if (!title) return;

    const existingSections =
      latestDraftRef.current.customSections || [];

    if (
      existingSections.some(
        (section) =>
          section.title.trim().toLowerCase() === title.toLowerCase(),
      )
    ) {
      setError("A custom section with this title already exists.");
      return;
    }

    changeContent((previous) => ({
      ...previous,
      customSections: [
        ...(previous.customSections || []),
        {
          sectionId: newId(),
          title,
          entries: [],
        },
      ],
    }));

    setNewCustomSectionTitle("");
    setError("");
  }

  function updateCustomSection(sectionId, key, value) {
    changeContent((previous) => ({
      ...previous,
      customSections: (previous.customSections || []).map((section) =>
        section.sectionId === sectionId
          ? { ...section, [key]: value }
          : section,
      ),
    }));
  }

  function removeCustomSection(sectionId) {
    changeContent((previous) => ({
      ...previous,
      customSections: (previous.customSections || []).filter(
        (section) => section.sectionId !== sectionId,
      ),
    }));
  }

  function addCustomSectionEntry(sectionId) {
    changeContent((previous) => ({
      ...previous,
      customSections: (previous.customSections || []).map((section) =>
        section.sectionId === sectionId
          ? {
              ...section,
              entries: [
                ...(section.entries || []),
                {
                  entryId: newId(),
                  title: "",
                  subtitle: "",
                  date: "",
                  description: "",
                  url: "",
                  bullets: [],
                },
              ],
            }
          : section,
      ),
    }));
  }

  function updateCustomSectionEntry(
    sectionId,
    entryId,
    key,
    value,
  ) {
    changeContent((previous) => ({
      ...previous,
      customSections: (previous.customSections || []).map((section) =>
        section.sectionId === sectionId
          ? {
              ...section,
              entries: (section.entries || []).map((entry) =>
                entry.entryId === entryId
                  ? { ...entry, [key]: value }
                  : entry,
              ),
            }
          : section,
      ),
    }));
  }

  function removeCustomSectionEntry(sectionId, entryId) {
    changeContent((previous) => ({
      ...previous,
      customSections: (previous.customSections || []).map((section) =>
        section.sectionId === sectionId
          ? {
              ...section,
              entries: (section.entries || []).filter(
                (entry) => entry.entryId !== entryId,
              ),
            }
          : section,
      ),
    }));
  }

  async function executeReloadServerDraft() {
    setConfirmDialog(null);
    setWorking(true);
    setError("");
    setNotice("");

    try {
      const token = await getToken();

      const [resumeData, versionData] = await Promise.all([
        apiRequest(`/resumes/${resumeId}`, { token }),
        apiRequest(`/resumes/${resumeId}/versions`, { token }),
      ]);

      applyServerResume(resumeData);
      setVersions(versionData.items || []);
      setNotice("The latest server draft has been loaded.");
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setWorking(false);
    }
  }

  function reloadServerDraft() {
    setConfirmDialog({
      title: "Reload latest server draft?",
      message:
        "Another tab may have saved a newer version. Reload the latest server draft and discard this tab's unsaved local edits?",
      confirmLabel: "Reload latest draft",
      onConfirm: executeReloadServerDraft,
    });
  }

  async function saveVersion() {
    setWorking(true);
    setError("");
    setNotice("");

    try {
      let targetResumeId = resumeId;

      if (isNewDraft) {
        const token = await getToken();
        const createdRes = await apiRequest("/resumes", {
          token,
          method: "POST",
          body: {
            templateId: latestTemplateRef.current,
            content: latestDraftRef.current,
            layout: latestLayoutRef.current,
          },
        });
        targetResumeId = createdRes.resume.id;
        recordVersionRef.current = createdRes.resume.recordVersion ?? 0;
        setRecordVersion(recordVersionRef.current);
      } else {
        await flushDraftBeforeMutation();
      }

      const token = await getToken();

      await apiRequest(`/resumes/${targetResumeId}/versions`, {
        token,
        method: "POST",
        body: {
          expectedRecordVersion: recordVersionRef.current,
        },
      });

      const data = await apiRequest(`/resumes/${targetResumeId}`, { token });

      applyServerResume(data);

      const history = await apiRequest(`/resumes/${targetResumeId}/versions`, { token });

      setVersions(history.items || []);
      if (isNewDraft) { navigate(`/resumes/${targetResumeId}`, { replace: true }); }
      setNotice("A new immutable resume version has been saved.");
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setWorking(false);
    }
  }

  async function ensureExportVersion() {
    // A historical version is exactly what the preview is displaying.
    // Export that version rather than substituting the current draft.
    if (selectedVersion?.id) {
      return selectedVersion.id;
    }

    // First persist all pending edits from the active draft.
    await flushDraftBeforeMutation();

    const token = await getToken();

    const liveSnapshot = {
      content: clone(latestDraftRef.current),
      templateId: latestTemplateRef.current,
      layout: clone(latestLayoutRef.current),
      targetRole: clone(resume?.targetRole || null),
    };

    let savedVersion = null;

    const currentVersionId = resume?.currentVersionId;

    if (currentVersionId) {
      try {
        const snapshotData = await apiRequest(
          `/resumes/${resumeId}/versions/${currentVersionId}`,
          { token },
        );

        savedVersion = snapshotData.version || null;
      } catch (requestError) {
        if (requestError.status !== 404) {
          throw requestError;
        }
      }
    }

    const savedSnapshot = savedVersion
      ? {
          content: savedVersion.content || {},
          templateId: savedVersion.templateId || "classic-ats",
          layout: savedVersion.layout || clone(DEFAULT_LAYOUT),
          targetRole: savedVersion.targetRole || null,
        }
      : null;

    const hasChangedSinceVersion =
      !savedSnapshot ||
      JSON.stringify(liveSnapshot.content) !==
        JSON.stringify(savedSnapshot.content) ||
      liveSnapshot.templateId !== savedSnapshot.templateId ||
      JSON.stringify(liveSnapshot.layout) !==
        JSON.stringify(savedSnapshot.layout) ||
      JSON.stringify(liveSnapshot.targetRole) !==
        JSON.stringify(savedSnapshot.targetRole);

    if (!hasChangedSinceVersion) {
      return currentVersionId;
    }

    // Create a snapshot after the draft has been persisted.
    await apiRequest(`/resumes/${resumeId}/versions`, {
      token,
      method: "POST",
      body: {
        expectedRecordVersion: recordVersionRef.current,
      },
    });

    // The version creation endpoint returns the new version, while the
    // resume endpoint exposes the new currentVersionId.
    const [resumeData, historyData] = await Promise.all([
      apiRequest(`/resumes/${resumeId}`, { token }),
      apiRequest(`/resumes/${resumeId}/versions`, { token }),
    ]);

    applyServerResume(resumeData);
    setVersions(historyData.items || []);

    const newVersionId = resumeData.resume?.currentVersionId;

    if (!newVersionId) {
      throw new Error(
        "The new resume version was created, but its version ID could not be retrieved.",
      );
    }

    return newVersionId;
  }

  async function downloadPdf() {
    setWorking(true);
    setError("");
    setNotice("");

    try {
      let targetResumeId = resumeId;

      if (isNewDraft) {
        if (!dirtyRef.current) {
          throw new Error("Add or import resume content before exporting a PDF.");
        }

        const created = await saveDraftNow();
        targetResumeId = created?.id || created?._id;

        if (!targetResumeId) {
          throw new Error("Could not save draft before exporting PDF.");
        }
      } else if (dirtyRef.current && !selectedVersion?.id) {
        await saveDraftNow();
      }

      const exportEndpoint = selectedVersion?.id
        ? `/resumes/${targetResumeId}/versions/${selectedVersion.id}/export.pdf`
        : `/resumes/${targetResumeId}/export.pdf`;

      const token = await getToken();
      const file = await apiDownload(exportEndpoint, { token });

      const objectUrl = URL.createObjectURL(file.blob);
      const anchor = document.createElement("a");

      anchor.href = objectUrl;
      anchor.download = file.filename || "talentbridge-resume.pdf";

      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();

      window.setTimeout(
        () => URL.revokeObjectURL(objectUrl),
        10000,
      );

      setNotice(
        "PDF export completed using the version shown in the preview.",
      );
    } catch (requestError) {
      setError(
        requestError.message || "The resume PDF could not be exported.",
      );
    } finally {
      setWorking(false);
    }
  }

  async function exportPdf() {
    // Validate the active editable draft, not currentVersion or a stale
    // historical preview snapshot.
    const liveDraftContent = latestDraftRef.current || emptyContent();
    const personalInfo = liveDraftContent.personalInfo || {};
    const missing = [];

    if (!String(personalInfo.fullName || "").trim()) {
      missing.push("Name");
    }

    if (
      !String(personalInfo.email || "").trim() &&
      !String(personalInfo.phone || "").trim()
    ) {
      missing.push("Contact");
    }

    if (
      !(liveDraftContent.skills || []).some(
        (item) => String(item.name || "").trim(),
      )
    ) {
      missing.push("Skills");
    }

    if (
      !(liveDraftContent.projects || []).some(
        (item) =>
          String(item.name || "").trim()
          || String(item.description || "").trim(),
      )
    ) {
      missing.push("Projects");
    }

    if (
      !(liveDraftContent.experience || []).some(
        (item) =>
          String(item.jobTitle || "").trim()
          || String(item.company || "").trim()
          || (item.bullets || []).some(
            (bullet) => String(bullet || "").trim(),
          ),
      )
    ) {
      missing.push("Experience");
    }

    setMissingExportFields(missing);

    // Run the same deterministic validation against the exact live draft
    // used to calculate the missing-field list.
    validateResumeContent(liveDraftContent);

    if (missing.length) {
      setShowExportWarning(true);
      return;
    }

    await downloadPdf();
  }

  async function confirmIncompleteExport() {
    setShowExportWarning(false);

    // downloadPdf flushes the latest live draft and creates a new snapshot
    // when the active draft differs from the saved current version.
    await downloadPdf();
  }

  function printResume() {
    setError("");
    window.print();
  }

  async function loadVersions() {
    const token = await getToken();

    if (isNewDraft) {
      setVersions([]);
      return;
    }

    const data = await apiRequest(
      `/resumes/${resumeId}/versions`,
      { token },
    );

    setVersions(data.items || []);
  }

  async function openVersion(versionId) {
    setWorking(true);
    setError("");

    try {
      const token = await getToken();

      const data = await apiRequest(
        `/resumes/${resumeId}/versions/${versionId}`,
        { token },
      );

      setSelectedVersion(data.version);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setWorking(false);
    }
  }

  async function executeRestoreVersion(versionToRestore) {
    if (!versionToRestore) return;

    setConfirmDialog(null);
    setWorking(true);
    setError("");
    setNotice("");

    try {
      await flushDraftBeforeMutation();

      const token = await getToken();

      await apiRequest(
        `/resumes/${resumeId}/versions/${versionToRestore.id}/restore`,
        {
          token,
          method: "POST",
          body: {
            expectedRecordVersion: recordVersionRef.current,
          },
        },
      );

      const data = await apiRequest(
        `/resumes/${resumeId}`,
        { token },
      );

      applyServerResume(data);
      await loadVersions();

      setNotice(
        `Version ${versionToRestore.versionNumber} was restored as a new current version.`,
      );

      setActiveTab("Content");
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setWorking(false);
    }
  }

  function restoreVersion() {
    if (!selectedVersion) return;

    const targetVersion = selectedVersion;
    setConfirmDialog({
      title: `Restore version ${targetVersion.versionNumber}?`,
      message: `Restore version ${targetVersion.versionNumber}? This creates a new version and preserves the full history.`,
      confirmLabel: "Restore version",
      onConfirm: () => executeRestoreVersion(targetVersion),
    });
  }

  async function openProfileRefresh() {
    setWorking(true);
    setError("");

    try {
      const token = await getToken();

      const data = await apiRequest(
        `/resumes/${isNewDraft ? "new" : resumeId}/profile-prefill`,
        { token },
      );

      setProfileOptions(data.fields);

      const initial = [
        "fullName",
        "location",
        "highestEducation",
        "skills",
      ];

      if (data.fields.targetRole) {
        initial.push("targetRole");
      }

      setProfileSelection(
        initial.filter((field) =>
          field === "skills"
            ? data.fields.skills?.length
            : field === "highestEducation"
              ? data.fields.highestEducation
              : field === "targetRole"
                ? data.fields.targetRole
                : data.fields[field],
        ),
      );

      setShowProfileModal(true);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setWorking(false);
    }
  }

  async function applyProfileRefresh() {
    if (!profileSelection.length) return;

    if (isNewDraft && profileOptions) {
      changeContent((current) => {
        const next = clone(current);
        if (profileSelection.includes("fullName") && profileOptions.fullName) {
          next.personalInfo.fullName = profileOptions.fullName;
        }
        if (profileSelection.includes("email") && profileOptions.email) {
          next.personalInfo.email = profileOptions.email;
        }
        if (profileSelection.includes("phone") && profileOptions.phone) {
          next.personalInfo.phone = profileOptions.phone;
        }
        if (profileSelection.includes("location") && profileOptions.location) {
          next.personalInfo.location = profileOptions.location;
        }
        if (profileSelection.includes("summary") && profileOptions.summary) {
          next.summary = profileOptions.summary;
        }
        if (profileSelection.includes("highestEducation") && Array.isArray(profileOptions.education)) {
          next.education = clone(profileOptions.education);
        }
        if (profileSelection.includes("skills") && Array.isArray(profileOptions.skills)) {
          next.skills = clone(profileOptions.skills);
        }
        return next;
      });
      if (profileSelection.includes("targetRole") && profileOptions.targetRole) {
        setResume((prev) => (prev ? { ...prev, targetRole: profileOptions.targetRole } : prev));
      }
      setShowProfileModal(false);
      setNotice("Profile fields applied to your unsaved draft.");
      return;
    }

    setWorking(true);
    setError("");
    setNotice("");

    try {
      await flushDraftBeforeMutation();

      const token = await getToken();

      if (isNewDraft) {
        changeContent((current) => {
          const next = clone(current);
          const fields = profileOptions || {};
          if (profileSelection.includes("fullName") && fields.fullName !== undefined) {
            next.personalInfo.fullName = fields.fullName;
          }
          if (profileSelection.includes("email") && fields.email !== undefined) {
            next.personalInfo.email = fields.email;
          }
          if (profileSelection.includes("phone") && fields.phone !== undefined) {
            next.personalInfo.phone = fields.phone;
          }
          if (profileSelection.includes("location") && fields.location !== undefined) {
            next.personalInfo.location = fields.location;
          }
          if (profileSelection.includes("summary") && fields.summary !== undefined) {
            next.summary = fields.summary;
          }
          if (profileSelection.includes("highestEducation") && Array.isArray(fields.education)) {
            next.education = clone(fields.education);
          }
          if (profileSelection.includes("skills") && Array.isArray(fields.skills)) {
            next.skills = clone(fields.skills);
          }
          return next;
        });

        if (profileSelection.includes("targetRole") && profileOptions?.targetRole) {
          setResume((prev) => (prev ? { ...prev, targetRole: profileOptions.targetRole } : prev));
        }

        setShowProfileModal(false);
        setNotice("Profile fields applied to your unsaved draft.");
        return;
      }

      const data = await apiRequest(
        `/resumes/${resumeId}/profile-refresh`,
        {
          token,
          method: "POST",
          body: {
            expectedRecordVersion: recordVersionRef.current,
            applyFields: profileSelection,
          },
        },
      );

      applyServerResume(data);
      setShowProfileModal(false);

      setNotice(
        `Profile fields refreshed: ${data.appliedFields.join(", ")}.`,
      );
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setWorking(false);
    }
  }

  async function openRoadmapImport(section) {
    setImportSection(section);
    setImportItems([]);
    setImportLoading(true);
    setShowImportModal(true);
    setError("");

    try {
      const token = await getToken();

      const data = await apiRequest(
        `/resumes/${resumeId}/roadmap-import-options?section=${section}`,
        { token },
      );

      setImportItems(data.items || []);
    } catch (requestError) {
      setError(requestError.message);
      setShowImportModal(false);
    } finally {
      setImportLoading(false);
    }
  }

  async function importItem(item) {
    setWorking(true);
    setError("");
    setNotice("");

    try {
      await flushDraftBeforeMutation();

      const token = await getToken();

      const data = await apiRequest(
        `/resumes/${resumeId}/roadmap-import`,
        {
          token,
          method: "POST",
          body: {
            expectedRecordVersion: recordVersionRef.current,
            section: importSection,
            nodeId: item.nodeId,
          },
        },
      );

      applyServerResume({ resume: data.resume });
      setShowImportModal(false);

      setNotice(
        data.alreadyImported
          ? "This roadmap item is already in the resume."
          : `${item.title} imported into ${importSection}.`,
      );
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setWorking(false);
    }
  }

  async function importResumeFile({ file, importMode }) {
    setWorking(true);
    setError("");
    setNotice("");
    setImportBanner(null);
    setImportWarningsExpanded(false);

    try {
      await flushDraftBeforeMutation();

      const token = await getToken();
      const formData = new FormData();

      formData.append("file", file);
      formData.append(
        "expectedRecordVersion",
        String(recordVersionRef.current),
      );
      formData.append("importMode", importMode);
      formData.append("aiProcessingConsent", "true");

      const data = await apiUpload(
        `/resumes/${isNewDraft ? "new" : encodeURIComponent(resumeId)}/import-file`,
        {
          token,
          formData,
        },
      );

      const nextDraft = {
        ...emptyContent(),
        ...(data.content || {}),
        certifications: data.content?.certifications || [],
        achievements: data.content?.achievements || [],
        customSections: data.content?.customSections || [],
      };

      latestDraftRef.current = nextDraft;
      if (isNewDraft) {
        dirtyRef.current = true;
        setSaveState("dirty");
      }
      setDraft(nextDraft);

      setResume((previous) => ({
        ...previous,
        draftContent: nextDraft,
        draftRevision: data.draftRevision,
        recordVersion: data.recordVersion,
      }));

      recordVersionRef.current = data.recordVersion;
      setRecordVersion(data.recordVersion);

      dirtyRef.current = false;
      setIsDirty(false);
      setAutoSavePaused(false);
      setSaveState("Saved");
      setSelectedVersion(null);

      setShowResumeImportDialog(false);

      const warnings = Array.isArray(data.warnings)
        ? data.warnings.filter(
            (warning) => typeof warning === "string",
          )
        : [];

      setImportBanner({
        message: `Resume imported using ${data.importMode} mode.`,
        warnings,
      });

      setImportWarningsExpanded(false);
      setNotice("");
    } catch (requestError) {
      setError(
        requestError.message || "The resume could not be imported.",
      );

      throw requestError;
    } finally {
      setWorking(false);
    }
  }

  async function acceptJdSuggestion(suggestion) {
    if (
      suggestion.source !== "verified_roadmap" ||
      !suggestion.sourceNodeIds?.length ||
      !["skills", "projects"].includes(suggestion.resumeSection)
    ) {
      throw new Error(
        "This suggestion does not have a verified roadmap source that can be imported automatically.",
      );
    }

    await flushDraftBeforeMutation();

    const token = await getToken();

    const data = await apiRequest(
      `/resumes/${resumeId}/roadmap-import`,
      {
        token,
        method: "POST",
        body: {
          expectedRecordVersion: recordVersionRef.current,
          section: suggestion.resumeSection,
          nodeId: suggestion.sourceNodeIds[0],
        },
      },
    );

    applyServerResume({ resume: data.resume });

    setNotice(
      data.alreadyImported
        ? "This verified roadmap item is already in the resume."
        : `${suggestion.keyword} was added from your verified roadmap.`,
    );
  }

  async function prepareAiRequest() {
    if (isNewDraft) {
      return recordVersionRef.current;
    }

    await flushDraftBeforeMutation();

    return recordVersionRef.current;
  }

  async function acceptOptimizedBullet({
    section,
    entryId,
    bulletIndex,
    text,
  }) {
    changeContent((previous) => {
      const targetList = Array.isArray(previous[section]) ? previous[section] : [];
      return {
        ...previous,
        [section]: targetList.map((entry) =>
          entry.entryId === entryId
            ? {
                ...entry,
                bullets: (entry.bullets || []).map((bullet, index) =>
                  index === bulletIndex ? text : bullet,
                ),
              }
            : entry,
        ),
      };
    });

    setNotice(
      "The accepted rewrite is now in your editable draft. Save a new version when ready.",
    );
  }

  async function acceptOptimizedSummary(text) {
    setSummary(text);

    setNotice(
      "The selected summary is now in your editable draft. Save a new version when ready.",
    );
  }

  async function generateCoverLetter(input) {
    setWorking(true);
    setError("");
    setNotice("");

    try {
      await flushDraftBeforeMutation();
      const token = await getToken();

      const generated = await apiRequest(
        `/resumes/${resumeId}/cover-letter`,
        {
          token,
          method: "POST",
          body: {
            ...input,
            expectedCurrentVersionNumber: resume?.currentVersionNumber ?? 0,
          },
        },
      );

      setNotice(
        "Cover letter generated from your current resume draft. Review it before export.",
      );

      return generated;
    } catch (requestError) {
      setError(
        requestError.message || "The cover letter could not be generated.",
      );

      throw requestError;
    } finally {
      setWorking(false);
    }
  }

  async function exportCoverLetterPdf(input) {
    setWorking(true);
    setError("");

    try {
      const token = await getToken();

      const file = await apiDownloadPost(
        `/resumes/${resumeId}/cover-letter/export.pdf`,
        {
          token,
          body: input,
        },
      );

      const objectUrl = URL.createObjectURL(file.blob);
      const anchor = document.createElement("a");

      anchor.href = objectUrl;
      anchor.download = file.filename;

      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();

      window.setTimeout(
        () => URL.revokeObjectURL(objectUrl),
        1000,
      );

      setNotice("Cover letter PDF exported.");
    } catch (requestError) {
      setError(
        requestError.message || "The cover letter PDF could not be exported.",
      );

      throw requestError;
    } finally {
      setWorking(false);
    }
  }

  async function loadRoles() {
    setRoleLoading(true);

    try {
      const token = await getToken();

      const data = await apiRequest(
        "/roles?page=1&limit=24",
        { token },
      );

      setRoles(data.items || []);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setRoleLoading(false);
    }
  }

  async function selectRole(roleId) {
    setSelectedRoleId(roleId);
    setSelectedRolePath(null);
    setError("");

    if (!roleId) return;

    setRoleLoading(true);

    try {
      const token = await getToken();

      const data = await apiRequest(
        `/roles/${encodeURIComponent(roleId)}/path`,
        { token },
      );

      setSelectedRolePath(data.path);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setRoleLoading(false);
    }
  }

  async function applyTargetRole() {
    if (!selectedRoleId || !selectedRolePath) return;

    setWorking(true);
    setError("");
    setNotice("");

    try {
      await flushDraftBeforeMutation();

      const token = await getToken();

      const data = await apiRequest(
        `/resumes/${resumeId}/target-role`,
        {
          token,
          method: "PUT",
          body: {
            expectedRecordVersion: recordVersionRef.current,
            roleId: selectedRoleId,
            rolePathVersionId: selectedRolePath.rolePathVersionId,
          },
        },
      );

      setResume(data.resume);

      recordVersionRef.current = data.resume.recordVersion;
      setRecordVersion(data.resume.recordVersion);

      setSelectedVersion(null);

      setNotice(
        `Target role changed to ${data.resume.targetRole.roleTitle}.`,
      );
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setWorking(false);
    }
  }

  useEffect(() => {
    if (activeTab === "Version history") {
      loadVersions().catch(
        (requestError) => setError(requestError.message),
      );
    }

    if (
      activeTab === "Tailor to a role"
      && !roles.length
      && !isArchived
    ) {
      loadRoles();
    }
  }, [activeTab, isArchived]);

  function renderContentSection() {
    if (activeSection === "personalInfo") {
      const info = draft.personalInfo || {};

      return (
        <EditorCard
          title="Personal information"
          subtitle="Add only the contact details you want employers to use."
          actions={
            <button
              type="button"
              className="tb-resume-text-button"
              onClick={openProfileRefresh}
            >
              ↻ Refresh from Profile
            </button>
          }
        >
          <div className="tb-resume-form-grid">
            <Field
              label="Full name"
              value={info.fullName}
              maxLength={100}
              onChange={(value) => setPersonalField("fullName", value)}
            />

            <Field
              label="Email"
              type="email"
              value={info.email}
              maxLength={254}
              onChange={(value) => setPersonalField("email", value)}
            />

            <Field
              label="Phone"
              value={info.phone}
              maxLength={40}
              onChange={(value) => setPersonalField("phone", value)}
            />

            <Field
              label="Location"
              value={info.location}
              maxLength={120}
              onChange={(value) => setPersonalField("location", value)}
            />

            <Field
              label="Website"
              value={info.website}
              onChange={(value) => setPersonalField("website", value)}
              placeholder="https://"
            />

            <Field
              label="LinkedIn"
              value={info.linkedinUrl}
              onChange={(value) => setPersonalField("linkedinUrl", value)}
              placeholder="https://linkedin.com/in/..."
            />

            <Field
              label="GitHub"
              value={info.githubUrl}
              onChange={(value) => setPersonalField("githubUrl", value)}
              placeholder="https://github.com/..."
            />

            <Field
              label="Portfolio"
              value={info.portfolioUrl}
              onChange={(value) => setPersonalField("portfolioUrl", value)}
              placeholder="https://"
            />
          </div>
        </EditorCard>
      );
    }

    if (activeSection === "summary") {
      return (
        <EditorCard
          title="Professional summary"
          subtitle="Describe your background and the work you can demonstrate."
        >
          <TextArea
            label="Summary"
            value={draft.summary}
            rows={6}
            onChange={setSummary}
            placeholder="Write a concise introduction using your real experience, skills and goals."
            help={`${draft.summary.length}/2000 characters`}
          />
        </EditorCard>
      );
    }

    if (activeSection === "experience") {
      return (
        <EditorCard
          title="Work experience"
          subtitle="Add your actual roles, dates and responsibilities."
          actions={
            <button
              type="button"
              className="tb-resume-add-button"
              onClick={() =>
                addEntry("experience", {
                  jobTitle: "",
                  company: "",
                  employmentType: "",
                  location: "",
                  startDate: "",
                  endDate: "",
                  isCurrent: false,
                  bullets: [],
                })
              }
            >
              + Add experience
            </button>
          }
        >
          {draft.experience.length ? (
            draft.experience.map((entry, index) => (
              <div className="tb-resume-entry-card" key={entry.entryId}>
                <div className="tb-resume-entry-heading">
                  <strong>Experience {index + 1}</strong>

                  <EntryControls
                    first={index === 0}
                    last={index === draft.experience.length - 1}
                    onUp={() =>
                      moveEntry("experience", entry.entryId, -1)
                    }
                    onDown={() =>
                      moveEntry("experience", entry.entryId, 1)
                    }
                    onRemove={() =>
                      removeEntry("experience", entry.entryId)
                    }
                  />
                </div>

                <div className="tb-resume-form-grid">
                  <Field
                    label="Job title"
                    value={entry.jobTitle}
                    onChange={(value) =>
                      updateEntry(
                        "experience",
                        entry.entryId,
                        "jobTitle",
                        value,
                      )
                    }
                  />

                  <Field
                    label="Company"
                    value={entry.company}
                    onChange={(value) =>
                      updateEntry(
                        "experience",
                        entry.entryId,
                        "company",
                        value,
                      )
                    }
                  />

                  <Field
                    label="Employment type"
                    value={entry.employmentType}
                    onChange={(value) =>
                      updateEntry(
                        "experience",
                        entry.entryId,
                        "employmentType",
                        value,
                      )
                    }
                  />

                  <Field
                    label="Location"
                    value={entry.location}
                    onChange={(value) =>
                      updateEntry(
                        "experience",
                        entry.entryId,
                        "location",
                        value,
                      )
                    }
                  />

                  <Field
                    label="Start date"
                    type="month"
                    value={entry.startDate}
                    onChange={(value) =>
                      updateEntry(
                        "experience",
                        entry.entryId,
                        "startDate",
                        value,
                      )
                    }
                  />

                  <Field
                    label="End date"
                    type="month"
                    value={entry.endDate}
                    onChange={(value) =>
                      updateEntry(
                        "experience",
                        entry.entryId,
                        "endDate",
                        value,
                      )
                    }
                  />
                </div>

                <label className="tb-resume-checkbox">
                  <input
                    type="checkbox"
                    checked={Boolean(entry.isCurrent)}
                    onChange={(event) =>
                      updateEntry(
                        "experience",
                        entry.entryId,
                        "isCurrent",
                        event.target.checked,
                      )
                    }
                  />{" "}
                  I currently work here
                </label>

                <TextArea
                  label="Responsibilities and achievements"
                  value={(entry.bullets || []).join("\n")}
                  onChange={(value) =>
                    updateEntry(
                      "experience",
                      entry.entryId,
                      "bullets",
                      value
                        .split("\n")
                        .map((line) => line.trim())
                        .filter(Boolean),
                    )
                  }
                  rows={4}
                  placeholder="One responsibility or achievement per line. Use only accurate details."
                />
              </div>
            ))
          ) : (
            <p className="tb-resume-empty-note">
              No experience added. You can leave this section empty,
              especially if you are a fresher.
            </p>
          )}
        </EditorCard>
      );
    }

    if (activeSection === "education") {
      return (
        <EditorCard
          title="Education"
          subtitle="Enter the qualification and institution details you can confirm."
          actions={
            <button
              type="button"
              className="tb-resume-add-button"
              onClick={() =>
                addEntry("education", {
                  institution: "",
                  qualification: "",
                  fieldOfStudy: "",
                  location: "",
                  startDate: "",
                  endDate: "",
                  grade: "",
                  details: "",
                  sourceKind: "manual",
                })
              }
            >
              + Add education
            </button>
          }
        >
          {draft.education.length ? (
            draft.education.map((entry, index) => (
              <div className="tb-resume-entry-card" key={entry.entryId}>
                <div className="tb-resume-entry-heading">
                  <strong>Education {index + 1}</strong>

                  <span className="tb-resume-entry-meta">
                    {entry.sourceKind === "career_profile"
                      ? "From profile"
                      : "Manual"}
                  </span>

                  <EntryControls
                    first={index === 0}
                    last={index === draft.education.length - 1}
                    onUp={() =>
                      moveEntry("education", entry.entryId, -1)
                    }
                    onDown={() =>
                      moveEntry("education", entry.entryId, 1)
                    }
                    onRemove={() =>
                      removeEntry("education", entry.entryId)
                    }
                  />
                </div>

                <div className="tb-resume-form-grid">
                  <Field
                    label="Qualification"
                    value={entry.qualification}
                    onChange={(value) =>
                      updateEntry(
                        "education",
                        entry.entryId,
                        "qualification",
                        value,
                      )
                    }
                  />

                  <Field
                    label="Institution"
                    value={entry.institution}
                    onChange={(value) =>
                      updateEntry(
                        "education",
                        entry.entryId,
                        "institution",
                        value,
                      )
                    }
                  />

                  <Field
                    label="Field of study"
                    value={entry.fieldOfStudy}
                    onChange={(value) =>
                      updateEntry(
                        "education",
                        entry.entryId,
                        "fieldOfStudy",
                        value,
                      )
                    }
                  />

                  <Field
                    label="Location"
                    value={entry.location}
                    onChange={(value) =>
                      updateEntry(
                        "education",
                        entry.entryId,
                        "location",
                        value,
                      )
                    }
                  />

                  <Field
                    label="Start date"
                    type="month"
                    value={entry.startDate}
                    onChange={(value) =>
                      updateEntry(
                        "education",
                        entry.entryId,
                        "startDate",
                        value,
                      )
                    }
                  />

                  <Field
                    label="End date"
                    type="month"
                    value={entry.endDate}
                    onChange={(value) =>
                      updateEntry(
                        "education",
                        entry.entryId,
                        "endDate",
                        value,
                      )
                    }
                  />

                  <Field
                    label="Grade"
                    value={entry.grade}
                    onChange={(value) =>
                      updateEntry(
                        "education",
                        entry.entryId,
                        "grade",
                        value,
                      )
                    }
                  />
                </div>

                <TextArea
                  label="Additional details"
                  value={entry.details}
                  onChange={(value) =>
                    updateEntry(
                      "education",
                      entry.entryId,
                      "details",
                      value,
                    )
                  }
                  rows={2}
                />
              </div>
            ))
          ) : (
            <p className="tb-resume-empty-note">
              No education added yet.
            </p>
          )}
        </EditorCard>
      );
    }

    if (activeSection === "skills") {
      return (
        <EditorCard
          title="Skills"
          subtitle="Add skills you can confidently discuss and demonstrate."
          actions={
            <div className="tb-resume-header-actions">
              <button
                type="button"
                className="tb-resume-text-button"
                onClick={() => openRoadmapImport("skills")}
              >
                Import roadmap skills
              </button>

              <button
                type="button"
                className="tb-resume-add-button"
                onClick={() =>
                  addEntry("skills", {
                    name: "",
                    category: "",
                    sourceKind: "manual",
                  })
                }
              >
                + Add skill
              </button>
            </div>
          }
        >
          {draft.skills.length ? (
            <div className="tb-resume-skill-list">
              {draft.skills.map((entry, index) => (
                <div className="tb-resume-skill-row" key={entry.entryId}>
                  <div className="tb-resume-skill-fields">
                    <Field
                      label="Skill"
                      value={entry.name}
                      onChange={(value) =>
                        updateEntry(
                          "skills",
                          entry.entryId,
                          "name",
                          value,
                        )
                      }
                    />

                    <Field
                      label="Category"
                      value={entry.category}
                      onChange={(value) =>
                        updateEntry(
                          "skills",
                          entry.entryId,
                          "category",
                          value,
                        )
                      }
                    />

                    <ResumeSourceBadge type={entry.provenance?.nodeType} />
                  </div>

                  <EntryControls
                    first={index === 0}
                    last={index === draft.skills.length - 1}
                    onUp={() =>
                      moveEntry("skills", entry.entryId, -1)
                    }
                    onDown={() =>
                      moveEntry("skills", entry.entryId, 1)
                    }
                    onRemove={() =>
                      removeEntry("skills", entry.entryId)
                    }
                  />
                </div>
              ))}
            </div>
          ) : (
            <p className="tb-resume-empty-note">
              No skills added. Add them manually or import eligible roadmap
              skills.
            </p>
          )}
        </EditorCard>
      );
    }

    if (activeSection === "projects") {
      return (
        <EditorCard
          title="Projects"
          subtitle="Describe projects you have actually worked on."
          actions={
            <div className="tb-resume-header-actions">
              <button
                type="button"
                className="tb-resume-text-button"
                onClick={() => openRoadmapImport("projects")}
              >
                Import roadmap projects
              </button>

              <button
                type="button"
                className="tb-resume-add-button"
                onClick={() =>
                  addEntry("projects", {
                    name: "",
                    description: "",
                    role: "",
                    technologies: [],
                    projectUrl: "",
                    startDate: "",
                    endDate: "",
                    bullets: [],
                    sourceKind: "manual",
                  })
                }
              >
                + Add project
              </button>
            </div>
          }
        >
          {draft.projects.length ? (
            draft.projects.map((entry, index) => (
              <div className="tb-resume-entry-card" key={entry.entryId}>
                <div className="tb-resume-entry-heading">
                  <div>
                    <strong>Project {index + 1}</strong>
                    <ResumeSourceBadge type={entry.provenance?.nodeType} />
                  </div>

                  <EntryControls
                    first={index === 0}
                    last={index === draft.projects.length - 1}
                    onUp={() =>
                      moveEntry("projects", entry.entryId, -1)
                    }
                    onDown={() =>
                      moveEntry("projects", entry.entryId, 1)
                    }
                    onRemove={() =>
                      removeEntry("projects", entry.entryId)
                    }
                  />
                </div>

                <div className="tb-resume-form-grid">
                  <Field
                    label="Project name"
                    value={entry.name}
                    onChange={(value) =>
                      updateEntry(
                        "projects",
                        entry.entryId,
                        "name",
                        value,
                      )
                    }
                  />

                  <Field
                    label="Your role"
                    value={entry.role}
                    onChange={(value) =>
                      updateEntry(
                        "projects",
                        entry.entryId,
                        "role",
                        value,
                      )
                    }
                  />

                  <Field
                    label="Project URL"
                    value={entry.projectUrl}
                    onChange={(value) =>
                      updateEntry(
                        "projects",
                        entry.entryId,
                        "projectUrl",
                        value,
                      )
                    }
                  />

                  <Field
                    label="Technologies (comma separated)"
                    value={(entry.technologies || []).join(", ")}
                    onChange={(value) =>
                      updateEntry(
                        "projects",
                        entry.entryId,
                        "technologies",
                        value
                          .split(",")
                          .map((item) => item.trim())
                          .filter(Boolean),
                      )
                    }
                  />

                  <Field
                    label="Start date"
                    type="month"
                    value={entry.startDate}
                    onChange={(value) =>
                      updateEntry(
                        "projects",
                        entry.entryId,
                        "startDate",
                        value,
                      )
                    }
                  />

                  <Field
                    label="End date"
                    type="month"
                    value={entry.endDate}
                    onChange={(value) =>
                      updateEntry(
                        "projects",
                        entry.entryId,
                        "endDate",
                        value,
                      )
                    }
                  />
                </div>

                <TextArea
                  label="Project description"
                  value={entry.description}
                  onChange={(value) =>
                    updateEntry(
                      "projects",
                      entry.entryId,
                      "description",
                      value,
                    )
                  }
                  rows={3}
                  placeholder="What does the project do?"
                />

                <TextArea
                  label="Your contributions / details"
                  value={(entry.bullets || []).join("\n")}
                  onChange={(value) =>
                    updateEntry(
                      "projects",
                      entry.entryId,
                      "bullets",
                      value
                        .split("\n")
                        .map((line) => line.trim())
                        .filter(Boolean),
                    )
                  }
                  rows={3}
                  placeholder="One detail per line. Avoid unsupported claims."
                />
              </div>
            ))
          ) : (
            <p className="tb-resume-empty-note">
              No projects added yet.
            </p>
          )}
        </EditorCard>
      );
    }

    if (activeSection === "certifications") {
      return (
        <EditorCard
          title="Certifications"
          subtitle="Add certificates, courses and training programs. The name/title and issueDate/date aliases are kept in sync."
          actions={
            <button
              type="button"
              className="tb-resume-add-button"
              onClick={() =>
                addEntry("certifications", makeCertificationEntry())
              }
            >
              + Add certification
            </button>
          }
        >
          {(draft.certifications || []).length ? (
            draft.certifications.map((entry, index) => (
              <div className="tb-resume-entry-card" key={entry.entryId}>
                <div className="tb-resume-entry-heading">
                  <strong>Certification {index + 1}</strong>

                  <EntryControls
                    first={index === 0}
                    last={index === draft.certifications.length - 1}
                    onUp={() =>
                      moveEntry("certifications", entry.entryId, -1)
                    }
                    onDown={() =>
                      moveEntry("certifications", entry.entryId, 1)
                    }
                    onRemove={() =>
                      removeEntry("certifications", entry.entryId)
                    }
                  />
                </div>

                <div className="tb-resume-form-grid">
                  <Field
                    label="Name / title"
                    value={entry.name || entry.title}
                    maxLength={160}
                    onChange={(value) =>
                      updateCertificationField(
                        entry.entryId,
                        "name",
                        value,
                      )
                    }
                    placeholder="Certification or course name"
                  />

                  <Field
                    label="Issuer / organization"
                    value={entry.issuer || entry.organization}
                    maxLength={120}
                    onChange={(value) =>
                      updateCertificationField(
                        entry.entryId,
                        "issuer",
                        value,
                      )
                    }
                    placeholder="Issuing organization"
                  />

                  <Field
                    label="Issue date"
                    value={entry.issueDate || entry.date}
                    maxLength={40}
                    onChange={(value) =>
                      updateCertificationField(
                        entry.entryId,
                        "issueDate",
                        value,
                      )
                    }
                    placeholder="YYYY or YYYY-MM"
                    help="A year-only value such as 2026 is supported."
                  />

                  <Field
                    label="Credential ID"
                    value={entry.credentialId}
                    maxLength={160}
                    onChange={(value) =>
                      updateCertificationField(
                        entry.entryId,
                        "credentialId",
                        value,
                      )
                    }
                    placeholder="Optional credential ID"
                  />

                  <Field
                    label="Credential URL"
                    value={entry.credentialUrl || entry.url}
                    maxLength={1000}
                    onChange={(value) =>
                      updateCertificationField(
                        entry.entryId,
                        "credentialUrl",
                        value,
                      )
                    }
                    placeholder="https://"
                  />
                </div>

                <TextArea
                  label="Description"
                  value={entry.description}
                  onChange={(value) =>
                    updateEntry(
                      "certifications",
                      entry.entryId,
                      "description",
                      value,
                    )
                  }
                  rows={2}
                  placeholder="Optional details about the certification or course."
                />
              </div>
            ))
          ) : (
            <p className="tb-resume-empty-note">
              No certifications or courses added yet.
            </p>
          )}
        </EditorCard>
      );
    }

    if (activeSection === "achievements") {
      return (
        <EditorCard
          title="Achievements"
          subtitle="Add awards, honors, recognitions, competition results and accomplishments. Keep certifications in the Certifications section."
          actions={
            <button
              type="button"
              className="tb-resume-add-button"
              onClick={() =>
                addEntry("achievements", makeAchievementEntry())
              }
            >
              + Add achievement
            </button>
          }
        >
          {draft.achievements.length ? (
            draft.achievements.map((entry, index) => (
              <div className="tb-resume-entry-card" key={entry.entryId}>
                <div className="tb-resume-entry-heading">
                  <strong>Achievement {index + 1}</strong>

                  <EntryControls
                    first={index === 0}
                    last={index === draft.achievements.length - 1}
                    onUp={() =>
                      moveEntry("achievements", entry.entryId, -1)
                    }
                    onDown={() =>
                      moveEntry("achievements", entry.entryId, 1)
                    }
                    onRemove={() =>
                      removeEntry("achievements", entry.entryId)
                    }
                  />
                </div>

                <div className="tb-resume-form-grid">
                  <Field
                    label="Title"
                    value={entry.title}
                    onChange={(value) =>
                      updateEntry(
                        "achievements",
                        entry.entryId,
                        "title",
                        value,
                      )
                    }
                  />

                  <Field
                    label="Issuer"
                    value={entry.issuer}
                    onChange={(value) =>
                      updateEntry(
                        "achievements",
                        entry.entryId,
                        "issuer",
                        value,
                      )
                    }
                  />

                  <Field
                    label="Date"
                    value={entry.date}
                    maxLength={40}
                    onChange={(value) =>
                      updateEntry(
                        "achievements",
                        entry.entryId,
                        "date",
                        value,
                      )
                    }
                    placeholder="YYYY or YYYY-MM"
                  />
                </div>

                <TextArea
                  label="Description"
                  value={entry.description}
                  onChange={(value) =>
                    updateEntry(
                      "achievements",
                      entry.entryId,
                      "description",
                      value,
                    )
                  }
                  rows={2}
                />
              </div>
            ))
          ) : (
            <p className="tb-resume-empty-note">
              No achievements added yet.
            </p>
          )}
        </EditorCard>
      );
    }

    return (
      <EditorCard
        title="Custom sections"
        subtitle="Create sections such as Open Source, Publications, Volunteering or Additional Information. Add only details you can substantiate."
        actions={
          <div className="tb-resume-custom-add">
            <input
              value={newCustomSectionTitle}
              onChange={(event) =>
                setNewCustomSectionTitle(event.target.value)
              }
              maxLength={60}
              placeholder="Section name"
              aria-label="New custom section name"
            />

            <button
              type="button"
              className="tb-resume-add-button"
              onClick={addCustomSection}
              disabled={!newCustomSectionTitle.trim()}
            >
              + Add custom section
            </button>
          </div>
        }
      >
        {(draft.customSections || []).length ? (
          draft.customSections.map((section, sectionIndex) => (
            <div
              className="tb-resume-entry-card"
              key={section.sectionId}
            >
              <div className="tb-resume-entry-heading">
                <strong>Custom section {sectionIndex + 1}</strong>

                <button
                  type="button"
                  className="tb-resume-text-button danger"
                  onClick={() =>
                    removeCustomSection(section.sectionId)
                  }
                >
                  Remove section
                </button>
              </div>

              <Field
                label="Section title"
                value={section.title}
                maxLength={60}
                onChange={(value) =>
                  updateCustomSection(
                    section.sectionId,
                    "title",
                    value,
                  )
                }
              />

              {(section.entries || []).map((entry, index) => (
                <div
                  className="tb-resume-custom-entry"
                  key={entry.entryId}
                >
                  <div className="tb-resume-entry-heading">
                    <strong>Entry {index + 1}</strong>

                    <button
                      type="button"
                      className="tb-resume-text-button danger"
                      onClick={() =>
                        removeCustomSectionEntry(
                          section.sectionId,
                          entry.entryId,
                        )
                      }
                    >
                      Remove entry
                    </button>
                  </div>

                  <div className="tb-resume-form-grid">
                    <Field
                      label="Title"
                      value={entry.title}
                      onChange={(value) =>
                        updateCustomSectionEntry(
                          section.sectionId,
                          entry.entryId,
                          "title",
                          value,
                        )
                      }
                    />

                    <Field
                      label="Subtitle / issuer"
                      value={entry.subtitle}
                      onChange={(value) =>
                        updateCustomSectionEntry(
                          section.sectionId,
                          entry.entryId,
                          "subtitle",
                          value,
                        )
                      }
                    />

                    <Field
                      label="Date"
                      value={entry.date}
                      onChange={(value) =>
                        updateCustomSectionEntry(
                          section.sectionId,
                          entry.entryId,
                          "date",
                          value,
                        )
                      }
                      placeholder="YYYY or YYYY-MM"
                    />

                    <Field
                      label="URL"
                      value={entry.url}
                      onChange={(value) =>
                        updateCustomSectionEntry(
                          section.sectionId,
                          entry.entryId,
                          "url",
                          value,
                        )
                      }
                    />
                  </div>

                  <TextArea
                    label="Description"
                    value={entry.description}
                    onChange={(value) =>
                      updateCustomSectionEntry(
                        section.sectionId,
                        entry.entryId,
                        "description",
                        value,
                      )
                    }
                    rows={2}
                  />

                  <TextArea
                    label="Details / bullets"
                    value={(entry.bullets || []).join("\n")}
                    onChange={(value) =>
                      updateCustomSectionEntry(
                        section.sectionId,
                        entry.entryId,
                        "bullets",
                        value
                          .split("\n")
                          .map((line) => line.trim())
                          .filter(Boolean),
                      )
                    }
                    rows={3}
                  />
                </div>
              ))}

              <button
                type="button"
                className="tb-resume-secondary-button"
                onClick={() =>
                  addCustomSectionEntry(section.sectionId)
                }
              >
                + Add entry
              </button>
            </div>
          ))
        ) : (
          <p className="tb-resume-empty-note">
            No custom sections yet. Create one for open-source contributions,
            publications, volunteering or another relevant category.
          </p>
        )}
      </EditorCard>
    );
  }

  if (loading) {
    return <PageLoader label="Loading your resume" />;
  }

  if (!resume) {
    return (
      <div className="tb-resume-page">
        <InlineError
          message={error || "Resume unavailable."}
          onRetry={() => load()}
        />

        <Link to="/resumes">Back to resumes</Link>
      </div>
    );
  }

  const isHistorical = Boolean(selectedVersion);

  const sectionCounts = {
    personalInfo: "",
    summary: draft.summary ? "✓" : "",
    experience: draft.experience.length,
    education: draft.education.length,
    skills: draft.skills.length,
    projects: draft.projects.length,
    certifications: (draft.certifications || []).length,
    achievements: draft.achievements.length,
    customSections: draft.customSections?.length || 0,
  };

  return (
    <div className="tb-resume-studio-page">
      <header className="tb-resume-studio-header">
        <div className="tb-resume-studio-title">
          <Link to="/resumes" className="tb-resume-back-link">
            ← All resumes
          </Link>

          <input
            type="text"
            className="tb-resume-title-input"
            value={titleDraft}
            onChange={(event) => {
              titleDraftRef.current = event.target.value;
              setTitleDraft(event.target.value);
            }}
            onBlur={commitResumeTitle}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.currentTarget.blur();
              } else if (event.key === "Escape") {
                setTitleDraft(resume.title || "");
                event.currentTarget.blur();
              }
            }}
            disabled={isArchived || savingTitle}
            aria-label="Resume title"
            title={titleDraft || resume.title}
            placeholder="Untitled resume"
          />

          <div className="tb-resume-header-status-group">
            <span
              className={`tb-resume-save-state ${
                saveState === "Saved"
                  ? "saved"
                  : saveState === "Conflict" || saveState === "Save failed"
                    ? "failed"
                    : "pending"
              }`}
            >
              <i />
              {savingTitle
                ? "Renaming…"
                : isSaving
                  ? "Saving…"
                  : saveState}
            </span>

            <span className="tb-resume-meta-pill">
              {resume.targetRole?.roleTitle || "Target role not set"} ·{" "}
              {isHistorical
                ? `v${selectedVersion.versionNumber} preview`
                : `v${resume.currentVersionNumber}`}
            </span>
          </div>
        </div>

        <div className="tb-resume-header-actions">
          <button
            type="button"
            className="tb-resume-secondary-button"
            onClick={printResume}
          >
            Print
          </button>

          <button
            type="button"
            className="tb-resume-secondary-button"
            onClick={exportPdf}
            disabled={working || isSaving}
          >
            Export PDF
          </button>

          <button
            type="button"
            className="tb-resume-secondary-button"
            onClick={() => saveDraftNow().catch(() => {})}
            disabled={working || isSaving || !isDirty}
          >
            {isSaving ? "Saving…" : "Save draft"}
          </button>

          <button
            type="button"
            className="tb-resume-primary-button"
            onClick={saveVersion}
            disabled={
              working
              || isSaving
              || isArchived
              || (isHistorical && isDirty)
            }
          >
            {working ? "Working…" : "Save version"}
          </button>
        </div>
      </header>

      {error ? (
        <div className="tb-resume-alert error" role="alert">
          {error}

          {autoSavePaused && isDirty ? (
            <button
              type="button"
              onClick={reloadServerDraft}
              disabled={working}
            >
              Reload server draft
            </button>
          ) : null}
        </div>
      ) : null}

      {notice ? (
        <div className="tb-resume-alert success" role="status">
          {notice}
        </div>
      ) : null}

      {importBanner ? (
        <ImportWarningBanner
          message={importBanner.message}
          warnings={importBanner.warnings}
          expanded={importWarningsExpanded}
          onToggle={() =>
            setImportWarningsExpanded((previous) => !previous)
          }
          onDismiss={() => {
            setImportBanner(null);
            setImportWarningsExpanded(false);
          }}
        />
      ) : null}

      {isHistorical ? (
        <div className="tb-resume-history-banner">
          <span>
            Read-only historical preview: version{" "}
            {selectedVersion.versionNumber}
          </span>

          <button
            type="button"
            onClick={() => setSelectedVersion(null)}
          >
            Return to current draft
          </button>

          {!isArchived ? (
            <button
              type="button"
              onClick={restoreVersion}
              disabled={working}
            >
              Restore as new version
            </button>
          ) : (
            <span>Archived resumes cannot be restored or edited.</span>
          )}
        </div>
      ) : null}

      <nav className="tb-resume-tabs" aria-label="Resume Studio sections">
        {TABS.map((tab) => {
          const isActive = activeTab === tab;
          return (
            <button
              type="button"
              key={tab}
              className={isActive ? "active" : ""}
              onClick={() => setActiveTab(tab)}
            >
              {isActive ? (
                <m.span
                  layoutId="resume-studio-tab-active"
                  transition={SPRING_SNAPPY}
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 -z-10 rounded-lg bg-[var(--bg-active-nav)] ring-1 ring-[var(--color-soft-green)]/70"
                />
              ) : null}
              <span className="relative z-10">{tab}</span>
            </button>
          );
        })}
      </nav>

      <div
        className={`tb-resume-studio-workspace ${
          activeTab === "Content"
            ? "is-content-tab"
            : "is-secondary-tab"
        }`}
      >
        <section
          className={`tb-resume-editor-column ${
            activeTab === "Content"
              ? "is-content-tab"
              : "is-secondary-tab"
          }`}
          aria-label="Resume editor"
        >
          {activeTab === "Content" ? (
            <>
              <nav
                className="tb-resume-section-nav"
                aria-label="Resume content sections"
              >
                {SECTION_ITEMS.map(([key, label]) => (
                  <button
                    type="button"
                    className={activeSection === key ? "active" : ""}
                    key={key}
                    onClick={() => setActiveSection(key)}
                  >
                    <span>{label}</span>
                    <small>{sectionCounts[key]}</small>
                  </button>
                ))}
              </nav>

              <div className="tb-resume-editor-content">
                {isArchived ? (
                  <div className="tb-resume-readonly-note">
                    This resume is archived and read-only. Duplicate it from
                    your resume list to continue editing.
                  </div>
                ) : isHistorical ? (
                  <div className="tb-resume-readonly-note">
                    Historical versions are read-only. Restore this version
                    to continue editing it.
                  </div>
                ) : (
                  renderContentSection()
                )}

                {!isHistorical && activeSection !== "personalInfo" ? (
                  <div className="tb-resume-section-footer">
                    <button
                      type="button"
                      className="tb-resume-text-button"
                      onClick={() =>
                        setActiveSection(
                          SECTION_ITEMS[
                            Math.max(
                              0,
                              SECTION_ITEMS.findIndex(
                                ([key]) => key === activeSection,
                              ) - 1,
                            )
                          ][0],
                        )
                      }
                    >
                      ← Previous section
                    </button>

                    <button
                      type="button"
                      className="tb-resume-primary-button"
                      onClick={() =>
                        setActiveSection(
                          SECTION_ITEMS[
                            Math.min(
                              SECTION_ITEMS.length - 1,
                              SECTION_ITEMS.findIndex(
                                ([key]) => key === activeSection,
                              ) + 1,
                            )
                          ][0],
                        )
                      }
                    >
                      Next section →
                    </button>
                  </div>
                ) : null}

                {!isHistorical ? (
                  <ResumeValidationPanel report={report} />
                ) : null}
              </div>
            </>
          ) : null}

          {activeTab === "Design & layout" ? (
            isArchived || isHistorical ? (
              <div className="tb-resume-readonly-note">
                This view is read-only. Return to the current active draft or
                duplicate an archived resume to change its design.
              </div>
            ) : (
              <div className="tb-resume-tab-panel">
                <ResumeDesignTab
                  templateId={templateId}
                  layout={layout}
                  onTemplateChange={changeTemplate}
                  onLayoutChange={changeLayout}
                  disabled={working || isSaving}
                />
              </div>
            )
          ) : null}

          {activeTab === "Resume Analysis" ? (
            isArchived || isHistorical ? (
              <div className="tb-resume-readonly-note">
                Resume Analysis runs on active editable drafts. Return to the
                current draft or duplicate this resume to run a deep audit.
              </div>
            ) : (
              <div className="tb-resume-tab-panel">
                <ResumeAnalysisPanel
                  resumeId={resumeId}
                  draft={draft}
                  layout={layout}
                  templateId={templateId}
                  targetRoleTitle={resume?.targetRole?.roleTitle || ""}
                  getToken={getToken}
                  onApplyBulletRewrite={acceptOptimizedBullet}
                  disabled={isArchived || isHistorical || working}
                />
              </div>
            )
          ) : null}

          {activeTab === "Tailor to a role" ? (
            isArchived || isHistorical ? (
              <div className="tb-resume-readonly-note">
                {isArchived
                  ? "This resume is archived and read-only. Duplicate it to change its target role."
                  : "Historical versions are read-only. Return to the current draft to change its target role."}
              </div>
            ) : (
              <div className="tb-resume-tab-panel">
                <div className="eyebrow">TARGET ROLE</div>

                <h2>Make this resume role-specific.</h2>

                <p>
                  Choose a currently published role and approved path. This
                  changes only this resume, not your CareerGoal or Profile.
                </p>

                <label className="tb-resume-field">
                  <span>Search role catalogue</span>
                  <input
                    value={roleSearch}
                    onChange={(event) => setRoleSearch(event.target.value)}
                    placeholder="Search published roles"
                  />
                </label>

                {roleLoading ? (
                  <p className="tb-resume-empty-note">
                    Loading published roles…
                  </p>
                ) : (
                  <div className="tb-resume-role-list">
                    {roles
                      .filter((role) =>
                        `${role.title} ${role.summary}`
                          .toLowerCase()
                          .includes(roleSearch.toLowerCase()),
                      )
                      .map((role) => (
                        <button
                          type="button"
                          key={role.roleId}
                          className={
                            selectedRoleId === role.roleId
                              ? "selected"
                              : ""
                          }
                          onClick={() => selectRole(role.roleId)}
                        >
                          <strong>{role.title}</strong>
                          <small>{role.summary}</small>
                        </button>
                      ))}
                  </div>
                )}

                {selectedRolePath ? (
                  <div className="tb-resume-role-path-preview">
                    <strong>
                      {
                        roles.find(
                          (role) => role.roleId === selectedRoleId,
                        )?.title
                      }
                    </strong>

                    <small>
                      Published path version {selectedRolePath.version}
                    </small>

                    <p>{selectedRolePath.entryProfile}</p>

                    <h3>Target outcomes</h3>

                    <ul>
                      {(selectedRolePath.targetOutcomes || []).map((item) => (
                        <li key={item}>{item}</li>
                      ))}
                    </ul>

                    <button
                      type="button"
                      className="tb-resume-primary-button"
                      onClick={applyTargetRole}
                      disabled={working}
                    >
                      Use this target role
                    </button>
                  </div>
                ) : null}
              </div>
            )
          ) : null}

          {activeTab === "Tailor to a role" ? (
            <div className="tb-resume-ai-panel-wrap">
              <ResumeJdMatcherPanel
                resumeId={resumeId}
                getToken={getToken}
                beforeAiAction={prepareAiRequest}
                onAcceptSuggestion={acceptJdSuggestion}
                defaultTargetRoleTitle={resume?.targetRole?.roleTitle || ""}
                disabled={isArchived || isHistorical || working}
              />
            </div>
          ) : null}

          {activeTab === "AI Copilot" ? (
            <div className="tb-resume-tab-panel tb-resume-copilot-panel">
              <div className="eyebrow">AI COPILOT</div>

              <h2>Import, optimize and prepare an application.</h2>

              <p>
                AI features use the current resume facts and verified roadmap
                evidence. Review every suggestion before applying it.
              </p>

              {isArchived || isHistorical ? (
                <div className="tb-resume-readonly-note">
                  AI actions are available only on the current, active resume
                  draft. Return to the current draft or duplicate this resume.
                </div>
              ) : (
                <>
                  <div className="tb-resume-copilot-actions">
                    <article>
                      <div>
                        <strong>Import an existing resume</strong>
                        <p>
                          Parse a PDF or DOCX into the editable draft. Merge
                          or replace; saved snapshots remain unchanged.
                        </p>
                      </div>

                      <button
                        type="button"
                        className="tb-resume-secondary-button"
                        onClick={() => setShowResumeImportDialog(true)}
                        disabled={working}
                      >
                        Import PDF / DOCX
                      </button>
                    </article>

                    <article>
                      <div>
                        <strong>Evidence-bounded content optimizer</strong>
                        <p>
                          Rewrite an existing bullet or generate two factual
                          professional summary options.
                        </p>
                      </div>

                      <span className="tb-resume-ai-pill">Below</span>
                    </article>

                    <article>
                      <div>
                        <strong>Company-specific cover letter</strong>
                        <p>
                          Generate from the current saved version, verified
                          Phase 3 project proofs and a pasted job description.
                        </p>
                      </div>

                      <button
                        type="button"
                        className="tb-resume-primary-button"
                        onClick={() => setShowCoverLetterDialog(true)}
                        disabled={working}
                      >
                        Create cover letter
                      </button>
                    </article>
                  </div>

                  <ResumeContentOptimizer
                    resumeId={resumeId}
                    draft={draft}
                    getToken={getToken}
                    beforeAiAction={prepareAiRequest}
                    onAcceptBullet={acceptOptimizedBullet}
                    onAcceptSummary={acceptOptimizedSummary}
                    disabled={working}
                  />
                </>
              )}
            </div>
          ) : null}

          {activeTab === "Version history" ? (
            <div className="tb-resume-tab-panel">
              <div className="eyebrow">VERSION HISTORY</div>

              <h2>Your saved snapshots.</h2>

              <p>
                Open any snapshot in the A4 preview. Restoring creates a new
                version and keeps every earlier version unchanged.
              </p>

              {versions.length ? (
                <div className="tb-resume-version-list">
                  {versions.map((version) => (
                    <button
                      type="button"
                      key={version.id}
                      className={
                        selectedVersion?.id === version.id
                          ? "selected"
                          : ""
                      }
                      onClick={() => openVersion(version.id)}
                    >
                      <span className="version-number">
                        v{version.versionNumber}
                      </span>

                      <span className="version-info">
                        <strong>
                          {version.changeType === "restore"
                            ? "Restored version"
                            : version.changeType === "initial"
                              ? "Initial version"
                              : version.changeType === "duplicate"
                                ? "Duplicated version"
                                : "Saved version"}
                        </strong>

                        <small>
                          {new Date(version.createdAt).toLocaleString()} ·{" "}
                          {version.targetRole?.roleTitle || "No role"}
                        </small>
                      </span>

                      <span className="version-template">
                        {TEMPLATE_LABELS[version.templateId] || "Classic ATS"}
                      </span>
                    </button>
                  ))}
                </div>
              ) : (
                <p className="tb-resume-empty-note">
                  No saved versions yet.
                </p>
              )}
            </div>
          ) : null}
        </section>

        <aside
          ref={previewColumnRef}
          className="tb-resume-preview-column"
          aria-label="Live resume preview"
        >
          <div className="tb-resume-preview-toolbar">
            <div>
              <strong>Live preview</strong>
              <small>
                {TEMPLATE_LABELS[previewTemplate] || "Classic ATS"} · A4
              </small>
            </div>

            <div className="tb-resume-zoom-controls">
              <button
                type="button"
                onClick={() => {
                  const nextPercent = clampManualZoomPercent(displayZoomPercent - 5);
                  setZoomMode("manual");
                  setManualZoom(nextPercent);
                }}
                aria-label="Zoom out"
              >
                −
              </button>

              <span>{displayZoomPercent}%</span>

              <button
                type="button"
                onClick={() => {
                  const nextPercent = clampManualZoomPercent(displayZoomPercent + 5);
                  setZoomMode("manual");
                  setManualZoom(nextPercent);
                }}
                aria-label="Zoom in"
              >
                +
              </button>

              <button
                type="button"
                className={`tb-resume-zoom-fit-btn${zoomMode === "fit" ? " is-active" : ""}`}
                onClick={() => setZoomMode("fit")}
                aria-pressed={zoomMode === "fit"}
                aria-label="Fit resume width to preview"
              >
                Fit
              </button>
            </div>
          </div>

          <ResumePaper
            content={previewContent}
            targetRole={previewRole}
            templateId={previewTemplate}
            layout={previewLayout}
            scale={activePreviewScale}
            stageRef={previewStageRef}
          />

          <div className="tb-resume-preview-footer">
            <span>
              Content is rendered from the selected draft or saved snapshot.
            </span>

            <span>
              {isDirty
                ? "Draft not yet saved"
                : `Saved v${resume.currentVersionNumber}`}
            </span>
          </div>
        </aside>
      </div>

      <ResumeImportDialog
        open={showResumeImportDialog}
        onClose={() => setShowResumeImportDialog(false)}
        onImport={importResumeFile}
        working={working}
      />

      <ResumeCoverLetterDialog
        open={showCoverLetterDialog}
        targetRoleTitle={resume.targetRole?.roleTitle || ""}
        onClose={() => setShowCoverLetterDialog(false)}
        onGenerate={generateCoverLetter}
        onExport={exportCoverLetterPdf}
        working={working}
      />

      {showProfileModal && profileOptions ? (
        <Modal
          title="Refresh from Profile"
          onClose={() => setShowProfileModal(false)}
        >
          <p className="tb-resume-modal-intro">
            Choose which current profile fields to copy into this resume.
            Existing saved snapshots are not changed.
          </p>

          {[
            ["fullName", "Preferred name", profileOptions.fullName],
            ["location", "Location", profileOptions.location],
            [
              "highestEducation",
              "Highest education",
              profileOptions.highestEducation,
            ],
            [
              "targetRole",
              "Active target role",
              profileOptions.targetRole?.roleTitle,
            ],
            [
              "skills",
              "Profile strengths",
              (profileOptions.skills || [])
                .map((item) => item.name)
                .join(", "),
            ],
          ].map(([key, label, value]) => (
            <label
              className="tb-resume-refresh-option"
              key={key}
            >
              <input
                type="checkbox"
                disabled={!value}
                checked={profileSelection.includes(key)}
                onChange={(event) =>
                  setProfileSelection((previous) =>
                    event.target.checked
                      ? [...previous, key]
                      : previous.filter((item) => item !== key),
                  )
                }
              />

              <span>
                <strong>{label}</strong>
                <small>{value || "No value available in your profile"}</small>
              </span>
            </label>
          ))}

          <div className="tb-resume-modal-actions">
            <button
              type="button"
              className="tb-resume-secondary-button"
              onClick={() => setShowProfileModal(false)}
            >
              Cancel
            </button>

            <button
              type="button"
              className="tb-resume-primary-button"
              onClick={applyProfileRefresh}
              disabled={working || !profileSelection.length}
            >
              Apply selected fields
            </button>
          </div>
        </Modal>
      ) : null}

      {showImportModal ? (
        <Modal
          title={`Import roadmap ${importSection}`}
          onClose={() => setShowImportModal(false)}
        >
          <p className="tb-resume-modal-intro">
            Only skill/project activities on your active accepted roadmap
            with progress state Completed or Verified are available.
            Importing copies their details and source references; it does
            not change roadmap progress.
          </p>

          {importLoading ? (
            <p className="tb-resume-empty-note">
              Loading eligible roadmap items…
            </p>
          ) : importItems.length ? (
            <div className="tb-resume-import-list">
              {importItems.map((item) => (
                <article key={item.nodeId}>
                  <div>
                    <strong>{item.title}</strong>

                    <small>
                      {item.state === "verified"
                        ? "Verified"
                        : "Completed"}{" "}
                      · {item.nodeId}
                    </small>

                    {item.description ? <p>{item.description}</p> : null}
                  </div>

                  <button
                    type="button"
                    className="tb-resume-primary-button"
                    onClick={() => importItem(item)}
                    disabled={working}
                  >
                    Import
                  </button>
                </article>
              ))}
            </div>
          ) : (
            <p className="tb-resume-empty-note">
              No eligible completed or verified {importSection} were found
              on your active roadmap.
            </p>
          )}
        </Modal>
      ) : null}

      {showExportWarning ? (
        <Modal
          title="Incomplete resume"
          onClose={() => setShowExportWarning(false)}
        >
          <p className="tb-resume-modal-intro">
            {missingExportFields.some((field) => field !== "Projects")
              ? "Your current draft is missing Name, Contact, Skills or Experience. Do you still want to export this incomplete draft?"
              : "Your current draft has no Projects listed. Do you still want to export this incomplete draft?"}
          </p>

          <p className="tb-resume-modal-intro">
            Missing: {missingExportFields.join(", ")}.
          </p>

          <div className="tb-resume-modal-actions">
            <button
              type="button"
              className="tb-resume-secondary-button"
              onClick={() => setShowExportWarning(false)}
            >
              Cancel
            </button>

            <button
              type="button"
              className="tb-resume-primary-button"
              onClick={confirmIncompleteExport}
              disabled={working}
            >
              Export anyway
            </button>
          </div>
        </Modal>
      ) : null}

      {confirmDialog ? (
        <Modal
          title={confirmDialog.title}
          onClose={() => {
            if (!working) setConfirmDialog(null);
          }}
        >
          <p className="tb-resume-modal-intro">{confirmDialog.message}</p>

          <div className="tb-resume-modal-actions">
            <button
              type="button"
              className="tb-resume-secondary-button"
              onClick={() => setConfirmDialog(null)}
              disabled={working}
            >
              Cancel
            </button>

            <button
              type="button"
              className="tb-resume-primary-button"
              onClick={confirmDialog.onConfirm}
              disabled={working}
            >
              {working ? "Working…" : confirmDialog.confirmLabel}
            </button>
          </div>
        </Modal>
      ) : null}
    </div>
  );
}