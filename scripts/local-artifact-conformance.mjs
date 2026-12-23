import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { isAbsolute, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  materializeNpmLocalArtifact,
  NpmArtifactMaterializationError,
  verifyNpmLocalArtifact,
} from '@agent-tool-platform/runtime';
import { runNpmLocalArtifactConformance } from '@agent-tool-platform/testkit/local-artifact';

const repositoryRoot = fileURLToPath(new URL('../', import.meta.url));
const npmCli = process.env['npm_execpath'];
const installScripts = [
  'preinstall',
  'install',
  'postinstall',
  'preprepare',
  'prepare',
  'postprepare',
];

const assert = (condition, message) => {
  if (!condition) throw new Error(message);
};

const runNpm = (args, cwd = repositoryRoot) => {
  assert(npmCli, 'artifact:conformance must be invoked through npm');
  const result = spawnSync(process.execPath, [npmCli, ...args], {
    cwd,
    env: { ...process.env, npm_config_update_notifier: 'false' },
    encoding: 'utf8',
    windowsHide: true,
  });
  if (result.error) throw result.error;
  if (result.status !== 0)
    throw new Error(`npm ${args.join(' ')} failed:\n${result.stdout}${result.stderr}`);
  return result.stdout;
};

const rejectsWith = async (code, operation) => {
  try {
    await operation();
  } catch (error) {
    assert(
      error instanceof NpmArtifactMaterializationError && error.code === code,
      `Expected ${code}, received ${String(error)}`,
    );
    return;
  }
  throw new Error(`Expected ${code}, but the operation succeeded`);
};

const main = async () => {
  const manifest = JSON.parse(await readFile(join(repositoryRoot, 'package.json'), 'utf8'));
  const bins = Object.entries(manifest.bin ?? {});
  assert(bins.length === 1, 'Expected one public executable');
  const [binName, binTarget] = bins[0];
  assert(
    installScripts.every((name) => manifest.scripts?.[name] === undefined),
    'Install scripts are forbidden',
  );

  const temporaryRoot = await realpath(await mkdtemp(join(tmpdir(), 'git-optimizer-artifact-')));
  try {
    const outside = relative(repositoryRoot, temporaryRoot);
    assert(
      outside.startsWith('..') || isAbsolute(outside),
      'Consumer must be outside the checkout',
    );
    runNpm(['run', 'build']);
    const packDirectory = join(temporaryRoot, 'pack');
    await mkdir(packDirectory);
    const pack = (cwd) => {
      const packed = JSON.parse(
        runNpm(['pack', '--ignore-scripts', '--json', '--pack-destination', packDirectory], cwd),
      );
      assert(Array.isArray(packed) && packed.length === 1, 'Expected one packed archive');
      return { ...packed[0], path: join(packDirectory, packed[0].filename) };
    };
    const candidate = pack(repositoryRoot);
    assert(candidate.name === manifest.name, 'Packed package identity changed');
    assert(
      candidate.files.some((file) => file.path === binTarget),
      'Packed bin is missing',
    );
    assert(
      !candidate.files.some((file) => file.path === 'binding.gyp'),
      'Native install is forbidden',
    );
    const integrity = `sha512-${createHash('sha512')
      .update(await readFile(candidate.path))
      .digest('base64')}`;
    assert(candidate.integrity === integrity, 'Archive integrity does not match npm pack');

    const spec = {
      packageName: manifest.name,
      version: candidate.version,
      binName,
      integrity,
      lifecycleScripts: 'forbidden',
    };
    const root = async (name) => {
      const path = join(temporaryRoot, name);
      await mkdir(path);
      return path;
    };
    const fromArchive = (path, archive = candidate.path) => ({
      root: path,
      source: { kind: 'archive', path: archive },
      npmCliPath: npmCli,
    });
    const layoutRoot = await root('layout');
    const prepared = await materializeNpmLocalArtifact(spec, fromArchive(layoutRoot));
    const installed = join(
      layoutRoot,
      ...prepared.layout.split('/'),
      'node_modules',
      ...manifest.name.split('/'),
    );
    assert(
      prepared.launch.entrypointPath === join(installed, binTarget),
      'Prepared entrypoint differs from the declared bin',
    );
    assert(prepared.verification.integrity === integrity, 'Prepared integrity changed');
    const installedManifest = JSON.parse(await readFile(join(installed, 'package.json'), 'utf8'));
    assert(
      installedManifest.name === manifest.name && installedManifest.version === candidate.version,
      'Installed identity changed',
    );
    assert(installedManifest.bin?.[binName] === binTarget, 'Installed bin changed');
    assert(
      installScripts.every((name) => installedManifest.scripts?.[name] === undefined),
      'Installed package declares lifecycle scripts',
    );

    const conformance = await runNpmLocalArtifactConformance({
      spec,
      materialization: fromArchive(await root('conformance')),
      expectedOutput: '',
    });
    const mismatchRoot = await root('mismatch');
    await rejectsWith('integrity-mismatch', () =>
      materializeNpmLocalArtifact(
        { ...spec, integrity: `sha512-${createHash('sha512').update('other').digest('base64')}` },
        fromArchive(mismatchRoot),
      ),
    );
    await rejectsWith('not-materialized', async () =>
      verifyNpmLocalArtifact(spec, fromArchive(await root('unprepared'))),
    );
    await rejectsWith('invalid-input', () =>
      materializeNpmLocalArtifact(spec, fromArchive('relative-root')),
    );
    await rejectsWith('invalid-input', () =>
      materializeNpmLocalArtifact(
        { ...spec, lifecycleScripts: 'allowed' },
        fromArchive(mismatchRoot),
      ),
    );

    const probeSource = await root('probe-source');
    const marker = 'lifecycle-ran';
    const writeMarker = `node -e "require('node:fs').writeFileSync('${marker}', '')"`;
    await writeFile(
      join(probeSource, 'package.json'),
      JSON.stringify({
        name: 'git-optimizer-lifecycle-probe',
        version: '1.0.0',
        bin: { 'git-optimizer-lifecycle-probe': 'cli.js' },
        scripts: { preinstall: writeMarker, install: writeMarker, postinstall: writeMarker },
      }),
    );
    await writeFile(join(probeSource, 'cli.js'), "process.stdout.write('probe');\n");
    const probe = pack(probeSource);
    const lifecycle = await runNpmLocalArtifactConformance({
      spec: {
        packageName: probe.name,
        version: probe.version,
        binName: 'git-optimizer-lifecycle-probe',
        integrity: probe.integrity,
        lifecycleScripts: 'forbidden',
      },
      materialization: fromArchive(await root('lifecycle'), probe.path),
      expectedOutput: 'probe',
      lifecycleMarkerName: marker,
    });
    process.stdout.write(
      `Local artifact conformance passed: ${conformance.checks.length} artifact checks, ${lifecycle.checks.length} lifecycle checks, 4 negative checks.\n`,
    );
  } finally {
    await rm(temporaryRoot, { recursive: true, force: true, maxRetries: 3 });
  }
};

await main();
