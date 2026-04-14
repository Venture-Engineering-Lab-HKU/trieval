const apiKey = process.env.GEMINI_API_KEY;

if (!apiKey) {
  console.error("Missing GEMINI_API_KEY. Add it to .env.local or your shell environment.");
  process.exit(1);
}

const model = process.env.GEMINI_MODEL || "gemini-2.5-flash";
const videoUrl =
  process.env.GEMINI_TEST_VIDEO_URL || "https://www.youtube.com/watch?v=9hE5-98ZeCg";
const prompt =
  process.env.GEMINI_TEST_PROMPT ||
  [
    "Analyze this startup pitch video.",
    "Return a concise report with these sections:",
    "1. Problem",
    "2. Solution",
    "3. Target customer",
    "4. Business model",
    "5. Three risks",
    "Include timestamps in MM:SS where possible.",
  ].join("\n");

const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;

const payload = {
  contents: [
    {
      role: "user",
      parts: [
        {
          fileData: {
            fileUri: videoUrl,
            mimeType: "video/*",
          },
        },
        {
          text: prompt,
        },
      ],
    },
  ],
};

async function main() {
  console.log(`[gemini-video-smoke] model=${model}`);
  console.log(`[gemini-video-smoke] video=${videoUrl}`);

  const response = await fetch(url, {
    method: "POST",
    headers: {
      "x-goog-api-key": apiKey,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });

  const raw = await response.text();

  if (!response.ok) {
    console.error(`[gemini-video-smoke] request failed with status ${response.status}`);
    console.error(raw);
    process.exit(1);
  }

  const data = JSON.parse(raw);
  const text =
    data?.candidates?.[0]?.content?.parts
      ?.map((part) => (typeof part?.text === "string" ? part.text : ""))
      .join("")
      .trim() || "";

  console.log("[gemini-video-smoke] response:");
  console.log(text || raw);
}

main().catch((error) => {
  console.error("[gemini-video-smoke] unexpected error");
  console.error(error);
  process.exit(1);
});
