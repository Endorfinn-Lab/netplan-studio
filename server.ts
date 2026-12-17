import "dotenv/config";
import express from "express";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { GoogleGenAI } from "@google/genai";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;

function getAiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === "MY_GEMINI_API_KEY") {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { "User-Agent": "aistudio-build" } },
  });
}

interface ExtractedSketchResponse {
  floorName?: string;
  notes?: string;
  walls: Array<{
    x1: number;
    y1: number;
    x2: number;
    y2: number;
    thickness?: number;
  }>;
  rooms: Array<{
    x: number;
    y: number;
    width: number;
    height: number;
    label: string;
    category: string;
  }>;
  nodes: Array<{
    type: "AP810" | "RAP2260" | "Switch" | "Server";
    label: string;
    x: number;
    y: number;
  }>;
  dimensions: Array<{
    x1: number;
    y1: number;
    x2: number;
    y2: number;
    label: string;
  }>;
}

const FLOORPLAN_SCHEMA = {
  type: "object",
  properties: {
    floorName: {
      type: "string",
      description: "Detected floor title if visible, e.g. Lantai 1",
    },
    notes: {
      type: "string",
      description: "Brief architectural summary of what was detected in the sketch",
    },
    walls: {
      type: "array",
      description: "Main structural wall line segments in meters inside a 42m x 54m canvas",
      items: {
        type: "object",
        properties: {
          x1: { type: "number" },
          y1: { type: "number" },
          x2: { type: "number" },
          y2: { type: "number" },
          thickness: { type: "number" },
        },
        required: ["x1", "y1", "x2", "y2"],
      },
    },
    rooms: {
      type: "array",
      description: "Detected rectangular rooms and corridors in meters",
      items: {
        type: "object",
        properties: {
          x: { type: "number" },
          y: { type: "number" },
          width: { type: "number" },
          height: { type: "number" },
          label: { type: "string" },
          category: {
            type: "string",
            enum: [
              "kamar",
              "aula",
              "office",
              "server",
              "resepsionis",
              "lift",
              "utility",
              "corridor",
              "custom",
            ],
          },
        },
        required: ["x", "y", "width", "height", "label", "category"],
      },
    },
    nodes: {
      type: "array",
      description: "Detected network device markers (dots, APs, Switch, Server, Panel)",
      items: {
        type: "object",
        properties: {
          type: {
            type: "string",
            enum: ["AP810", "RAP2260", "Switch", "Server"],
          },
          label: { type: "string" },
          x: { type: "number" },
          y: { type: "number" },
        },
        required: ["type", "label", "x", "y"],
      },
    },
    dimensions: {
      type: "array",
      description: "Detected scale/dimension bars like 20m, 10m, 5m",
      items: {
        type: "object",
        properties: {
          x1: { type: "number" },
          y1: { type: "number" },
          x2: { type: "number" },
          y2: { type: "number" },
          label: { type: "string" },
        },
        required: ["x1", "y1", "x2", "y2", "label"],
      },
    },
  },
  required: ["walls", "rooms", "nodes", "dimensions"],
};

async function startServer() {
  const app = express();
  app.use(express.json({ limit: "15mb" }));

  app.post("/api/analyze-sketch", async (req, res) => {
    const ai = getAiClient();
    if (!ai) {
      res.status(503).json({
        error:
          "GEMINI_API_KEY belum dikonfigurasi di Settings > Secrets. Anda tetap dapat menggambar dan menjiplak denah secara manual di kanvas.",
      });
      return;
    }

    try {
      const body = req.body as {
        imageDataUrl?: string;
        assetUrl?: string;
        rotationDegrees?: number;
        targetFloorHint?: string;
        canvasWidthMeters?: number;
        canvasHeightMeters?: number;
      };

      const widthM = Number(body.canvasWidthMeters) || 42;
      const heightM = Number(body.canvasHeightMeters) || 54;
      const rotation = Number(body.rotationDegrees) || 0;
      const hint = typeof body.targetFloorHint === "string" ? body.targetFloorHint : "";

      let base64Data = "";
      let mimeType = "image/png";

      if (typeof body.imageDataUrl === "string" && body.imageDataUrl.startsWith("data:")) {
        const match = /^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/.exec(body.imageDataUrl);
        if (!match) {
          res.status(400).json({ error: "Format gambar tidak valid." });
          return;
        }
        mimeType = match[1];
        base64Data = match[2];
      } else if (typeof body.assetUrl === "string" && body.assetUrl.startsWith("/assets/aistudio/")) {
        const publicRoot = path.resolve(__dirname, "public");
        const resolved = path.resolve(publicRoot, body.assetUrl.replace(/^\/+/, ""));
        if (!resolved.startsWith(path.join(publicRoot, "assets", "aistudio")) || !fs.existsSync(resolved)) {
          res.status(404).json({ error: "File contoh sketsa tidak ditemukan." });
          return;
        }
        const buf = fs.readFileSync(resolved);
        base64Data = buf.toString("base64");
        mimeType = resolved.endsWith(".jpg") || resolved.endsWith(".jpeg") ? "image/jpeg" : "image/png";
      } else {
        res.status(400).json({ error: "Sertakan gambar sketsa atau pilih contoh sketsa." });
        return;
      }

      const prompt = [
        `Analisis gambar sketsa / denah bangunan ini untuk aplikasi network project planning.`,
        `Jika sketsa berisi lebih dari satu lantai dalam satu kertas, fokus pada bagian yang paling relevan dengan petunjuk: "${hint || "lantai utama"}".`,
        `Perhatikan orientasi: pengguna melihat gambar ini dengan rotasi ${rotation} derajat.`,
        `Petakan seluruh struktur dinding, ruangan, perangkat jaringan (titik merah/biru atau titik pena untuk AP810, RAP2260, Switch/Panel, Server), dan garis ukuran (misalnya 20m, 10m, 5m) ke koordinat meter pada kanvas berukuran lebar ${widthM}m dan tinggi ${heightM}m (sisakan margin ~3m di sekelilingnya).`,
        `Pastikan koordinat dinding rapi dan sejajar (orthogonal), dengan tebal dinding 0.25 - 0.32 m.`,
        `Gunakan kategori ruangan yang paling sesuai (kamar, aula, office, server, resepsionis, lift, utility, corridor, custom).`,
      ].join(" ");

      const interaction = await ai.interactions.create({
        model: "gemini-4-hydrogen",
        input: [
          {
            type: "image",
            mime_type: mimeType,
            data: base64Data,
          },
          {
            type: "text",
            text: prompt,
          },
        ],
        system_instruction:
          "You are a precision CAD floorplan vectorization engine for IT network infrastructure planning. Return clean, orthogonal, well-proportioned geometry in meters.",
        store: false,
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: FLOORPLAN_SCHEMA,
        },
      });

      const rawJson = interaction.output_text?.trim();
      if (!rawJson) {
        res.status(502).json({ error: "Model tidak mengembalikan struktur denah." });
        return;
      }

      const parsed = JSON.parse(rawJson) as ExtractedSketchResponse;
      res.json(parsed);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Gagal menganalisis sketsa.";
      console.error("Sketch analysis error:", err);
      res.status(500).json({ error: message });
    }
  });

  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, "dist");
    app.use(express.static(distPath));
    app.get("/{*path}", (_req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`NetPlan Studio server listening on http://localhost:${PORT}`);
  });
}

startServer();
