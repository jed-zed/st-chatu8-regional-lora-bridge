const SHA256_PATTERN = /^sha256:[a-f0-9]{64}$/;
const VERSION_PATTERN = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;

async function sha256Text(text) {
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(String(text)),
  );
  const hex = [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
  return `sha256:${hex}`;
}

function validateContractShape(
  contract,
  expectedContractVersion,
  requiredCapabilities,
) {
  const issues = [];
  if (!VERSION_PATTERN.test(expectedContractVersion ?? '')) {
    issues.push({ code: 'INVALID_EXPECTED_CONTRACT_VERSION' });
  }
  if (!VERSION_PATTERN.test(contract?.contractVersion ?? '')) {
    issues.push({ code: 'INVALID_CONTRACT_VERSION' });
  }
  if (!SHA256_PATTERN.test(contract?.workflowSha256 ?? '')) {
    issues.push({ code: 'INVALID_WORKFLOW_HASH' });
  }

  const minRoles = contract?.capabilities?.minRoles;
  const maxRoles = contract?.capabilities?.maxRoles;
  if (
    !Number.isInteger(minRoles) ||
    !Number.isInteger(maxRoles) ||
    minRoles < 1 ||
    maxRoles > 4 ||
    minRoles > maxRoles
  ) {
    issues.push({ code: 'INVALID_ROLE_CAPABILITY_RANGE' });
  }

  const bindingCount =
    contract?.bindings && typeof contract.bindings === 'object'
      ? Object.keys(contract.bindings).length
      : 0;
  if (bindingCount === 0) {
    issues.push({ code: 'EMPTY_WORKFLOW_BINDINGS' });
  } else {
    const scenePrompt = contract.bindings.scenePrompt;
    if (
      scenePrompt?.kind !== 'placeholder' ||
      typeof scenePrompt.key !== 'string' ||
      !scenePrompt.key.trim()
    ) {
      issues.push({ code: 'INVALID_SCENE_PROMPT_BINDING' });
    }
    const roleSlots = contract.bindings.roleSlots;
    if (
      roleSlots?.kind !== 'indexed' ||
      typeof roleSlots.keyPattern !== 'string' ||
      !roleSlots.keyPattern.includes('{N}')
    ) {
      issues.push({ code: 'INVALID_ROLE_SLOTS_BINDING' });
    }
  }

  if (
    !Array.isArray(requiredCapabilities) ||
    requiredCapabilities.some(
      (capability) =>
        typeof capability !== 'string' || capability.trim().length === 0,
    ) ||
    new Set(requiredCapabilities).size !== requiredCapabilities.length
  ) {
    issues.push({ code: 'INVALID_REQUIRED_CAPABILITIES' });
  }
  return issues;
}

export async function verifyWorkflowContract({
  contract,
  workflowText,
  expectedContractVersion,
  requiredCapabilities = [],
}) {
  const structuralIssues = validateContractShape(
    contract,
    expectedContractVersion,
    requiredCapabilities,
  );
  if (structuralIssues.length > 0) {
    return {
      ok: false,
      issues: structuralIssues,
      actualWorkflowSha256: null,
    };
  }

  const issues = [];
  if (contract.contractVersion !== expectedContractVersion) {
    issues.push({
      code: 'CONTRACT_VERSION_MISMATCH',
      expected: expectedContractVersion,
      actual: contract.contractVersion,
    });
  }

  const actualWorkflowSha256 = await sha256Text(workflowText);
  if (actualWorkflowSha256 !== contract.workflowSha256) {
    issues.push({
      code: 'WORKFLOW_HASH_MISMATCH',
      expected: contract.workflowSha256,
      actual: actualWorkflowSha256,
    });
  }

  for (const capability of requiredCapabilities) {
    if (contract.capabilities[capability] !== true) {
      issues.push({
        code: 'MISSING_WORKFLOW_CAPABILITY',
        capability,
      });
    }
  }

  return {
    ok: issues.length === 0,
    issues,
    actualWorkflowSha256,
  };
}
