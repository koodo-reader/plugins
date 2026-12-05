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
  const endpoint = (settings.endpoint || "").replace(/\/+$/, "");
  const apiKey = settings.apiKey || "";
  const language = settings.language || "unk";

  if (!endpoint || !apiKey) {
    throw new Error("Missing Azure Computer Vision endpoint or apiKey");
  }

  try {
    const { base64 } = parseImageBase64(imageBase64);
    const url =
      `${endpoint}/vision/v3.2/ocr` +
      `?language=${encodeURIComponent(String(language))}` +
      `&detectOrientation=true&model-version=latest`;

    const res = await axios.post(url, base64ToUint8Array(base64), {
      headers: {
        "Ocp-Apim-Subscription-Key": apiKey,
        "Content-Type": "application/octet-stream",
      },
    });

    if (res.data && res.data.error) {
      throw new Error(
        res.data.error.message || "Azure Computer Vision OCR request failed",
      );
    }

    const regions = Array.isArray(res.data && res.data.regions)
      ? res.data.regions
      : [];
    const lines = [];
    regions.forEach((region) => {
      const regionLines = Array.isArray(region && region.lines)
        ? region.lines
        : [];
      regionLines.forEach((line) => {
        const words = Array.isArray(line && line.words) ? line.words : [];
        const text = words
          .map((word) => String((word && word.text) || ""))
          .join(" ")
          .trim();
        if (text) {
          lines.push(text);
        }
      });
    });
    return lines.join("\n");
  } catch (error) {
    throw new Error(
      getOcrError(error, "Azure Computer Vision OCR request failed"),
    );
  }
}

window.getOcrText = getOcrText;
