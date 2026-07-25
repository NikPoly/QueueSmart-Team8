// server.js - start

const app = require("./src/app");

const PORT = process.env.PORT || 3000;

app.listen(PORT, function () {
  console.log("QueueSmart backend running at http://localhost:" + PORT);
});
