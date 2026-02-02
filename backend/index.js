const express = require("express");
const app = express();

app.use(express.json());

// ROOT route
app.get("/", (req, res) => {
  res.send("Smart Recon Backend running");
});
// 👇 IMPORT ROUTES
const uploadRoutes = require("./src/routes/upload.routes");
const recordRoutes = require("./src/routes/record.routes");

// 👇 REGISTER ROUTES (THIS WAS MISSING)
app.use("/api/uploads", uploadRoutes);
app.use("/api/records", recordRoutes);


// HEALTH route (THIS was missing)
app.get("/api/health", (req, res) => {
  res.json({
    status: "ok",
    uptime: process.uptime(),
    timestamp: new Date()
  });
});

const PORT = 5000;

app.listen(PORT, () => {
  console.log("Server started on port", PORT);
});
