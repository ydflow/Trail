// Protocol fixture for the real PiRpcClient. Only the test process sets this path.
import { appendFileSync } from 'node:fs';
import { createInterface } from 'node:readline';

for await (const line of createInterface({ input: process.stdin })) {
  const { id, type, message } = JSON.parse(line);
  const send = result => console.log(JSON.stringify({ id, ...result }));
  if (type === 'get_state') {
    send({ type: 'response', success: true, data: { sessionId: 'local-thread' } });
  } else if (type === 'prompt' && message === 'hi') {
    appendFileSync(process.env.TRAIL_TRACE_MARKER, JSON.stringify({
      enabled: process.env.TRACE_TO_LANGSMITH, project: process.env.LANGSMITH_PI_PROJECT,
      metadata: JSON.parse(process.env.LANGSMITH_PI_METADATA),
    }));
    send({ type: 'agent_end', messages: [{ role: 'assistant', content: [{ type: 'text', text: 'ok' }] }] });
  } else send({ type: 'response', success: false, error: 'Unsupported test command' });
}
