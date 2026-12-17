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
    material?: string;
  }>;
  rooms: Array<{
    x: number;
    y: number;
    width: number;
    height: number;
    label: string;
    category: string;
  }>;
  supportElements?: Array<{
    type: string;
    x: number;
    y: number;
    width?: number;
    height?: number;
    rotation?: number;
    label?: string;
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
      description: "Main structural wall line segments in meters inside the canvas",
      items: {
        type: "object",
        properties: {
          x1: { type: "number" },
          y1: { type: "number" },
          x2: { type: "number" },
          y2: { type: "number" },
          thickness: { type: "number" },
          material: {
            type: "string",
            enum: ["brick", "concrete", "drywall", "glass", "wood", "metal"],
          },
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
    supportElements: {
      type: "array",
      description:
        "Detected architectural & infrastructure symbols (doors, windows, stairs, lift cabins, server racks, CCTV, power outlets, reception desks)",
      items: {
        type: "object",
        properties: {
          type: {
            type: "string",
            enum: ["door", "window", "stairs", "lift", "rack", "cctv", "power", "desk"],
          },
          x: { type: "number" },
          y: { type: "number" },
          width: { type: "number" },
          height: { type: "number" },
          rotation: { type: "number" },
          label: { type: "string" },
        },
        required: ["type", "x", "y"],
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
  required: ["walls", "rooms", "supportElements", "nodes", "dimensions"],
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
        regionFocus?: "full" | "top" | "bottom";
        canvasWidthMeters?: number;
        canvasHeightMeters?: number;
      };

      const widthM = Number(body.canvasWidthMeters) || 42;
      const heightM = Number(body.canvasHeightMeters) || 54;
      const rotation = Number(body.rotationDegrees) || 0;
      const hint = typeof body.targetFloorHint === "string" ? body.targetFloorHint : "";
      const regionFocus =
        body.regionFocus === "top" || body.regionFocus === "bottom" ? body.regionFocus : "full";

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

      const regionNote =
        regionFocus === "top"
          ? "KERTAS BERISI 2 LANTAI: HANYA ekstrak denah yang berada di BAGIAN ATAS gambar setelah rotasi, abaikan denah bagian bawah."
          : regionFocus === "bottom"
            ? "KERTAS BERISI 2 LANTAI: HANYA ekstrak denah yang berada di BAGIAN BAWAH gambar setelah rotasi, abaikan denah bagian atas."
            : `Jika sketsa berisi lebih dari satu lantai, fokus pada bagian yang sesuai petunjuk: "${hint || "lantai utama"}".`;

      const prompt = [
        `Analisis foto/sketsa denah bangunan ini untuk aplikasi network project planning.`,
        regionNote,
        `Orientasi penglihatan pengguna adalah rotasi ${rotation} derajat (jika -90 atau 90 derajat, pastikan koordinat hasil sudah tegak sesuai orientasi baca normal).`,
        `Petakan struktur dinding (sertakan material: concrete untuk core lift/beton, drywall untuk sekat kamar tipis, glass untuk kaca resepsionis, brick untuk dinding utama), ruangan, elemen pendukung (door untuk pintu masuk, window untuk jendela, stairs untuk tangga, lift untuk kabin lift bertanda X, rack untuk panel/rak server, desk untuk meja resepsionis), titik perangkat jaringan (AP810, RAP2260, Switch/Panel, Server), dan garis ukuran (20m, 10m, 5m) ke koordinat meter pada kanvas lebar ${widthM}m dan tinggi ${heightM}m dengan margin ~3m.`,
        `Pastikan dinding orthogonal (tegak lurus 90°) dan simetris sesuai proporsi sketsa.`,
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
