// Creates villa.config.js from the example, once. Never overwrites your settings.
import { existsSync, copyFileSync } from "node:fs";
if (existsSync("villa.config.js")) console.log("villa.config.js already exists, keeping it.");
else { copyFileSync("villa.config.example.js", "villa.config.js"); console.log("Created villa.config.js. Open it and fill in your villa's details."); }
