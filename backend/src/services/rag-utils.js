export const PACKAGE_IDS = Object.freeze(['package-1', 'package-2']);

export function isValidPackageId(packageId) {
  return packageId === 'all' || PACKAGE_IDS.includes(packageId);
}

export function validateEngineerPackages(packages) {
  return (
    Array.isArray(packages) &&
    packages.length > 0 &&
    packages.every((packageId) => PACKAGE_IDS.includes(packageId)) &&
    new Set(packages).size === packages.length
  );
}

export function isVisibleDocument(user, document) {
  return (
    user.role === 'admin' ||
    user.role === 'head_office' ||
    (isValidPackageId(document.package_id) &&
      (document.package_id === 'all' ||
        (user.packages || []).includes(document.package_id)))
  );
}

/** Do not put answers from now-inaccessible sources back into a chat prompt. */
export function filterConversationHistory(messages, visibleDocumentIds) {
  const visible = new Set(visibleDocumentIds);
  return messages.filter((message) => {
    if (message.role !== 'assistant') return true;

    let citations;
    try {
      citations = JSON.parse(message.citations || '[]');
    } catch {
      return false;
    }

    return (
      Array.isArray(citations) &&
      citations.length > 0 &&
      citations.every((citation) => visible.has(citation.documentId))
    );
  });
}

/** Keep each complete PDF page as one retrieval chunk, including table rows. */
export function makePageChunks(pages) {
  return pages
    .map((text, index) => ({
      page: index + 1,
      text: String(text || '').trim(),
    }))
    .filter((chunk) => chunk.text.length > 0);
}

export function latestApplicableCircular(
  circulars,
  sourceTitle,
  clause,
  asOf = null,
) {
  return (
    circulars
      .filter(
        (circular) =>
          circular.amends_document === sourceTitle &&
          (!circular.amends_clause ||
            !clause ||
            circular.amends_clause === clause) &&
          (!asOf ||
            !circular.effective_date ||
            circular.effective_date <= asOf),
      )
      .sort((a, b) =>
        (b.effective_date || '').localeCompare(a.effective_date || ''),
      )[0] || null
  );
}
