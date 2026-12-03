// Canonical implementation. Generate the four inline launcher copies with
// sync-ux-c-lifecycle.mjs; --check enforces byte identity, including served copies.
// Requires Node and Python 3 on POSIX. Linux uses a child subreaper so even a
// non-reaping container init cannot leave fixture zombies behind.
export async function startBrowser(options) {
  const { spawn: nodeSpawn, execFileSync } = await import('node:child_process');
  const { readFileSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { command, args, root = tmpdir(), spawn = nodeSpawn } = options;
function ownerIdentity() {
  if (process.platform === 'linux') {
    return readFileSync(`/proc/${process.pid}/stat`, 'utf8').split(') ').at(-1).split(' ')[19];
  }
  return execFileSync('ps', ['-p', String(process.pid), '-o', 'lstart='], { encoding: 'utf8' }).trim();
}

const supervisor = String.raw`
import ctypes, json, os, shutil, signal, subprocess, sys, tempfile, time
owner, owner_start, root, command, args = int(sys.argv[1]), sys.argv[2], sys.argv[3], sys.argv[4], json.loads(sys.argv[5])
def identity(pid):
    if sys.platform == 'linux':
        try:
            with open('/proc/%s/stat' % pid) as f: fields = f.read().rsplit(') ', 1)[1].split()
            return fields[19] if fields[0] not in ('Z', 'X') else None
        except FileNotFoundError: return None
    result = subprocess.run(['ps', '-p', str(pid), '-o', 'lstart='], capture_output=True, text=True)
    return result.stdout.strip() or None
def owner_alive():
    return identity(owner) == owner_start
stopping = False
def stop(*_):
    global stopping
    stopping = True
signal.signal(signal.SIGTERM, stop)
signal.signal(signal.SIGINT, stop)
if sys.platform == 'linux':
    # Adopt only descendants of this supervisor, never unrelated processes.
    if ctypes.CDLL(None, use_errno=True).prctl(36, 1, 0, 0, 0):
        raise OSError(ctypes.get_errno(), 'cannot establish browser subreaper')
profile = None
browser = None
try:
    if not owner_alive() or stopping: sys.exit(0)
    profile = tempfile.mkdtemp(prefix='uxc-cdp-', dir=root)
    # checkpoint: profile-created
    if not owner_alive() or stopping: sys.exit(0)
    browser = subprocess.Popen([command, *args, '--user-data-dir=' + profile, 'about:blank'],
                               start_new_session=True, stdin=subprocess.DEVNULL,
                               stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    # checkpoint: browser-started
    print(json.dumps({'dir': profile}), flush=True)
    while not stopping and owner_alive(): time.sleep(.02)
finally:
    # checkpoint: cleanup-start
    if browser is not None:
        # Keep the leader unreaped until group signalling, reserving its PID/PGID.
        try: os.killpg(browser.pid, signal.SIGKILL)
        except ProcessLookupError: pass
        if sys.platform == 'linux':
            while True:
                try:
                    while os.waitpid(-1, os.WNOHANG)[0]: pass
                except InterruptedError: continue
                except ChildProcessError: break
                # These are our direct/adopted children only. Their PIDs remain
                # reserved until our next waitpid, including if they just exited.
                # Catch descendants that started a separate session/group too.
                with open('/proc/self/task/%s/children' % os.getpid()) as f:
                    children = [int(pid) for pid in f.read().split()]
                for pid in children:
                    try: os.kill(pid, signal.SIGKILL)
                    except ProcessLookupError: pass
                time.sleep(.01)
            browser.returncode = 0
        else:
            browser.wait()
            while True:
                try: os.killpg(browser.pid, 0)
                except ProcessLookupError: break
                time.sleep(.01)
    # checkpoint: tree-ended
    if profile is not None: shutil.rmtree(profile)
`;

  // Capture identity in the owner, before handoff. No browser/profile exists until
  // the independent observer has installed its handlers and checked that identity.
  const proc = spawn('python3', ['-c', supervisor, String(process.pid), ownerIdentity(), root, command, JSON.stringify(args)],
    { detached: true, stdio: ['ignore', 'pipe', 'pipe'] });
  let stderr = '';
  proc.stderr?.on('data', data => { stderr += data; });
  const stopped = new Promise((resolve, reject) => {
    proc.once('error', reject);
    proc.once('close', (code, signal) => code === 0 ? resolve() :
      reject(new Error(`browser supervisor ended (${code ?? signal}): ${stderr.trim()}`)));
  });
  // Attach a handler immediately, including while waiting for the readiness line.
  stopped.catch(() => {});
  const ready = new Promise((resolve, reject) => {
    let output = '';
    proc.stdout?.on('data', data => {
      output += data;
      if (output.includes('\n')) {
        try { resolve(JSON.parse(output.split('\n')[0])); } catch (error) { reject(error); }
      }
    });
    proc.once('error', reject);
    proc.once('close', () => reject(new Error(`browser supervisor stopped before readiness: ${stderr.trim()}`)));
  });
  try {
    const { dir } = await ready;
    let closing;
    return { dir, close() {
      if (!closing) {
        proc.kill('SIGTERM'); // explicit normal shutdown; stdin is never an ownership channel
        closing = stopped;
      }
      return closing;
    } };
  } catch (error) {
    proc.kill('SIGTERM');
    await stopped.catch(() => {});
    throw error;
  }
}
