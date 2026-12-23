import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { runDeploymentContractConformance } from '@agent-tool-platform/testkit/deployment';

const { version } = createRequire(import.meta.url)('@agent-tool-platform/testkit/package.json');
const declaration = JSON.parse(
  await readFile(new URL('../capability-profiles.json', import.meta.url), 'utf8'),
);
const result = runDeploymentContractConformance({ declaration });

process.stdout.write(
  `Deployment contract conformance passed with @agent-tool-platform/testkit@${version} ` +
    `(${result.checks.length} checks).\n`,
);
