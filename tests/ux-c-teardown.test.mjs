// Actual withPage bodies + actual adjacent lifecycle module; synthetic browsers only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const option = process.argv.indexOf('--source');
const ROOT = option < 0 ? fileURLToPath(new URL('../../../', import.meta.url)) : resolve(process.argv[option + 1]);
const suites = ['inference-margins'].flatMap(p =>
  ['tests', 'site/tests'].map(d => `research/${p}/${d}/ux-c-cdp.test.mjs`));
const sleep = ms => new Promise(r => setTimeout(r, ms));
function running(pid) {
  try {
    if (process.platform === 'linux') return readFileSync(`/proc/${pid}/stat`, 'utf8').split(') ').at(-1)[0] !== 'Z';
    return !/^(?:Z|$)/.test(execFileSync('ps', ['-p', String(pid), '-o', 'stat='], { encoding: 'utf8' }).trim());
  }
  catch { return false; }
}
async function until(fn, message, ms = 1600) {
  for (let n = 0; n < ms / 10; n++) { if (fn()) return; await sleep(10); }
  assert.ok(fn(), message);
}
const browser = String.raw`#!/usr/bin/env python3
import os, signal, time, sys
from pathlib import Path
profile = Path(next(a.split('=', 1)[1] for a in sys.argv if a.startswith('--user-data-dir=')))
root = profile.parent
control = (root / 'mode').read_text().startswith('control')
if not control: signal.signal(signal.SIGTERM, signal.SIG_IGN)
ready_r, ready_w = os.pipe()
child = 0 if control else os.fork()
if not control and child == 0:
    os.close(ready_r)
    if (root / 'mode').read_text() == 'detached-child': os.setsid()
    os.write(ready_w, b'ready'); os.close(ready_w)
    while True: time.sleep(1)
os.close(ready_w)
if not control: os.read(ready_r, 5)
os.close(ready_r)
(root / 'pids').write_text(str(os.getpid()) + (' ' + str(child) if child else ''))
(profile / 'DevToolsActivePort').write_text('1\n')
if (root / 'mode').read_text() == 'root-exit': os._exit(0)
while True: time.sleep(1)
`;
// A subreaper for fixture finalization only. It never participates in the measured cleanup.
// After assertions/deadline, it kills only owned fixture identities and waits for its children.
const guardian = String.raw`
import ctypes, os, signal, subprocess, sys, time
from pathlib import Path
# Deadline begins before fixture admission, not after child startup.
end = time.monotonic() + 15
root = Path(sys.argv[1])
if sys.platform == 'linux':
    if ctypes.CDLL(None, use_errno=True).prctl(36, 1, 0, 0, 0): raise OSError('subreaper')
def identity(pid):
    if sys.platform == 'linux':
        try: return Path('/proc/%s/stat' % pid).read_text().rsplit(') ', 1)[1].split()[19]
        except FileNotFoundError: return None
    return subprocess.run(['ps', '-p', str(pid), '-o', 'lstart='], capture_output=True, text=True).stdout.strip() or None
known = {}
try:
    err = open(root / 'stderr', 'w')
    owner = subprocess.Popen([sys.argv[2], '-e', (root / 'runner').read_text(), *sys.argv[3:]], stdout=subprocess.DEVNULL, stderr=err)
    decoy = subprocess.Popen([sys.argv[2], '-e', 'setInterval(() => {}, 1000)'], stdout=subprocess.DEVNULL, stderr=err)
    (root / 'owners.pending').write_text('%s %s' % (owner.pid, decoy.pid))
    (root / 'owners.pending').replace(root / 'owners')
    known = {owner.pid: identity(owner.pid), decoy.pid: identity(decoy.pid)}
    exit_reported = False
    while not (root / 'finish').exists() and time.monotonic() < end:
        for name in ['pids', 'supervisor']:
            if (root / name).exists():
                for pid in map(int, (root / name).read_text().split()):
                    if pid not in known: known[pid] = identity(pid)
        code = owner.poll()
        if code is not None and not exit_reported:
            # Publish once, atomically. The consumer deliberately observes the staged
            # receipt before allowing publication, exercising the old empty-file race.
            (root / 'exited.pending').write_text(str(code))
            (root / 'status-staged').write_text('ready')
            while not (root / 'status-release').exists() and not (root / 'finish').exists() and time.monotonic() < end: time.sleep(.01)
            (root / 'exited.pending').replace(root / 'exited')
            exit_reported = True
        time.sleep(.01)
finally:
    # Three seconds for kill/adoption/nonblocking wait, including a supervisor
    # stuck at a checkpoint whose consumer died before writing release.
    cleanup_end = min(time.monotonic() + 3, end + 3)
    while True:
        for pid, start in known.items():
            if start and identity(pid) == start:
                try: os.kill(pid, signal.SIGKILL)
                except ProcessLookupError: pass
        if sys.platform == 'linux':
            # Our direct/adopted children only; their PIDs remain reserved until
            # waitpid. Repeat after each adoption, catching unrecorded descendants.
            children = Path('/proc/self/task/%s/children' % os.getpid()).read_text().split()
            for pid in map(int, children):
                try: os.kill(pid, signal.SIGKILL)
                except ProcessLookupError: pass
        try:
            while os.waitpid(-1, os.WNOHANG)[0]: pass
        except ChildProcessError: break
        if time.monotonic() >= cleanup_end:
            raise RuntimeError('fixture finalization exceeded 3 seconds')
        time.sleep(.01)
    (root / 'reaped').write_text('all fixture children waited')
`;
const runner = String.raw`
const fs = require('node:fs');
const cp = require('node:child_process');
const { join } = require('node:path');
const vm = require('node:vm');
const [file, root, mode] = process.argv.slice(1);
const source = fs.readFileSync(file, 'utf8');
const start = source.indexOf('async function withPage(');
const end = source.indexOf('\n}\n', start) + 3;
if (start < 0 || end < 3) throw Error('withPage extraction failed');
const put = (name, value = 'yes') => fs.writeFileSync(join(root, name), value);
const hold = phase => {
  put('phase', phase);
  while (!fs.existsSync(join(root, 'release'))) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 10);
  put('crossed');
};
const phases = { 'handoff-profile': 'profile-created', 'handoff-browser': 'browser-started', 'cleanup-start': 'cleanup-start', 'cleanup-reaped': 'tree-ended' };
const spawn = (command, args, options) => {
  if (command === 'python3' && args[0] === '-c') {
    if (mode === 'identity-mismatch') { args = [...args]; args[3] += '-different-start'; }
    // Instrument checkpoints in the ACTUAL supervisor; cleanup itself is never replaced.
    const phase = phases[mode];
    if (phase) {
      const anchor = '# checkpoint: ' + phase;
      if (!args[1].includes(anchor)) throw Error('checkpoint missing: ' + phase);
      const injection = "\n    from pathlib import Path\n    Path(" + JSON.stringify(join(root, 'profile')) + ").write_text(str(profile))\n    Path(" + JSON.stringify(join(root, 'phase')) + ").write_text(" + JSON.stringify(phase) + ")\n    while not Path(" + JSON.stringify(join(root, 'release')) + ").exists(): time.sleep(.01)\n    Path(" + JSON.stringify(join(root, 'crossed')) + ").write_text('yes')\n";
      args = [...args]; args[1] = args[1].replace(anchor, anchor + injection);
    }
    const proc = cp.spawn(command, args, options); put('supervisor', String(proc.pid)); return proc;
  }
  const profile = args.find(a => a.startsWith('--user-data-dir='))?.split('=')[1];
  if (profile) {
    put('profile', profile);
    if (mode === 'handoff-profile') hold('profile-created');
  }
  return cp.spawn(command, args, options);
};
const commands = [];
const context = {
  spawn, mkdtempSync: fs.mkdtempSync,
  rmSync: (dir, options) => { if (mode.startsWith('cleanup-')) hold('cleanup-start'); fs.rmSync(dir, options); },
  join, process, tmpdir: () => root, HTML: 'synthetic.html', CHROME: join(root, 'chrome'), SETTLE_MS: 0,
  pollActivePort: async dir => {
    put('profile', dir);
    for (let i = 0; i < 200 && !fs.existsSync(join(root, 'pids')); i++) await new Promise(r => setTimeout(r, 10));
    if (!fs.existsSync(join(root, 'pids'))) throw Error('HARNESS: browser never started');
    if (mode === 'handoff-browser' && !source.includes('startBrowser')) hold('browser-started');
    if (mode === 'startup-error') throw Error('synthetic startup error');
    return '1';
  },
  pageTarget: async () => 'synthetic',
  WebSocket: class { addEventListener(n, fn) { if (n === 'open') setImmediate(fn); } close() {} },
  cdpClient: () => async (method, params) => { commands.push([method, params]); return {}; },
  evalExpr: async () => true, sleep: ms => new Promise(r => setTimeout(r, ms)),
};
(async () => {
  if (source.includes('startBrowser')) {
    const begin = source.indexOf('async function startBrowser(options)');
    const finish = source.indexOf('// END generated UX-C lifecycle', begin);
    if (begin < 0 || finish < 0) throw Error('generated lifecycle boundary missing');
    const mod = await import('data:text/javascript,' + encodeURIComponent('export ' + source.slice(begin, finish)));
    context.startBrowser = options => mod.startBrowser({ ...options, spawn, root });
  }
  vm.createContext(context); vm.runInContext(source.slice(start, end), context);
  let result;
  try {
    result = await context.withPage(async (send, nav) => {
      put('ready'); await nav('?fixture#anchor');
      if (mode === 'hard-kill' || mode === 'owner-exit') await new Promise(() => {});
      if (mode === 'callback-error' || mode === 'control-error') throw Error('synthetic callback error');
      return 42;
    }, { htmlPath: 'fixture.html', emulate: { device: { width: 390, height: 844 }, media: 'print' } });
    if (result !== 42) throw Error('callback result lost');
  } catch (error) {
    const expected = mode === 'startup-error' ? 'synthetic startup error' :
      ['callback-error', 'control-error'].includes(mode) ? 'synthetic callback error' :
      mode === 'identity-mismatch' && error.message.startsWith('browser supervisor stopped before readiness:') ? error.message : null;
    if (error.message !== expected) throw error;
    result = error.message;
  }
  put('result', JSON.stringify({ result, commands }));
  process.exit(0); // End the owner even when pristine Chrome keeps a Node child handle open.
})().catch(e => { console.error(e); process.exit(1); });
`;

for (const suite of suites) {
  for (const mode of ['normal', 'callback-error', 'startup-error', 'root-exit', 'detached-child', 'identity-mismatch', 'hard-kill', 'handoff-profile', 'handoff-browser', 'cleanup-start', 'cleanup-reaped', 'control-return', 'control-error']) {
    test(`${suite}: ${mode}`, async t => {
      const dir = mkdtempSync(join(tmpdir(), 'uxc-fixture-'));
      writeFileSync(join(dir, 'mode'), mode);
      writeFileSync(join(dir, 'chrome'), browser, { mode: 0o700 });
      writeFileSync(join(dir, 'runner'), runner);
      const guard = spawn('python3', ['-c', guardian, dir, process.execPath, join(ROOT, suite), dir, mode], { stdio: 'ignore' });
      const stopped = new Promise(r => guard.once('close', r));
      try {
        await until(() => existsSync(join(dir, 'owners')), 'HARNESS: guardian started');
        const [owner, decoy] = readFileSync(join(dir, 'owners'), 'utf8').split(' ').map(Number);
        if (mode.startsWith('handoff-') || mode.startsWith('cleanup-')) {
          await until(() => existsSync(join(dir, 'phase')), 'HARNESS: checkpoint reached', 3000);
          if (mode === 'cleanup-reaped' && existsSync(join(dir, 'profile'))) {
            assert.ok(existsSync(readFileSync(join(dir, 'profile'), 'utf8')), 'profile retained through tree shutdown checkpoint');
          }
          // Give an incorrectly unblocked owner time to finish; then check the
          // checkpoint itself as well as owner lifetime, before delivering SIGKILL.
          await sleep(100);
          assert.ok(!existsSync(join(dir, 'release')), 'release must remain absent before owner death');
          assert.ok(!existsSync(join(dir, 'crossed')), 'checkpoint crossed before release');
          assert.ok(running(owner), 'owner ended before checkpoint release');
          assert.ok(!existsSync(join(dir, 'result')), 'owner returned before checkpoint release');
          process.kill(owner, 'SIGKILL');
          // Observe death BEFORE releasing the supervisor checkpoint.
          await until(() => existsSync(join(dir, 'status-staged')), 'HARNESS: killed owner status staged', 3500);
          assert.ok(!existsSync(join(dir, 'crossed')), 'checkpoint crossed while release absent');
          writeFileSync(join(dir, 'release'), 'go');
        } else if (mode === 'hard-kill') {
          await until(() => existsSync(join(dir, 'ready')), 'HARNESS: callback reached', 3000);
          process.kill(owner, 'SIGKILL');
        }
        await until(() => existsSync(join(dir, 'status-staged')), 'HARNESS: owner ended ' + (existsSync(join(dir, 'stderr')) ? readFileSync(join(dir, 'stderr'), 'utf8') : ''), 3500);
        assert.ok(!existsSync(join(dir, 'exited')), 'exit status visible before atomic publication');
        writeFileSync(join(dir, 'status-release'), 'go');
        await until(() => existsSync(join(dir, 'exited')), 'HARNESS: exit status published');
        const status = readFileSync(join(dir, 'exited'), 'utf8');
        assert.match(status, /^-?\d+$/, 'exit status must be a complete integer');
        const code = Number(status);
        assert.equal(code, mode.startsWith('handoff-') || mode.startsWith('cleanup-') || mode === 'hard-kill' ? -9 : 0,
          existsSync(join(dir, 'stderr')) ? readFileSync(join(dir, 'stderr'), 'utf8') : 'owner status');
        if (mode === 'identity-mismatch') {
          const result = JSON.parse(readFileSync(join(dir, 'result'), 'utf8')).result;
          assert.match(String(result), /^browser supervisor stopped before readiness:/, 'a reused owner PID with different start identity must refuse admission');
          assert.ok(!existsSync(join(dir, 'pids')), 'identity mismatch must not admit a browser');
        }
        // Controls protect result/error and navigation/emulation propagation. Base already
        // handles a cooperative single browser; these guard regressions in that healthy path.
        if (mode.startsWith('control-')) {
          const report = JSON.parse(readFileSync(join(dir, 'result'), 'utf8'));
          assert.equal(report.result, mode === 'control-error' ? 'synthetic callback error' : 42);
          assert.deepEqual(report.commands.map(x => x[0]), ['Runtime.enable', 'Page.enable', 'Emulation.setDeviceMetricsOverride', 'Emulation.setTouchEmulationEnabled', 'Emulation.setEmulatedMedia', 'Page.navigate', 'Page.navigate']);
          assert.equal(report.commands.at(-1)[1].url, 'file://fixture.html?fixture#anchor');
          assert.deepEqual(report.commands[2][1], { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
        }
        await t.test('browser descendant survived teardown', async () => {
          await until(() => !existsSync(join(dir, 'pids')) || readFileSync(join(dir, 'pids'), 'utf8').split(' ').every(p => !running(Number(p))), 'browser descendant survived teardown');
        });
        await t.test('private profile survived teardown', async () => {
          await until(() => !existsSync(join(dir, 'profile')) || !existsSync(readFileSync(join(dir, 'profile'), 'utf8')), 'private profile survived teardown');
        });
        // Unrelated-process control protects confinement against broad killing. It passes
        // on base because the pristine launcher signals only its direct browser child.
        await t.test('unrelated process remains untouched', () => assert.ok(running(decoy), 'unrelated process must survive'));
      } finally {
        writeFileSync(join(dir, 'release'), 'go');
        writeFileSync(join(dir, 'finish'), 'finish');
        assert.equal(await stopped, 0, 'fixture guardian exit');
        assert.ok(existsSync(join(dir, 'reaped')), 'all fixture children reaped on pass or failure');
        // Reclaim only this invocation's fresh, fully reaped fixture.
        rmSync(dir, { recursive: true });
      }
    });
  }
}

// F2-GUARDIAN-HARNESS-DEATH: the observer outlives the consuming Node harness.
// Linux subreaper adoption lets it prove wait completion, including the guardian
// itself, without treating zombies as gone or depending on container init.
const guardianObserver = String.raw`
import ctypes, json, os, signal, subprocess, sys, time
from pathlib import Path
root, node, phase = Path(sys.argv[1]), sys.argv[2], sys.argv[3]
if ctypes.CDLL(None, use_errno=True).prctl(36, 1, 0, 0, 0): raise OSError('observer subreaper')
def wait_for(predicate, deadline):
    while time.monotonic() < deadline:
        if predicate(): return True
        time.sleep(.01)
    return predicate()
start = time.monotonic()
harness = subprocess.Popen([node, str(root / 'consumer.cjs'), str(root), node], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
report = {}
try:
    if not wait_for(lambda: (root / 'owners').exists(), start + 4): raise RuntimeError('HARNESS: owners not ready')
    if phase != 'before-staged':
        if not wait_for(lambda: (root / 'status-staged').exists(), start + 4): raise RuntimeError('HARNESS: status not staged')
    if phase == 'published':
        (root / 'status-release').write_text('go')
        if not wait_for(lambda: (root / 'exited').exists(), start + 4): raise RuntimeError('HARNESS: status not published')
    guard = int((root / 'guardian-pid').read_text())
    owned = list(map(int, (root / 'owners').read_text().split()))
    if not wait_for(lambda: (root / 'owned-descendants').exists(), start + 4): raise RuntimeError('HARNESS: descendants not ready')
    owned += list(map(int, (root / 'owned-descendants').read_text().split()))
    harness.kill(); report['harness_status'] = harness.wait(timeout=2)
    partial = False
    guard_status = None
    # 15-second guardian deadline + 3-second finalizer budget, measured from
    # BEFORE launch (a stricter origin than the guardian's first instruction).
    while time.monotonic() < start + 18:
        if (root / 'exited').exists():
            partial |= (root / 'exited').read_text() != '0'
        pid, status = os.waitpid(guard, os.WNOHANG)
        if pid:
            guard_status = os.waitstatus_to_exitcode(status)
            break
        time.sleep(.01)
    report.update(guardian_reaped=guard_status == 0,
                  children_reaped=all(not Path('/proc/%s' % pid).exists() for pid in owned),
                  receipt=(root / 'reaped').exists(), partial_status=partial, owned_count=len(owned),
                  elapsed_seconds=round(time.monotonic() - start, 3))
finally:
    # Recovery only AFTER measurement; also reaps assertion-red/mutant fixtures.
    (root / 'finish').write_text('finish')
    (root / 'status-release').write_text('go')
    if harness.poll() is None: harness.kill(); harness.wait(timeout=2)
    recovery = time.monotonic() + 4
    while True:
        try:
            pid, _ = os.waitpid(-1, os.WNOHANG)
            if pid: continue
        except ChildProcessError: break
        if time.monotonic() >= recovery:
            for pid in map(int, Path('/proc/self/task/%s/children' % os.getpid()).read_text().split()):
                try: os.kill(pid, signal.SIGKILL)
                except ProcessLookupError: pass
        time.sleep(.01)
report['observer_children_reaped'] = True
print(json.dumps(report))
`;
for (const phase of ['before-staged', 'status-staged', 'published']) {
  test(`F2-GUARDIAN-HARNESS-DEATH:${phase}`, { skip: process.platform !== 'linux' }, async () => {
    const dir = mkdtempSync(join(tmpdir(), 'uxc-guardian-'));
    writeFileSync(join(dir, 'guardian.py'), guardian);
    // Unrecorded descendants include a new session. Finalization must discover
    // its own adopted children even when publication blocks the tracking loop.
    const descendants = String.raw`
import os, signal, sys, time
from pathlib import Path
signal.signal(signal.SIGTERM, signal.SIG_IGN)
child = os.fork()
if child == 0:
    os.setsid()
    while True: time.sleep(1)
Path(sys.argv[1]).write_text('%s %s' % (os.getpid(), child))
while True: time.sleep(1)
`;
    writeFileSync(join(dir, 'runner'), `
      const fs = require('node:fs');
      require('node:child_process').spawn('python3', ['-c', ${JSON.stringify(descendants)}, ${JSON.stringify(join(dir, 'owned-descendants'))}], { stdio: 'ignore' });
      const timer = setInterval(() => {
        if (fs.existsSync(${JSON.stringify(join(dir, 'owned-descendants'))})) {
          ${phase === 'before-staged' ? 'clearInterval(timer); setInterval(() => {}, 1000);' : 'process.exit(0);'}
        }
      }, 10);
    `);
    writeFileSync(join(dir, 'consumer.cjs'), `
      const fs = require('node:fs');
      const cp = require('node:child_process');
      const [root, node] = process.argv.slice(2);
      const guard = cp.spawn('python3', [root + '/guardian.py', root, node], { stdio: 'ignore' });
      fs.writeFileSync(root + '/guardian-pid', String(guard.pid));
      setInterval(() => {}, 1000);
    `);
    const observer = spawn('python3', ['-c', guardianObserver, dir, process.execPath, phase], { stdio: ['ignore', 'pipe', 'pipe'] });
    let output = '', error = '';
    observer.stdout.on('data', data => { output += data; });
    observer.stderr.on('data', data => { error += data; });
    const code = await new Promise((resolve, reject) => { observer.once('error', reject); observer.once('close', resolve); });
    try {
      assert.equal(code, 0, error);
      const report = JSON.parse(output);
      assert.equal(report.harness_status, -9, 'consuming harness must die by SIGKILL');
      assert.equal(report.partial_status, false, 'reader must never see partial status');
      assert.ok(report.guardian_reaped && report.children_reaped && report.receipt && report.elapsed_seconds <= 18,
        'guardian and owned children must terminate and be reaped within 15s deadline + 3s finalizer: ' + output.trim());
      assert.ok(report.observer_children_reaped, 'observer must reap all owned fixtures even on assertion failure');
    } finally {
      // This fresh fixture is ours; persistent evidence is the test result.
      // Reclaim it only after the observer has waited for every process.
      if (code === 0) rmSync(dir, { recursive: true });
    }
  });
}
