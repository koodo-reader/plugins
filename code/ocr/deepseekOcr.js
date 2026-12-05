const imageExtensions = {
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
  "image/bmp": "bmp",
  "image/tiff": "tiff",
};

function parseImageBase64(imageBase64) {
  const value = (imageBase64 || "").trim();
  const commaIndex = value.indexOf(",");
  if (
    value.startsWith("data:") &&
    commaIndex > 5 &&
    value.slice(0, commaIndex).includes(";base64")
  ) {
    const header = value.slice(5, commaIndex);
    return {
      base64: value.slice(commaIndex + 1).trim(),
      mimeType: header.split(";")[0] || "image/png",
    };
  }
  return { base64: value, mimeType: "image/png" };
}

function base64ToUint8Array(base64) {
  const binary = atob(base64.replace(/\s+/g, ""));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function normalizeOcrText(text) {
  if (typeof text !== "string") return "";
  return text.replace(/\r\n?/g, "\n").trim();
}

// DeepSeek 的逐页识别结果会保留 <｜ref｜>、<｜box｜> 等布局标记及坐标，
// 这里只保留可朗读的纯文本
function stripLayoutMarkers(text) {
  return text
    .replace(/<｜box｜>\[\[[^\]]*\]\]<｜\/box｜>/g, "")
    .replace(/<｜[^｜>\n]*｜>/g, "");
}

function getOcrError(error, fallback) {
  if (error && error.response) {
    const data = error.response.data;
    if (typeof data === "string") return data;
    if (data && typeof data === "object") {
      const message =
        data.message ||
        data.Message ||
        (data.error && data.error.message) ||
        data.error;
      const code = data.code || data.Code || data.errorCode;
      if (message) return code ? `${code}: ${message}` : String(message);
    }
  }
  return error instanceof Error ? error.message : fallback;
}

async function getOcrText(imageBase64, axios, config) {
  const settings = config || {};
  const apiKey = settings.apiKey || "";
  if (!apiKey) {
    throw new Error("Missing DeepSeek apiKey");
  }

  try {
    const { base64, mimeType } = parseImageBase64(imageBase64);
    const extension = imageExtensions[mimeType.toLowerCase()] || "png";
    const form = new FormData();
    form.append(
      "file",
      new Blob([base64ToUint8Array(base64)], { type: mimeType }),
      `image.${extension}`,
    );
    form.append("purpose", "text_recognition");

    const res = await axios.post(
      "https://api.deepseek.com/v1/tools/ocr",
      form,
      {
        headers: {
          Authorization: `Bearer ${apiKey}`,
        },
      },
    );

    const data = typeof res.data === "string" ? JSON.parse(res.data) : res.data;
    if (data && data.error) {
      throw new Error(data.error.message || "DeepSeek OCR request failed");
    }

    const pages = Array.isArray(data && data.pages) ? data.pages : [];
    return normalizeOcrText(
      pages
        .map((page) => stripLayoutMarkers(String((page && page.text) || "")))
        .filter(Boolean)
        .join("\n"),
    );
  } catch (error) {
    throw new Error(getOcrError(error, "DeepSeek OCR request failed"));
  }
}

window.getOcrText = getOcrText;
