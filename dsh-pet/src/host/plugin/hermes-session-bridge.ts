/**
 * Живой мост dsh-pet → Hermes: каждая пара «вопрос/ответ» дописывается в
 * сессию «Питомец · dsh-pet» в `state.db`, чтобы её было видно в Desktop и
 * `session_search`. Питон запускается отдельным процессом: схема state.db и
 * FTS-триггеры остаются целиком на стороне Hermes, JS их не дублирует.
 * @module dsh-pet/src/host/plugin/hermes-session-bridge
 */
import { spawn } from 'node:child_process';
import { resolveHermesPython } from '../voice/hermes-python.ts';

export interface BridgeMessage {
  role: 'user' | 'assistant';
  content: string;
  /** Миллисекунды, как в memory.json. */
  ts: number;
}

const PY_CODE = [
  'import json, os, sqlite3, sys',
  "home = os.environ.get('HERMES_HOME') or os.path.join(os.environ.get('LOCALAPPDATA', ''), 'hermes')",
  "db = os.path.join(home, 'state.db')",
  "title = os.environ.get('DSH_PET_SESSION_TITLE') or 'Питомец · dsh-pet'",
  "cwd = os.environ.get('DSH_PET_SESSION_CWD') or os.path.join(home, 'projects', 'Nastroika-Hermes')",
  'payload = json.loads(sys.stdin.buffer.read().decode("utf-8"))',
  'msgs = payload.get("messages") or []',
  'if not msgs: sys.exit(0)',
  'con = sqlite3.connect(db, timeout=30)',
  'con.execute("pragma busy_timeout=30000")',
  'row = con.execute("select id, message_count from sessions where title=? and archived=0 order by started_at desc limit 1", (title,)).fetchone()',
  'if row:',
  '    sid, count = row',
  'else:',
  "    sid = __import__('datetime').datetime.now().strftime('%Y%m%d_%H%M%S') + '_dspet'",
  '    meta = con.execute("select model, model_config, billing_provider, billing_base_url, billing_mode from sessions where source=\'local\' and model is not null order by started_at desc limit 1").fetchone()',
  '    model, model_config, bp, bu, bm = meta if meta else (None, None, None, None, None)',
  '    ts0 = float(msgs[0]["ts"]) / 1000.0',
  '    con.execute("insert into sessions (id, source, model, model_config, system_prompt, started_at, ended_at, end_reason, message_count, cwd, billing_provider, billing_base_url, billing_mode, cost_status, cost_source, title, archived, created_source, title_source) values (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",',
  "                (sid, 'local', model, model_config, 'dsh-pet bridge', ts0, ts0, 'dsh_pet_bridge', 0, cwd, bp, bu, bm, 'included', 'bridge', title, 0, 'desktop', 'manual'))",
  '    count = 0',
  'for m in msgs:',
  '    role = m["role"]; content = m["content"]; ts = float(m["ts"]) / 1000.0',
  '    if con.execute("select 1 from messages where session_id=? and role=? and timestamp=? and content=? limit 1", (sid, role, ts, content)).fetchone():',
  '        continue',
  '    con.execute("insert into messages (session_id, role, content, timestamp, active, compacted, observed) values (?,?,?,?,1,0,0)", (sid, role, content, ts))',
  '    count += 1',
  'con.execute("update sessions set message_count=?, ended_at=?, last_activity_at=? where id=?", (count, float(msgs[-1]["ts"]) / 1000.0, float(msgs[-1]["ts"]) / 1000.0, sid))',
  'con.commit()',
  'con.close()',
].join('\n');

function pythonPath(): string {
  return resolveHermesPython();
}

/** Дописывает сообщения в Hermes-сессию; сбой моста не должен ронять ответ питомца. */
export function bridgeHermesSession(messages: BridgeMessage[]): Promise<void> {
  if (!messages.length) return Promise.resolve();
  return new Promise<void>((resolve, reject) => {
    const child = spawn(pythonPath(), ['-c', PY_CODE], {
      windowsHide: true,
      stdio: ['pipe', 'ignore', 'pipe'],
    });
    let stderr = '';
    child.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString('utf8');
    });
    child.on('error', reject);
    child.on('close', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`hermes bridge exit ${code}: ${stderr.trim()}`));
    });
    child.stdin.end(JSON.stringify({ messages }));
  });
}
