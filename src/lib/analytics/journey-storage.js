import { storedEventNames } from "@/lib/analytics/journey-schema";

// Keep the browser payload compatible with open tabs across deployments.
export function sessionForStorage({ id, start, source, device, events }) {
  return {
    schemaVersion: 2,
    sessionId: id,
    sessionStartedAtUtc: new Date(start).toISOString(),
    landingPath: events[0].page,
    acquisitionChannel: source,
    viewportCategory: device,
    events: events.map(({ name, page, ms, detail }) => {
      const event = {
        name: storedEventNames[name],
        pagePath: page,
        elapsedMs: ms,
      };
      if (detail) {
        if (name === "imported") event.detectedImportSource = detail;
        else if (name === "import_source") event.importGuideSource = detail;
        else event.ctaPlacement = detail;
      }
      return event;
    }),
  };
}

const browserCodes = new Map(
  Object.entries(storedEventNames).map(([code, name]) => [name, code]),
);
export function sessionForReport(record) {
  if (record.schemaVersion == null) return record;
  if (record.schemaVersion !== 2)
    throw Error("Unsupported journey schema version");
  return {
    id: record.sessionId,
    start: Date.parse(record.sessionStartedAtUtc),
    source: record.acquisitionChannel,
    device: record.viewportCategory,
    events: record.events.map((e) => ({
      name: browserCodes.get(e.name) ?? e.name,
      page: e.pagePath,
      ms: e.elapsedMs,
      detail:
        e.detectedImportSource ?? e.importGuideSource ?? e.ctaPlacement ?? "",
    })),
  };
}
export function receiptForReport(record) {
  if (record?.schemaVersion == null) return record;
  if (record.schemaVersion !== 2)
    throw Error("Unsupported OAuth receipt version");
  return {
    newAccount: record.isFirstRecordedSignIn,
    drive: record.requiredDriveScopeGranted,
    internal: record.isInternalAccount,
  };
}

// During rollout a single UTC cohort may contain both generations of fields.
export function dailyForReport(fields) {
  const counts = {};
  for (let i = 0; i < fields.length; i += 2) {
    const name = storedEventNames[fields[i]] ?? fields[i];
    counts[name] = (counts[name] ?? 0) + Number(fields[i + 1]);
  }
  return counts;
}
