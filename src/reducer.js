// Pure office-state reducer. The server and (later) the browser client both run this
// over the same event stream, so derived state — including cubicle colors — matches
// deterministically on both sides.

export const PALETTE = ['#3bb0a0', '#6bbf59', '#5b8def', '#e07ab0', '#8f7bff', '#e6c34a'];
const LOG_CAP = 200;

export function initialState() {
  return {
    awake: false,
    claude: { status: 'idle', tool: null, lastPrompt: null, lastReply: null },
    cubicles: [], // [{ agentId, color, status, tool }]
    log: [],
  };
}

export function pickColor(state, agentId) {
  const existing = state.cubicles.find((c) => c.agentId === agentId);
  return existing ? existing.color : PALETTE[state.cubicles.length % PALETTE.length];
}

export function reduce(state, evt) {
  const next = {
    awake: state.awake,
    claude: { ...state.claude },
    cubicles: state.cubicles.map((c) => ({ ...c })),
    log: appendLog(state.log, evt),
  };

  switch (evt.kind) {
    case 'session_start':
      next.awake = true;
      next.claude.status = 'idle';
      next.claude.tool = null;
      break;
    case 'prompt':
      next.claude.status = 'running';
      next.claude.lastPrompt = evt.text;
      break;
    case 'tool_start':
      if (evt.actor === 'claude') {
        next.claude.status = 'running';
        next.claude.tool = evt.tool;
      } else {
        patchCubicle(next, evt.actor, { status: 'running', tool: evt.tool });
      }
      break;
    case 'tool_end':
      if (evt.actor === 'claude') {
        next.claude.status = 'waiting';
        next.claude.tool = null;
      } else {
        patchCubicle(next, evt.actor, { status: 'waiting', tool: null });
      }
      break;
    case 'subagent_start':
      patchCubicle(next, evt.actor, { status: 'waiting', tool: null });
      break;
    case 'subagent_stop':
      patchCubicle(next, evt.actor, { status: 'idle', tool: null });
      break;
    case 'turn_end':
      next.claude.status = 'idle';
      next.claude.tool = null;
      if (evt.text != null) next.claude.lastReply = evt.text;
      break;
  }
  return next;
}

function patchCubicle(next, agentId, patch) {
  let c = next.cubicles.find((x) => x.agentId === agentId);
  if (!c) {
    c = { agentId, color: PALETTE[next.cubicles.length % PALETTE.length], status: 'idle', tool: null };
    next.cubicles.push(c);
  }
  Object.assign(c, patch);
}

function appendLog(log, evt) {
  const out = log.concat([evt]);
  return out.length > LOG_CAP ? out.slice(out.length - LOG_CAP) : out;
}
