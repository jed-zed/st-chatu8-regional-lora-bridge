const REGIONAL_MODES = new Set(['auto', 'off', 'force']);

function migrateProfile(profile) {
  const source = profile && typeof profile === 'object' ? profile : {};
  const contextOverride =
    source.contextOverride && typeof source.contextOverride === 'object'
      ? source.contextOverride
      : {};

  return {
    ...source,
    regionalMode: REGIONAL_MODES.has(source.regionalMode) ? source.regionalMode : 'auto',
    contextOverride: {
      ...contextOverride,
      enabled: contextOverride.enabled === true,
      entries: Array.isArray(contextOverride.entries) ? contextOverride.entries : [],
    },
    regionalWorker: source.regionalWorker ?? null,
    workflowContract: source.workflowContract ?? null,
  };
}

export function migrateBridgeSettings(settings) {
  const source =
    settings && typeof settings === 'object' ? structuredClone(settings) : {};
  const currentProfile =
    typeof source.currentProfile === 'string' && source.currentProfile.trim()
      ? source.currentProfile
      : 'default';
  const sourceProfiles =
    source.profiles && typeof source.profiles === 'object' ? source.profiles : {};
  const profileNames = new Set([...Object.keys(sourceProfiles), currentProfile]);
  const profiles = {};

  for (const profileName of profileNames) {
    profiles[profileName] = migrateProfile(sourceProfiles[profileName]);
  }

  return {
    ...source,
    schemaVersion: 1,
    currentProfile,
    profiles,
  };
}

export function resolveContextTemplate(builtInTemplate, contextOverride) {
  const builtIn = structuredClone(builtInTemplate);
  if (contextOverride?.enabled !== true) {
    return builtIn;
  }

  const overrideEntries = Array.isArray(contextOverride.entries)
    ? contextOverride.entries
    : [];
  const overrideById = new Map(
    overrideEntries
      .filter((entry) => entry && typeof entry.id === 'string')
      .map((entry) => [entry.id, entry]),
  );
  const disabledEntryIds = new Set(
    Array.isArray(contextOverride.disabledEntryIds)
      ? contextOverride.disabledEntryIds
      : [],
  );
  const builtInIds = new Set();
  const entries = builtIn.entries.map((entry) => {
    builtInIds.add(entry.id);
    const merged = {
      ...entry,
      ...(overrideById.get(entry.id) ?? {}),
    };
    if (disabledEntryIds.has(entry.id)) merged.enabled = false;
    return merged;
  });

  for (const entry of overrideEntries) {
    if (!builtInIds.has(entry.id)) entries.push(structuredClone(entry));
  }

  return {
    ...builtIn,
    entries,
  };
}
