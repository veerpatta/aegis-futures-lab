// Sample only this temporary workerd instance's user isolate. The host RSS
// includes the runtime, shared libraries and Miniflare's supporting Workers.
export async function sampleHeap(url: URL) {
  if (url.hostname !== "127.0.0.1") throw Error("Expected loopback inspector");
  const targets: { id: string; webSocketDebuggerUrl: string }[] = await (await fetch("http://" + url.host + "/json/list")).json();
  const target = targets.find(t => t.id === "core:user:");
  if (!target || new URL(target.webSocketDebuggerUrl).host !== url.host) throw Error("Missing local Worker isolate");
  const socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise<void>((resolve, reject) => { socket.onopen = () => resolve(); socket.onerror = reject; });
  let sent = 0, count = 0, used = 0, total = 0;
  socket.onmessage = event => {
    const r = JSON.parse(event.data).result;
    if (!r) return;
    const other = r.embedderHeapUsedSize + r.backingStorageSize;
    used = Math.max(used, r.usedSize + other);
    total = Math.max(total, r.totalSize + other);
    count++;
  };
  const timer = setInterval(() => {
    if (sent - count < 4) socket.send(JSON.stringify({ id: ++sent, method: "Runtime.getHeapUsage" }));
  }, 5);
  return {
    sample() {
      if (!count || !used || !total) throw Error("Missing heap measurements");
      const stats = { samples: count, usedBytes: used, allocatedBytes: total };
      used = total = 0;
      return stats;
    },
    stop() { clearInterval(timer); socket.close(); },
  };
}
