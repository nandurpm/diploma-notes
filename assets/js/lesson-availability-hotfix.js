/* Purpose: Lesson availability hotfix - Descriptive comment added for clarity */
(() => {
  "use strict";
  if (window.__polyCanonicalPdfResolver) return;
  window.__polyCanonicalPdfResolver = true;

  const REV2026_HELD = new Set(["3131", "3133", "3134"]);
  const cache = new Map();
  const checking = new WeakSet();
  const SITTTR_BASE = "https://sitttrkerala.ac.in/index.php";
  const VALIDATION_VERSION = "20261206-course-holds1";

  const root = () => {
    const depth = location.pathname.replace(/\/[^/]*$/, "").split("/").filter(Boolean).length;
    return depth ? "../".repeat(depth) : "";
  };
  const norm = value => String(value || "").trim().toUpperCase();
  // Cards use stable IDs (REV2021 / REV2026). Normalize older year-only
  // markup as well, so no REV2026 card can fall through to the 2021 branch.
  const revisionOf = card => {
    const value = String(card.dataset.revision || "REV2021").trim().toUpperCase();
    if (value === "2021" || value === "REV2021") return "REV2021";
    if (value === "2026" || value === "REV2026") return "REV2026";
    return value;
  };

  const PDF_BASE = "https://raw.githubusercontent.com/nandurpm/poly-pmna-pdf-files/main/";
  const manifests = new Map();
  // Resolve relative to the script, not the page: nested department pages and
  // project-path deployments must use the same published catalogue.
  const catalogueRoot = new URL("../../docs/pdf-archive/manifests/", document.currentScript.src);

  async function loadNotesCatalogue(year) {
    const sources = [
      new URL(`notes-${year}.json`, catalogueRoot).href,
      `${PDF_BASE}manifests/notes-${year}.json`,
    ];
    let lastError;
    for (const url of sources) {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 8000);
      try {
        const response = await fetch(url, { cache: "no-cache", signal: controller.signal });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const data = await response.json();
        if (String(data.revision) !== year || !Array.isArray(data.subjects)) {
          throw new Error("Invalid PDF catalogue.");
        }
        return new Map(data.subjects
          .filter(item => item && item.status === "published" && typeof item.pdfUrl === "string" && item.pdfUrl.startsWith(`${PDF_BASE}notes/${year}/`))
          .map(item => [norm(item.code), item.pdfUrl]));
      } catch (error) {
        lastError = error;
      } finally {
        clearTimeout(timeout);
      }
    }
    throw lastError;
  }

  async function notesUrlFor(code, revision) {
    const year = revision.replace(/^REV/, "");
    if (!["2021", "2026"].includes(year)) return "";
    if (!manifests.has(year)) {
      const pending = loadNotesCatalogue(year).catch(error => {
        manifests.delete(year); // A user retry must make a fresh request.
        throw error;
      });
      manifests.set(year, pending);
    }
    return (await manifests.get(year)).get(norm(code)) || "";
  }

  const lessonUrlFor = (code, revision, printMode = false) => {
    const href = revision === "REV2026"
      ? `${root()}revision-2026-content/lessons/lessons-${encodeURIComponent(code)}.html`
      : `${root()}lessons/lessons-${encodeURIComponent(code)}.html`;
    return `${href}${printMode ? "?autoPrintNotes=1" : ""}`;
  };

  const questionPaperUrlFor = (code, revision) => {
    const tag = String(revision || "").toUpperCase();
    if (tag === "REV2026" || tag === "2026") return "https://www.sitttrkerala.ac.in/index.php?r=site%2Fdiploma-modelqp&scheme=REV2026";
    return "https://www.sitttrkerala.ac.in/index.php?r=site%2Fdiploma-modelqp&scheme=REV2021";
  };

  const modelPaperUnavailableMessage = (revision, code) =>
    `Model Question Paper not available for Revision ${String(revision || "").replace(/^REV/, "")} for course ${code}.`;

  function bindReliableOfficialNavigation(link) {
    if (!link) return;
    link.dataset.officialNavigationBound = "native-anchor";
  }

  function configureOfficialLink(link, href, text, title) {
    if (!link) return null;
    link.href = href;
    link.textContent = text;
    link.title = title;
    link.removeAttribute("download");
    link.removeAttribute("target");
    link.setAttribute("rel", "external");
    bindReliableOfficialNavigation(link);
    return link;
  }

  function normalizeQuestionPaperLink(card, row, code, revision) {
    const link = row.querySelector(".action.qp");
    if (!link || !code || link.dataset.modelPaperUnavailable === 'true' || link.getAttribute('aria-disabled') === 'true') return link;
    // Preserve course-specific PDFs and verified links from the page renderer.
    const href = link.getAttribute('href');
    if (!href) return link;
    const route = new URL(href, location.href).searchParams.get('r');
    if (route !== 'site/diploma-modelqp') return link;
    link.dataset.courseCode = code;
    link.dataset.modelPaperCourse = code;
    link.dataset.modelPaperRevision = revision;
    const revisionLabel = String(revision || "").replace(/^REV/, "");
    link.removeAttribute("aria-disabled");
    delete link.dataset.modelPaperUnavailable;
    return configureOfficialLink(
      link,
      questionPaperUrlFor(code, revision),
      `Browse all Revision ${revisionLabel} papers`,
      `Browse the official Revision ${revisionLabel} paper index; a paper for this course is not guaranteed.`
    );
  }

  async function headOk(url, rejectHtml = false) {
    const absolute = new URL(url, location.href).href;
    const key = `${rejectHtml ? "file" : "page"}:${absolute}`;
    if (cache.has(key)) return cache.get(key);
    const promise = fetch(absolute, { method: "HEAD", cache: "no-store" })
      .then(response => {
        const type = response.headers.get("content-type") || "";
        return response.ok && (!rejectHtml || !/html/i.test(type));
      })
      .catch(() => false);
    cache.set(key, promise);
    const result = await promise;
    cache.set(key, result);
    return result;
  }

  const lessonExists = url => headOk(url, false);
  const pdfExists = url => headOk(url, true);
  const declaredAvailability = (card, field) => {
    const value = String(card?.dataset?.[field] || "").trim().toLowerCase();
    if (value === "true") return true;
    if (value === "false") return false;
    return null;
  };

  function keepSingle(row, selector) {
    const items = [...row.querySelectorAll(selector)];
    items.slice(1).forEach(item => item.remove());
    return items[0] || null;
  }

  function ensureUnavailable(row, qp) {
    row.querySelectorAll(".action.lessons,.action.download").forEach(item => item.remove());

    let lessons = keepSingle(row, ".lessons-status");
    if (!lessons) {
      lessons = document.createElement("span");
      row.insertBefore(lessons, qp || null);
    }
    lessons.className = "availability-label lessons-status";
    lessons.setAttribute("aria-disabled", "true");
    if (lessons.textContent !== "Lessons unavailable") lessons.textContent = "Lessons unavailable";

    let notes = keepSingle(row, ".notes-status");
    if (!notes) {
      notes = document.createElement("span");
      row.insertBefore(notes, qp || null);
    }
    notes.className = "availability-label notes-status";
    notes.setAttribute("aria-disabled", "true");
    if (notes.textContent !== "Notes unavailable") notes.textContent = "Notes unavailable";
  }

  function ensureAvailable(row, qp, lessonHref, notesHref, printHref, notesAvailable) {
    row.querySelectorAll(".lessons-status,.notes-status").forEach(item => item.remove());

    let lessons = keepSingle(row, ".action.lessons");
    if (!lessons) {
      lessons = document.createElement("a");
      const syllabus = row.querySelector(".action.syllabus");
      row.insertBefore(lessons, syllabus?.nextSibling || row.firstChild);
    }
    lessons.className = "action lessons";
    if (lessons.getAttribute("href") !== lessonHref) lessons.setAttribute("href", lessonHref);
    if (lessons.textContent !== "View Lessons") lessons.textContent = "View Lessons";
    lessons.removeAttribute("aria-disabled");

    let download = keepSingle(row, ".action.download");
    if (!download) {
      download = document.createElement("a");
      row.insertBefore(download, qp || null);
    }
    download.className = "action download";
    const downloadHref = notesAvailable ? notesHref : printHref;
    if (download.getAttribute("href") !== downloadHref) download.setAttribute("href", downloadHref);
    download.textContent = notesAvailable ? "Download PDF" : "Print / Save as PDF";
    download.removeAttribute("aria-disabled");

    if (notesAvailable) {
      download.removeAttribute("download");
      download.target = "_blank";
      download.rel = "noopener noreferrer";
    } else {
      download.removeAttribute("download");
      download.target = "_blank";
      download.rel = "noopener noreferrer";
    }
  }

  async function validateCard(card) {
    const row = card.querySelector(".action-row");
    const code = norm(card.dataset.subjectCode || card.querySelector(".subject-top strong")?.textContent);
    const revision = revisionOf(card);
    const validationKey = `${VALIDATION_VERSION}:${revision}:${code}`;
    if (!row || !code || checking.has(card) || card.dataset.availabilityValidated === validationKey) return;
    checking.add(card);
    let failed = false;
    row.querySelector(".pdf-load-retry")?.remove();

    try {
      const qp = normalizeQuestionPaperLink(card, row, code, revision);
      if (revision === "REV2026" && REV2026_HELD.has(code)) {
        configureOfficialLink(row.querySelector(".action.syllabus"),
          SITTTR_BASE + "?r=site%2Fdiploma-syllabus&scheme=REV2026",
          "Syllabus index", "A verified course-specific syllabus is not currently available");
        card.dataset.lessonAvailable = card.dataset.notesAvailable = "false";
        card.dataset.lessonHref = card.dataset.notesHref = "";
        ensureUnavailable(row, qp);
        row.querySelector(".lessons-status").textContent = "Lesson under review";
        row.querySelector(".notes-status").textContent = "Notes under review";
        return;
      }
      const lessonHref = lessonUrlFor(code, revision);
      const notesHref = await notesUrlFor(code, revision);
      const printHref = lessonUrlFor(code, revision, true);
      const declaredLesson = declaredAvailability(card, "lessonAvailable");
      const lessonAvailable = declaredLesson === null
        ? await lessonExists(lessonHref)
        : declaredLesson;
      if (!card.isConnected) return;

      if (!lessonAvailable) {
        card.dataset.lessonAvailable = "false";
        card.dataset.notesAvailable = String(Boolean(notesHref));
        ensureUnavailable(row, qp);
        if (notesHref) {
          const download = document.createElement("a");
          download.className = "action download";
          download.href = notesHref;
          download.textContent = "Download PDF";
          download.target = "_blank";
          download.rel = "noopener noreferrer";
          row.querySelector(".notes-status")?.replaceWith(download);
          card.dataset.notesHref = notesHref;
        }
        return;
      }

      card.dataset.lessonAvailable = "true";
      card.dataset.lessonHref = lessonHref;
      card.dataset.notesHref = notesHref;

      // Published manifest entries supersede stale generated card flags.
      const notesAvailable = Boolean(notesHref);
      if (!card.isConnected) return;
      ensureAvailable(row, qp, lessonHref, notesHref, printHref, notesAvailable);
      card.dataset.notesAvailable = String(notesAvailable);
    } catch (error) {
      failed = true;
      if (!card.isConnected) return;
      // A network failure is not evidence that notes are unpublished.
      const retry = document.createElement('button');
      retry.type = 'button';
      retry.className = 'btn pdf-load-retry';
      retry.textContent = 'PDF availability could not be checked. Retry';
      retry.addEventListener('click', () => validateCard(card), { once: true });
      row.append(retry);
    } finally {
      if (!failed && card.isConnected) card.dataset.availabilityValidated = validationKey;
      checking.delete(card);
    }
  }

  let timer = 0;
  function run() {
    clearTimeout(timer);
    timer = setTimeout(() => {
      const grid = document.getElementById("subjectGrid");
      if (grid?.dataset.mode === "papers") return;
      document.querySelectorAll(".subject-card").forEach(validateCard);
    }, 120);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", run, { once: true });
  else run();

  new MutationObserver(mutations => {
    const hasRelevantChange = mutations.some(mutation =>
      [...mutation.addedNodes].some(node =>
        node.nodeType === 1 && (
          node.matches?.(".subject-card,#rev2026-model-qp-access") ||
          node.querySelector?.(".subject-card,#rev2026-model-qp-access")
        )
      )
    );
    if (hasRelevantChange) run();
  }).observe(document.body, { childList: true, subtree: true });
})();

