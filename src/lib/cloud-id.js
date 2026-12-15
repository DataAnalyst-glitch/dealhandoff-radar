// ============================================================
// Finds the Jira site's cloudId for a Rovo action call.
//
// Teamwork Graph needs the cloudId to build an issue ARI
// (ari:cloud:jira:<cloudId>:issue/<issueId>). Rovo action calls do NOT
// reliably include `context.cloudId`, so we try, in order:
//   1. context.cloudId
//   2. context.installContext, an ARI such as ari:cloud:jira::site/<cloudId>
//      (also accepted at context.app.installContext)
//   3. Jira's own tenant info endpoint (/_edge/tenant_info) via requestJira
// The first one that yields a plausible id wins. Nothing is logged: ids are
// returned to the caller only, and failure reasons never contain ids.
// ============================================================

// cloudIds are UUIDs.
const CLOUD_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isCloudId(value) {
  return typeof value === 'string' && CLOUD_ID_PATTERN.test(value);
}

// Extracts the cloudId from an installContext ARI, e.g. ari:cloud:jira::site/<cloudId>.
// Returns null when the text is not such an ARI.
export function parseInstallContext(installContext) {
  if (typeof installContext !== 'string') return null;
  const match = installContext.match(/^ari:cloud:[a-z-]+::site\/([^/\s]+)$/i);
  return match && isCloudId(match[1]) ? match[1] : null;
}

// Resolves the cloudId. Returns { cloudId, source } on success, or
// { cloudId: null, reason } where `reason` explains each step that failed.
export async function resolveCloudId(context, requestJira) {
  const failures = [];

  if (isCloudId(context?.cloudId)) return { cloudId: context.cloudId, source: 'context.cloudId' };
  failures.push('context.cloudId is not set');

  const installContext = context?.installContext ?? context?.app?.installContext;
  const fromInstall = parseInstallContext(installContext);
  if (fromInstall) return { cloudId: fromInstall, source: 'context.installContext' };
  failures.push(installContext ? 'context.installContext is not a site ARI' : 'context.installContext is not set');

  if (typeof requestJira === 'function') {
    try {
      const response = await requestJira('/_edge/tenant_info', { headers: { Accept: 'application/json' } });
      if (response.ok) {
        const body = await response.json();
        if (isCloudId(body?.cloudId)) return { cloudId: body.cloudId, source: 'tenant_info' };
        failures.push('tenant info did not contain a cloudId');
      } else {
        failures.push(`tenant info lookup failed (HTTP ${response.status})`);
      }
    } catch (error) {
      failures.push(`tenant info lookup failed (${String(error.message).slice(0, 100)})`);
    }
  } else {
    failures.push('no Jira client for tenant info lookup');
  }

  return { cloudId: null, reason: `Could not determine the Jira site id: ${failures.join('; ')}.` };
}
