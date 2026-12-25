const WebSocket = require("ws");

const ws = new WebSocket(
  "ws://localhost:4000/ws?matchId=demo&since=527"
);

ws.on("open", () => {
  console.log("CONNECTED SUCCESSFULLY");
});

ws.on("message", (data) => {
  const message = JSON.parse(data.toString());

  if (message.type === "ball") {
    console.log("BALL EVENT:", message.seq);
  } else {
    console.log("OTHER EVENT:", message.type);
  }
});

ws.on("error", (error) => {
  console.log("ERROR:", error.message);
});
