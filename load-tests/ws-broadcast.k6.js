import ws from 'k6/ws';
import { check, sleep } from 'k6';

export const options = {
  stages: [
    { duration: '15s', target: Number(__ENV.TARGET_VUS || 100) },
    { duration: '45s', target: Number(__ENV.TARGET_VUS || 100) },
    { duration: '10s', target: 0 },
  ],
};

const WS_URL = __ENV.WS_URL || 'ws://localhost:4000/ws?matchId=demo&since=0';

export default function () {
  let receivedBalls = 0;
  let lastSeq = 0;
  let duplicateCount = 0;
  let outOfOrderCount = 0;

  const res = ws.connect(WS_URL, {}, function (socket) {
    socket.on('message', (data) => {
      try {
        const msg = JSON.parse(data);
        if (msg.type === 'ball' && typeof msg.seq === 'number') {
          receivedBalls += 1;
          if (msg.seq === lastSeq) duplicateCount += 1;
          if (msg.seq < lastSeq) outOfOrderCount += 1;
          if (msg.seq > lastSeq) lastSeq = msg.seq;
        }
      } catch (_e) {
        // Ignore malformed frame
      }
    });

    socket.setTimeout(() => {
      socket.close();
    }, 30000);
  });

  check(res, {
    'WS status is 101': (r) => r && r.status === 101,
    'zero duplicate balls': () => duplicateCount === 0,
    'zero out-of-order balls': () => outOfOrderCount === 0,
  });

  sleep(1);
}
